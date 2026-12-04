import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without type declarations
import { judgeFinMR, normalizeLabel, numericMeaning, parseAnswerObject, parseTagList, scoreFinMR, scoreFinRE, scoreFinSM } from "../evals/public-lanes/finauditing/score.mjs";
import { BARE_REPLY, PAIR_FORMAT_HINT, filingTools, parseCase, systemFor, wordingRule } from "../evals/public-lanes/finauditing/run";

// Persona: someone reading the FinRE number on the README and asking two things. Would this scorer
// have passed a wrong answer? And could the agent have been handed more than a real auditor gets?

const filing = [
  "You are an auditor for XBRL filings.\nOutput only the label.\n\n",
  "##Schema document\nNone\n",
  "##Definition linkbase document\n- dimension-domain: from=us-gaap:StatementEquityComponentsAxis -> to=us-gaap:EquityComponentDomain\n- domain-member: from=us-gaap:EquityComponentDomain -> to=us-gaap:OtherComprehensiveIncomeMember\n",
  `##Instance document\n<us-gaap:Revenues contextRef="c1">${"9".repeat(900)}</us-gaap:Revenues>\n`,
  "##US GAAP Taxonomy\n[Concept Relations]\nID: us-gaap:StatementEquityComponentsAxis\n",
  "\nQuestion: What erroneous relationship type exists between us-gaap:StatementEquityComponentsAxis and us-gaap:OtherComprehensiveIncomeMember?\nAnswer:\n\n    ",
].join("");

describe("FinRE label reading, as the benchmark's own evaluator does it", () => {
  it("reads the label however the agent wraps it", () => {
    expect(normalizeLabel("Reversal")).toBe("Reversal");
    expect(normalizeLabel('"CombinationErr"')).toBe("CombinationErr");
    expect(normalizeLabel('{"label":"Inappropriateness"}')).toBe("Inappropriateness");
    expect(normalizeLabel('["Reversal"]')).toBe("Reversal");
    expect(normalizeLabel("```json\nCombinationErr\n```")).toBe("CombinationErr");
    expect(normalizeLabel("The answer is combination error.")).toBe("CombinationErr");
    expect(normalizeLabel("Re versal")).toBe("Reversal");
  });

  it("refuses to read a label into a refusal or an empty reply", () => {
    for (const reply of ["", "   ", null, undefined, "Cannot determine without the filing.", "Error", '{"error":"tools unavailable"}', "(1)"]) expect(normalizeLabel(reply)).toBe("invalid");
  });

  it("takes the first label named when the agent hedges, as upstream does", () => {
    // Upstream checks the labels in a fixed order, so a hedge is scored, not thrown away. Recorded so
    // a reader knows a two-label answer can score.
    expect(normalizeLabel("Either Inappropriateness or Reversal")).toBe("Reversal");
  });
});

describe("FinRE metric", () => {
  const rows = (pairs: Array<[string, string]>) => pairs.map(([gold, prediction]) => ({ gold, prediction }));

  it("scores a perfect run as 1 and an always-one-label run as the baseline it is", () => {
    const gold = [...Array(106).fill("Reversal"), ...Array(142).fill("Inappropriateness"), ...Array(192).fill("CombinationErr")] as string[];
    expect(scoreFinRE(rows(gold.map((label) => [label, label])))).toMatchObject({ n: 440, correct: 440, accuracy: 1, macroF1: 1 });
    const lazy = scoreFinRE(rows(gold.map((label) => [label, "Inappropriateness"])));
    expect(lazy.correct).toBe(142); // the 32.3% the published baseline row scored
    expect(lazy.macroRecall).toBeCloseTo(1 / 3, 12);
    expect(lazy.macroPrecision).toBeCloseTo(142 / 440 / 3, 12);
  });

  it("counts an unreadable answer as wrong, never as skipped", () => {
    const score = scoreFinRE(rows([["Reversal", "Reversal"], ["Reversal", "I cannot tell"], ["CombinationErr", ""]]));
    expect(score).toMatchObject({ n: 3, correct: 1, invalidPredictions: 2 });
    expect(score.accuracy).toBeCloseTo(1 / 3, 12);
  });

  it("does not divide by zero on an empty run or a label nobody predicted", () => {
    expect(scoreFinRE([])).toMatchObject({ n: 0, accuracy: 0, macroF1: 0 });
    expect(scoreFinRE(rows([["Reversal", "CombinationErr"]])).macroF1).toBe(0);
  });
});

