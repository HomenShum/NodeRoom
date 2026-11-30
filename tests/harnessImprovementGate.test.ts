import { describe, expect, it } from "vitest";
import { BASE_SYSTEM, SINGLE_TURN_SYSTEM, invokeCliWithRetry, parseReply } from "../evals/public-lanes/finqa/run";
import { MAX_SYSTEM_CHARS, MIN_NET_GAIN, PROTOCOL_LINES, decide, guardCandidate, pairedDelta, proposerPrompt, protocolLines, type Failure } from "../evals/public-lanes/finqa/improve";

// Persona: the maintainer of the agent that answers finance questions. They let the agent rewrite
// its own instructions overnight and read the ledger in the morning. What can go wrong: the agent
// memorises the questions it failed, breaks its own reply format, or "improves" by an amount that
// the same instructions would also swing by on a second run. Every scenario below is one of those.

const failures: Failure[] = [
  { id: "SYY/2006/page_71.pdf-1", question: "what was the percentage change in total rental expense under operating leases from july 2 , 2005 to july 1 , 2006?", gold: 0.06757, answer: "ANSWER: 8.61%", toolCalls: ["read_filing_excerpt", "calculate"] },
  { id: "PNC/2012/page_65.pdf-4", question: "what would the fair value of total securities available for sale be without the fair value of us treasury?", gold: 61545, answer: "ANSWER: 50685 million", toolCalls: ["read_filing_excerpt", "calculate"] },
];
const lesson = `${BASE_SYSTEM}\nWhen a question asks for a change between two periods, divide by the earlier period's value. Check whether the table is in thousands or millions before combining figures from the text with figures from the table.`;

type Row = { id: string; correct: boolean; frameStatus: string };
const arm = (pattern: string): Row[] => [...pattern].map((c, i) => ({ id: `case-${i}`, correct: c === "1", frameStatus: c === "x" ? "failed" : "completed" }));
const paired = (a: string, b: string) => pairedDelta(arm(a) as never, arm(b) as never);

describe("harness self-improvement: what a proposed instruction text must not do", () => {
  it("accepts a general lesson that keeps the reply format", () => {
    expect(guardCandidate(lesson, BASE_SYSTEM, failures)).toEqual([]);
  });

  it("refuses a proposal that changes or drops the reply-format lines, because the runner could no longer parse the agent", () => {
    expect(PROTOCOL_LINES).toHaveLength(2);
    const dropped = lesson.replace(PROTOCOL_LINES[1], '{"answer":"<the number>"}');
    expect(guardCandidate(dropped, BASE_SYSTEM, failures)).toContain("reply-protocol line missing or altered");
  });

  it("refuses a proposal that memorises the failed cases: a ticker, a page, a reference answer or the question itself", () => {
    expect(guardCandidate(`${lesson}\nFor SYY use fiscal 2005 as the base.`, BASE_SYSTEM, failures)).toContain("names a failed case (SYY)");
    expect(guardCandidate(`${lesson}\nSee page_71.pdf-1 for the pattern.`, BASE_SYSTEM, failures).join()).toContain("names a failed case");
    expect(guardCandidate(`${lesson}\nThe securities total should come to 61545.`, BASE_SYSTEM, failures)).toContain("contains a reference answer (61545)");
    expect(guardCandidate(`${lesson}\nExample: ${failures[0].question}`, BASE_SYSTEM, failures)).toContain("quotes a failed question");
    // A short reference such as "5.8" is too common a string to ban; the rule only bites on three digits or more.
    expect(guardCandidate(`${lesson}\nRound to 5.8 style precision only when asked.`, BASE_SYSTEM, [{ ...failures[0], gold: 5.8 }])).toEqual([]);
  });

  it("refuses an empty, non-text, unchanged or oversized proposal", () => {
    expect(guardCandidate(undefined, BASE_SYSTEM, failures)).toHaveLength(1);
    expect(guardCandidate({ system: "x" }, BASE_SYSTEM, failures)).toHaveLength(1);
    expect(guardCandidate("be better", BASE_SYSTEM, failures)).toHaveLength(1);
    expect(guardCandidate(BASE_SYSTEM, BASE_SYSTEM, failures)).toContain("identical to the current instructions");
    expect(guardCandidate(lesson + " pad".repeat(1000), BASE_SYSTEM, failures)).toContain(`longer than ${MAX_SYSTEM_CHARS} characters`);
  });

  it("tells the proposer the rules and shows it the failures, the reply format and what was already turned down", () => {
    const prompt = proposerPrompt(BASE_SYSTEM, failures, [{ system: "an earlier attempt", reason: "net gain 0" }]);
    for (const line of PROTOCOL_LINES) expect(prompt).toContain(line);
    expect(prompt).toContain("Reference: 0.06757");
    expect(prompt).toContain("Not kept because: net gain 0");
    expect(prompt).toContain("Do not mention any company");
  });
});