// Persona: a reader who knows the benchmark scores FinMR with a judge model and sees that this lane
// did not call one. Their question: do these rules in code let through anything the written rules
// would not, or throw out an answer for how it is typed?
describe("FinMR, the judge prompt's rules applied in code", () => {
  const gold = { extracted_value: "-1,284", calculated_value: "1,284" };

  it("gives the judge prompt's own four examples the letters the prompt gives them", () => {
    expect(judgeFinMR({ extracted_value: "-1,286", calculated_value: "1,286" }, { extracted_value: "-1286", calculated_value: "0" })).toBe("C");
    expect(judgeFinMR({ extracted_value: "5,000", calculated_value: "5,000" }, { extracted_value: "5000", calculated_value: "5000" })).toBe("A");
    expect(judgeFinMR({ extracted_value: "123", calculated_value: "456" }, { extracted_value: "124", calculated_value: "456" })).toBe("E");
    expect(judgeFinMR({ extracted_value: "100", calculated_value: "200" }, { wrong_key: "100", calculate_value: "200" })).toBe("S");
  });

  it("compares what a number means, not how it is typed", () => {
    for (const same of ["-1284", "-1,284", " -1284 ", "-1284.0", "-1284.00"]) expect(numericMeaning(same), same).toBe(-1284);
    expect(judgeFinMR(gold, { extracted_value: -1284, calculated_value: 1284 })).toBe("A"); // numbers, not strings
    expect(judgeFinMR(gold, '```json\n{"extracted_value": "-1284", "calculated_value": "1284.0"}\n```')).toBe("A");
    expect(judgeFinMR(gold, 'Here it is: {"extracted_value":"-1284","calculated_value":"1284"}')).toBe("A");
  });

  it("checks in the prompt's order: structure, then the reported value, then the calculated one", () => {
    expect(judgeFinMR(gold, { extracted_value: "1284", calculated_value: "1284" })).toBe("E"); // the sign is part of the number
    expect(judgeFinMR(gold, { extracted_value: "-1284", calculated_value: "-1284" })).toBe("C");
    expect(judgeFinMR(gold, { extracted_value: "0", calculated_value: "1284" })).toBe("E"); // a right calculation does not rescue a wrong reading
    expect(judgeFinMR(gold, { extracted_value: "-1284", calculated_value: "1284", note: "flipped" })).toBe("S"); // exactly two keys
    for (const none of [null, undefined, "", "I cannot determine this.", "[1, 2]", ["-1284", "1284"], {}]) expect(judgeFinMR(gold, none)).toBe("S");
  });

  it("never reads a number into text that is not one", () => {
    for (const text of ["", "n/a", "$1,284", "(1,284)", "1284 USD", "1e3", "--5", null, undefined]) expect(Number.isNaN(numericMeaning(text)), String(text)).toBe(true);
    expect(judgeFinMR(gold, { extracted_value: "$-1,284", calculated_value: "1284" })).toBe("E");
    expect(judgeFinMR(gold, { extracted_value: "-1284", calculated_value: "unknown" })).toBe("C");
    expect(parseAnswerObject("[1]")).toBeNull();
  });

  it("counts every row, so the four rates add up to one", () => {
    const rows = [
      { gold, prediction: { extracted_value: "-1284", calculated_value: "1284" } },
      { gold, prediction: { extracted_value: "-1284", calculated_value: "0" } },
      { gold, prediction: { extracted_value: "0", calculated_value: "0" } },
      { gold, prediction: "no answer" },
    ];
    const score = scoreFinMR(rows);
    expect(score).toMatchObject({ n: 4, correct: 1, structuralErrors: 1, extractionErrors: 1, calculationErrors: 1, reportedValueRight: 2, answeredZeroForBoth: 1 });
    expect(score.accuracy + score.structuralErrorRate + score.extractionErrorRate + score.calculationErrorRate).toBe(1);
    expect(scoreFinMR([])).toMatchObject({ n: 0, correct: 0, accuracy: 0 });
  });

  it("splits a FinMR prompt at its first numbered question and keeps both questions", () => {
    const prompt = "You are an auditor.\nAnswer strictly in JSON.\n\n##Instance document\n<a:B contextRef=\"c\">-5</a:B>\n##US GAAP Taxonomy\nNone\n\nQuestion1: What's the reported value of a:B?\nQuestion2: What's the actual value of a:B?\nAnswer:\n\n";
    const split = parseCase(prompt);
    expect(split.question).toBe("Question1: What's the reported value of a:B?\nQuestion2: What's the actual value of a:B?");
    expect(split.filing).not.toContain("Question1");
    expect(split.sections.map((section) => section.name)).toEqual(["Instance document", "US GAAP Taxonomy"]);
    // The FinMR reply line adds only the wrapper: the task text already says what the object holds.
    expect(systemFor("full", split.task, "finmr")).toContain('{"final":<the JSON object the task above asks for>}');
    expect(systemFor("blind", split.task, "finmr")).not.toMatch(/extracted_value|if you find none/);
  });
});

describe("FinRE wording control", () => {
  const ask = (a: string, b: string) => `Question: What erroneous relationship type exists between ${a} and ${b}, based on the provided XBRL filing and the US GAAP taxonomy?`;

  it("reads a label off the two concept names alone, which is why it is recorded as a control", () => {
    expect(wordingRule(ask("us-gaap:StatementEquityComponentsAxis", "us-gaap:OtherComprehensiveIncomeMember"))).toBe("CombinationErr");
    expect(wordingRule(ask("StatementBusinessSegmentsAxis", "ConsolidationEliminations"))).toBe("CombinationErr"); // an axis with a member that is not named *Member
    expect(wordingRule(ask("us-gaap:Goodwill", "us-gaap:AssetsAbstract"))).toBe("Inappropriateness");
    expect(wordingRule(ask("us-gaap:Assets", "us-gaap:Liabilities"))).toBe("Reversal");
  });

  it("answers invalid, not a default label, when the question is not in the expected form", () => {
    expect(wordingRule("Question: Which concepts are wrong?")).toBe("invalid");
    expect(wordingRule("")).toBe("invalid");
  });
});

describe("FinSM list reading and metric, as the benchmark's own evaluator does them", () => {
  const rows = (pairs: Array<[string[], string[]]>) => pairs.map(([gold, prediction]) => ({ gold, prediction }));

  it("reads a list however it was written, and nothing out of prose", () => {
    expect(parseTagList('["us-gaap:Cash", " us-gaap:Assets "]')).toEqual(["us-gaap:Cash", "us-gaap:Assets"]);
    expect(parseTagList("['us-gaap:PreferredStockValue']")).toEqual(["us-gaap:PreferredStockValue"]); // how the dataset stores gold
    expect(parseTagList('```json\n["a:B"]\n```')).toEqual(["a:B"]);
    expect(parseTagList('Answer: ["a:B", "c:D"] because ...')).toEqual(["a:B", "c:D"]);
    expect(parseTagList(["a:B", "", 7])).toEqual(["a:B", "7"]);
    for (const reply of [null, undefined, "", "I could not find any.", "[not json", { final: "x" }]) expect(parseTagList(reply)).toEqual([]);
  });

  it("gives full marks only for the right concepts, and order decides what counts at k = 1", () => {
    const perfect = scoreFinSM(rows([[["a", "b"], ["a", "b"]], [["c"], ["c"]]]));
    expect(perfect).toMatchObject({ n: 2, scored: 2, correct: 2, emptyPredictions: 0, hitRateAtAvg: 1 });
    expect(perfect.atK[0]).toMatchObject({ k: 1, hitRate: 1, recall: 0.75 }); // one of two gold concepts fits in the top 1
    const wrongFirst = scoreFinSM(rows([[["a"], ["x", "a"]]]));
    expect(wrongFirst.atK[0]).toMatchObject({ k: 1, hitRate: 0, recall: 0, macroF1: 0 });
    expect(wrongFirst.atK[1]).toMatchObject({ k: 5, hitRate: 1, recall: 1 });
    expect(wrongFirst.atK[1].macroF1).toBeCloseTo(2 / 3, 12);
    expect(wrongFirst.correct).toBe(0); // an extra wrong concept is not an exact answer
  });

  it("scores an empty or padded answer for what it is", () => {
    expect(scoreFinSM(rows([[["a"], []]]))).toMatchObject({ scored: 1, correct: 0, emptyPredictions: 1, hitRateAtAvg: 0, macroF1AtAvg: 0 });
    // Listing twenty guesses to catch one right concept gets the hit and pays for it in F1.
    const padded = scoreFinSM(rows([[["a"], ["a", ...Array.from({ length: 19 }, (_, i) => `x${i}`)]]]));
    expect(padded.atK[3]).toMatchObject({ k: 20, hitRate: 1, recall: 1 });
    expect(padded.atK[3].macroF1).toBeCloseTo(2 / 21, 12);
    // A repeated concept is counted once, and is not an exact answer.
    expect(scoreFinSM(rows([[["a"], ["a", "a"]]])).correct).toBe(0);
  });

  it("skips cases with no gold answer and survives an empty run", () => {
    expect(scoreFinSM(rows([[[], ["a"]], [["b"], ["b"]]]))).toMatchObject({ n: 2, scored: 1, correct: 1 });
    expect(scoreFinSM([])).toMatchObject({ n: 0, scored: 0, hitRateAtAvg: 0 });
  });
});