describe("harness self-improvement: when a proposal is kept", () => {
  it("counts wins and losses case by case, and sets aside cases that failed to run instead of calling them losses", () => {
    expect(paired("110010", "111001")).toEqual({ wins: 2, losses: 1, both: 2, neither: 1, void: 0, net: 1 });
    // The candidate's third case never ran (rate limit, timeout). It is not evidence about the instructions.
    expect(paired("111", "11x")).toMatchObject({ wins: 0, losses: 0, void: 1 });
    expect(() => paired("11", "111")).toThrow(/same cases/);
    expect(() => pairedDelta(arm("1") as never, [{ id: "other", correct: true, frameStatus: "completed" }] as never)).toThrow(/case order differs/);
  });

  it("keeps a proposal only when it beats the champion by more than the instructions beat themselves", () => {
    const sixty = 60;
    // Nine better, one worse, with a noise floor of 1: kept.
    expect(decide({ wins: 9, losses: 1, both: 40, neither: 10, void: 0, net: 8 }, 1, sixty)).toMatchObject({ promote: true });
    // Six better, two worse was "kept" until 2026-11-30. Eight coin flips land 6-2 or better about one
    // time in seven, so the sign test now turns it down (needs ceil(1.64 * sqrt(8)) = 5, has 4).
    expect(decide({ wins: 6, losses: 2, both: 40, neither: 12, void: 0, net: 4 }, 1, sixty)).toMatchObject({ promote: false });
    // Net +3 when identical runs already differ by 3: that is noise, not improvement.
    expect(decide({ wins: 5, losses: 2, both: 40, neither: 13, void: 0, net: 3 }, 3, sixty)).toMatchObject({ promote: false });
    // A quiet split still needs the minimum gain; +1 is one question.
    expect(MIN_NET_GAIN).toBe(2);
    expect(decide({ wins: 1, losses: 0, both: 45, neither: 14, void: 0, net: 1 }, 0, sixty)).toMatchObject({ promote: false });
    // Two better, none worse was "kept" until 2026-11-30 (needs ceil(1.64 * sqrt(2)) = 3 now). Three is the least that passes.
    expect(decide({ wins: 2, losses: 0, both: 45, neither: 13, void: 0, net: 2 }, 0, sixty)).toMatchObject({ promote: false });
    expect(decide({ wins: 3, losses: 0, both: 45, neither: 12, void: 0, net: 3 }, 0, sixty)).toMatchObject({ promote: true });
    // The case the sign test was added for: a large split where many answers move both ways.
    expect(decide({ wins: 12, losses: 10, both: 300, neither: 78, void: 0, net: 2 }, 0, 400)).toMatchObject({ promote: false });
    expect(decide({ wins: 30, losses: 10, both: 290, neither: 70, void: 0, net: 20 }, 3, 400)).toMatchObject({ promote: true });
    // A proposal that trades many wins for as many losses changed behaviour without improving it.
    expect(decide({ wins: 9, losses: 9, both: 30, neither: 12, void: 0, net: 0 }, 0, sixty)).toMatchObject({ promote: false });
    // Worse is never kept.
    expect(decide({ wins: 1, losses: 6, both: 40, neither: 13, void: 0, net: -5 }, 0, sixty)).toMatchObject({ promote: false });
  });

  it("declares the comparison void when too many cases failed to run, even if the surviving cases look like a win", () => {
    const verdict = decide({ wins: 8, losses: 0, both: 30, neither: 10, void: 12, net: 8 }, 0, 60);
    expect(verdict.promote).toBe(false);
    expect(verdict.reason).toMatch(/^void/);
    // Six of sixty is the limit; a single lost case does not void a run.
    expect(decide({ wins: 8, losses: 0, both: 36, neither: 10, void: 6, net: 8 }, 0, 60).promote).toBe(true);
  });

  it("holds over a long run of generations: a string of small noisy gains never adds up to a promotion", () => {
    // Twenty proposals in a row, each one question better on a split whose noise floor is 2.
    const kept = Array.from({ length: 20 }, () => decide({ wins: 3, losses: 2, both: 40, neither: 15, void: 0, net: 1 }, 2, 60).promote).filter(Boolean);
    expect(kept).toHaveLength(0);
  });
});