describe("what the agent is given", () => {
  const parsed = parseCase(filing);

  it("splits a case into task, sections and question without losing the filing", () => {
    expect(parsed.sections.map((section) => section.name)).toEqual(["Schema document", "Definition linkbase document", "Instance document", "US GAAP Taxonomy"]);
    expect(parsed.question).toMatch(/^Question: What erroneous relationship type/);
    expect(parsed.question).not.toMatch(/Answer:/);
    expect(parsed.task).toMatch(/^You are an auditor/);
    expect(parsed.filing).toContain("##Definition linkbase document");
    expect(parsed.filing).not.toContain("Question:");
  });

  it("rejects a case it cannot split instead of running it half-empty", () => {
    expect(() => parseCase("no question here")).toThrow(/no Question/);
    expect(() => parseCase("task only\nQuestion: which?\nAnswer:\n")).toThrow(/no filing sections/);
  });

  it("search mode never puts the filing in the instructions; full mode says where it is", () => {
    expect(systemFor("search", parsed.task)).not.toContain("StatementEquityComponentsAxis ->");
    expect(systemFor("search", parsed.task)).toContain("search_filing");
    expect(systemFor("blind", parsed.task)).toContain("not available");
    expect(systemFor("full", parsed.task)).not.toContain("search_filing");
  });

  // The benchmark never tells the auditor an empty list is acceptable. The ordinary FinSM reply line
  // does, so a run meant to stand for the benchmark's own setting must be able to leave that out.
  it("the bare FinSM reply line adds only the wrapper: no example, no word about an empty list", () => {
    const ordinary = systemFor("full", parsed.task, "finsm");
    const bare = systemFor("full", parsed.task, "finsm", false, true);
    expect(ordinary).toContain("[] if you find none");
    expect(bare).toContain(BARE_REPLY);
    expect(bare).not.toMatch(/if you find none|us-gaap:Revenues/);
    expect(bare.replace(BARE_REPLY, "")).toBe(ordinary.replace(/\{"final":\[.*$/m, "")); // nothing else differs
    expect(systemFor("full", parsed.task, "finsm", true, true)).toContain(PAIR_FORMAT_HINT);
  });

  it("the tools find evidence, stay bounded, and fail in words the agent can act on", async () => {
    const [list, search, read] = filingTools(parsed.sections);
    const rt = undefined as never;
    expect(await list.execute({}, rt)).toHaveLength(4);
    const hit = (await search.execute({ text: "othercomprehensiveincomemember" }, rt)) as { total: number; hits: Array<{ section: string; line: number; text: string }> };
    expect(hit.total).toBe(1); // case-insensitive; the question itself is not searchable
    expect(hit.hits[0]).toMatchObject({ section: "Definition linkbase document", line: 2 });
    const long = (await search.execute({ text: "us-gaap:Revenues", section: "instance document" }, rt)) as { hits: Array<{ text: string }> };
    expect(long.hits[0].text.length).toBeLessThan(460); // a 900-character XML line comes back clipped
    expect(long.hits[0].text).toMatch(/more characters\]$/);
    expect(await search.execute({ text: "x1", section: "Footnotes" }, rt)).toMatchObject({ ok: false, sections: expect.arrayContaining(["US GAAP Taxonomy"]) });
    expect(await read.execute({ section: "US GAAP Taxonomy", from: 2, count: 1 }, rt)).toMatchObject({ ok: true, from: 2, lines: ["ID: us-gaap:StatementEquityComponentsAxis"] });
    expect(await read.execute({ section: "US GAAP Taxonomy", from: 999 }, rt)).toMatchObject({ ok: true, lines: [] });
  });

  it("a filing with thousands of matching lines returns thirty, with the true total", async () => {
    const big = parseCase(`task\n##Label linkbase document\n${Array.from({ length: 5000 }, (_, i) => `label ${i} us-gaap:Cash`).join("\n")}\n\nQuestion: which?\nAnswer:\n`);
    const result = (await filingTools(big.sections)[1].execute({ text: "us-gaap:Cash" }, undefined as never)) as { total: number; shown: number; hits: unknown[] };
    expect(result).toMatchObject({ total: 5000, shown: 30 });
    expect(result.hits).toHaveLength(30);
  });
});