// Persona: the same maintainer, now running the whole 1,147-question set instead of 50. Each
// question costs one model call instead of three, and many calls run at once. What can go wrong: the
// agent's arithmetic is trusted instead of computed, a reply that is not arithmetic gets executed,
// or one rate-limited call is scored as a wrong answer.
describe("single-turn mode: one model call per question", () => {
  it("computes the agent's expression instead of trusting its arithmetic, and writes a percentage the scorer can read", () => {
    expect(parseReply('{"final_expression":"(100690000 - 92710000) / 92710000","percent":true}')).toEqual({ kind: "final", text: `ANSWER: ${((100690000 - 92710000) / 92710000) * 100}%` });
    expect(parseReply('{"final_expression":"61912 - 367","percent":false}')).toEqual({ kind: "final", text: "ANSWER: 61545" });
    expect(parseReply('Here you go: {"final":"ANSWER: yes"} hope that helps')).toEqual({ kind: "final", text: "ANSWER: yes" });
    expect(parseReply('{"tool":"calculate","args":{"expression":"1+1"}}')).toEqual({ kind: "tool", tool: "calculate", args: { expression: "1+1" } });
  });

  it("refuses to evaluate anything that is not arithmetic, and does not guess at a broken reply", () => {
    for (const hostile of ['{"final_expression":"process.exit(1)"}', '{"final_expression":"require(\'fs\').readFileSync(\'.env\')"}', '{"final_expression":"1/0"}', '{"final_expression":""}', "no json at all", '{"final_expression": 42}', "{broken"]) {
      expect(parseReply(hostile).kind, hostile).toBe("unparseable");
    }
    // A very long reply is cut, not stored whole.
    expect((parseReply("x".repeat(5000)) as { text: string }).text).toHaveLength(500);
  });

  it("keeps the reply format checkable in both modes, so a rewrite cannot drop the expression form", () => {
    const protocol = protocolLines(SINGLE_TURN_SYSTEM);
    expect(protocol).toHaveLength(2);
    expect(protocol[0]).toContain("final_expression");
    const dropped = SINGLE_TURN_SYSTEM.replace(protocol[0], "Just give the number.") + " ".repeat(10) + "Check units and periods before answering, and state which row and column each figure came from.";
    expect(guardCandidate(dropped, SINGLE_TURN_SYSTEM, failures, protocol)).toContain("reply-protocol line missing or altered");
    expect(proposerPrompt(SINGLE_TURN_SYSTEM, failures, [], protocol, "single-turn")).toContain("final_expression is evaluated for it");
  });

  it("retries a failed model call, and gives up after the waits run out instead of looping", async () => {
    let calls = 0;
    const flaky = async () => { calls += 1; if (calls < 3) throw new Error("rate limited"); return { text: "ok", ms: 5 }; };
    await expect(invokeCliWithRetry("p", [1, 1], flaky)).resolves.toEqual({ text: "ok", ms: 5, retries: 2 });
    calls = 0;
    const dead = async () => { calls += 1; throw new Error("still down"); };
    await expect(invokeCliWithRetry("p", [1, 1], dead)).rejects.toThrow("still down");
    expect(calls, "one try plus two retries, then stop").toBe(3);
    // Twenty calls failing at once (a rate-limit burst) each stop after three tries.
    calls = 0;
    await Promise.allSettled(Array.from({ length: 20 }, () => invokeCliWithRetry("p", [1, 1], dead)));
    expect(calls).toBe(60);
  });
});
