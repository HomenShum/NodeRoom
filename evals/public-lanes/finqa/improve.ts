/**
 * Lets the harness agent improve its own instructions, and refuses the change unless it holds up
 * on questions the proposer never saw.
 *
 * Who: someone maintaining the agent that answers finance questions. What they want: fewer wrong
 * answers. What goes wrong without a gate: the agent rewrites its instructions to fit the handful
 * of questions it just failed, the score on those questions rises, and the score everywhere else
 * falls or stays the same while the report says "improved".
 *
 * So each generation does four things:
 *   1. run the current instructions on a DEV split and collect the failures;
 *   2. ask the same model to propose revised instructions from those failures;
 *   3. reject the proposal outright if it breaks the reply protocol or smuggles in case details;
 *   4. run it on a VALIDATION split the proposer never saw, paired against the current champion,
 *      and promote it only if it wins by more than the run-to-run noise measured on that split.
 * At the end the first and last instructions are both run once on a TEST split that nothing has
 * touched. The champion is adopted (written to champion.json) only if it is no worse there.
 *
 *   npx --no-install tsx evals/public-lanes/finqa/improve.ts --data <FinQA test.json> \
 *        --out docs/eval/public-lanes/finqa-improvement-ledger.json --launcher <codex wrapper> \
 *        [--generations 2] [--dev 0:50] [--val 50:110] [--test 110:190] [--concurrency 4]
 *
 * Not measured: whether an instruction change transfers to other task families. One model, one
 * dataset, single runs per arm apart from the one repeated baseline that sets the noise floor.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { BASE_SYSTEM, baseSystem, championPath, invokeCliWithRetry, runCases, type CaseResult, type FinqaCase, type Mode } from "./run";

const arg = (name: string, fallback?: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : fallback;
};

/** The lines of a set of instructions that define the reply format. A candidate that drops one cannot be parsed. */
export const protocolLines = (system: string): string[] => system.split("\n").filter((line) => line.startsWith('{"tool"') || line.startsWith('{"final'));
export const PROTOCOL_LINES = protocolLines(BASE_SYSTEM);
export const MAX_SYSTEM_CHARS = 3200;

export interface Failure { id: string; question: string; gold: number | string; answer: string; toolCalls: string[] }

/**
 * Deterministic checks on a proposed instruction text, before any model time is spent on it.
 * Returns the reasons it is refused; an empty list means it may be evaluated.
 */
export function guardCandidate(candidate: unknown, champion: string, failures: Failure[], protocol: string[] = PROTOCOL_LINES): string[] {
  if (typeof candidate !== "string" || candidate.trim().length < 200) return ["candidate is missing or too short to be instructions"];
  const reasons: string[] = [];
  if (candidate.length > MAX_SYSTEM_CHARS) reasons.push(`longer than ${MAX_SYSTEM_CHARS} characters`);
  if (candidate.trim() === champion.trim()) reasons.push("identical to the current instructions");
  for (const line of protocol) if (!candidate.includes(line)) reasons.push("reply-protocol line missing or altered");
  const lowered = candidate.toLowerCase();
  for (const failure of failures) {
    // Case ids look like "SYY/2006/page_71.pdf-1": the ticker and the page reference identify the case.
    const [ticker, , page] = failure.id.split("/");
    if (new RegExp(`\\b${ticker.toLowerCase()}\\b`).test(lowered) && ticker.length >= 3) reasons.push(`names a failed case (${ticker})`);
    if (page && lowered.includes(page.toLowerCase())) reasons.push(`names a failed case (${page})`);
    // A reference answer written into the instructions is the answer key, not a lesson.
    const gold = String(failure.gold);
    if (/\d/.test(gold) && gold.replace(/[^\d]/g, "").length >= 3 && candidate.includes(gold)) reasons.push(`contains a reference answer (${gold})`);
    if (failure.question.length >= 40 && lowered.includes(failure.question.toLowerCase().slice(0, 40))) reasons.push("quotes a failed question");
  }
  return [...new Set(reasons)];
}

/** Paired comparison on the same cases, by position. A case that failed to run in either arm is set aside, not counted as a loss. */
export function pairedDelta(champion: CaseResult[], candidate: CaseResult[]) {
  if (champion.length !== candidate.length) throw new Error("paired arms must cover the same cases");
  let wins = 0, losses = 0, both = 0, neither = 0, void_ = 0;
  champion.forEach((base, i) => {
    const next = candidate[i];
    if (base.id !== next.id) throw new Error(`case order differs at ${i}: ${base.id} vs ${next.id}`);
    if (base.frameStatus === "failed" || next.frameStatus === "failed") { void_ += 1; return; }
    if (next.correct && !base.correct) wins += 1;
    else if (!next.correct && base.correct) losses += 1;
    else if (next.correct) both += 1;
    else neither += 1;
  });
  return { wins, losses, both, neither, void: void_, net: wins - losses };
}

export const MIN_NET_GAIN = 2;
export const MAX_VOID_SHARE = 0.1;
/** One-sided 95% point of the normal curve. Wins minus losses must clear this many standard deviations of a coin flip. */
export const SIGN_TEST_Z = 1.64;

/**
 * Promote only when the candidate beats the champion by more than the same instructions differ
 * from themselves on a second run. `noiseNet` is |wins - losses| between two baseline runs.
 */
export function decide(delta: ReturnType<typeof pairedDelta>, noiseNet: number, cases: number): { promote: boolean; reason: string } {
  if (delta.void > cases * MAX_VOID_SHARE) return { promote: false, reason: `void: ${delta.void} of ${cases} cases failed to run in one arm, too many to compare` };
  // Three bars, all of which must be cleared:
  //   at least MIN_NET_GAIN questions; more than the instructions differ from themselves; and more
  //   than chance would give if every changed answer were a coin flip (sign test, added 2026-11-30
  //   before the first full-set run: on 400 questions "12 better, 10 worse" would otherwise pass).
  const chance = Math.ceil(SIGN_TEST_Z * Math.sqrt(delta.wins + delta.losses));
  const needed = Math.max(MIN_NET_GAIN, noiseNet + 1, chance);
  if (delta.net < needed) return { promote: false, reason: `net gain ${delta.net} (wins ${delta.wins}, losses ${delta.losses}) is below the ${needed} needed; run-to-run noise on this split was ${noiseNet}` };
  return { promote: true, reason: `net gain ${delta.net} (wins ${delta.wins}, losses ${delta.losses}) clears the ${needed} needed; run-to-run noise on this split was ${noiseNet}` };
}

export function proposerPrompt(champion: string, failures: Failure[], rejected: Array<{ system: string; reason: string }>, protocol: string[] = PROTOCOL_LINES, mode: Mode = "tool-loop"): string {
  return [
    "You maintain the instructions given to an agent that answers numeric questions about excerpts from company annual reports.",
    mode === "single-turn"
      ? "The agent is shown the excerpt (text and table) with the question and replies once. Arithmetic it writes as final_expression is evaluated for it."
      : "The agent has two tools: read_filing_excerpt (returns the text and table) and calculate (arithmetic).",
    "Below are its CURRENT INSTRUCTIONS and questions it got WRONG. Propose revised instructions that would make it more accurate on OTHER questions of the same kind.",
    "Rules for your proposal:",
    `- Keep these reply-format lines exactly as written:\n${protocol.join("\n")}`,
    "- Teach general habits only (how to pick the base year, how to read units and signs, when a percentage is wanted, when not to refuse). Do not mention any company, year, page, figure or question from the examples.",
    `- At most ${MAX_SYSTEM_CHARS} characters. Plain text.`,
    'Reply with ONLY one JSON object: {"system":"<the full revised instructions>","rationale":"<one or two sentences on what you changed and why>"}',
    "",
    "CURRENT INSTRUCTIONS:",
    champion,
    "",
    "WRONG ANSWERS (reference answers are stored as ratios when the question asks for a percentage):",
    ...failures.slice(0, 12).map((f, i) => `${i + 1}. Question: ${f.question}\n   Agent answered: ${f.answer.slice(0, 160)}\n   Reference: ${f.gold}\n   Tool calls: ${f.toolCalls.join(", ") || "none"}`),
    ...(rejected.length ? ["", "EARLIER PROPOSALS THAT WERE NOT KEPT (do not repeat them):", ...rejected.slice(-2).map((r, i) => `${i + 1}. Not kept because: ${r.reason}\n${r.system.slice(0, 900)}`)] : []),
  ].join("\n");
}

const failuresOf = (results: CaseResult[]): Failure[] => results.filter((r) => !r.correct && r.frameStatus !== "failed")
  .map((r) => ({ id: r.id, question: r.question, gold: r.gold, answer: r.answer, toolCalls: r.toolCalls ?? [] }));
const summarize = (results: CaseResult[]) => ({
  cases: results.length, correct: results.filter((r) => r.correct).length, runFailures: results.filter((r) => r.frameStatus === "failed").length,
  modelCalls: results.reduce((n, r) => n + r.modelCalls, 0), retries: results.reduce((n, r) => n + (r.retries ?? 0), 0), wallMsMedian: [...results].map((r) => r.wallMs).sort((a, b) => a - b)[Math.floor(results.length / 2)] ?? 0, perCase: results.map((r) => ({ id: r.id, correct: r.correct })),
});
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

if (process.argv[1]?.replace(/\\/g, "/").endsWith("evals/public-lanes/finqa/improve.ts")) {
  const raw = readFileSync(resolve(arg("data")!));
  const all = JSON.parse(raw.toString("utf8")) as FinqaCase[];
  const range = (name: string, fallback: string) => { const [from, to] = arg(name, fallback)!.split(":").map(Number); return { from, to, cases: all.slice(from, to) }; };
  const dev = range("dev", "0:50"), val = range("val", "50:110"), test = range("test", "110:190");
  if (dev.to > val.from || val.to > test.from) throw new Error("dev, val and test must not overlap and must be in that order");
  const generations = Number(arg("generations", "2"));
  const concurrency = Number(arg("concurrency", "4"));
  const mode = (arg("mode", "tool-loop") === "single-turn" ? "single-turn" : "tool-loop") as Mode;
  const base = baseSystem(mode);
  const protocol = protocolLines(base);
  const outPath = resolve(arg("out")!);
  const startedAt = new Date().toISOString();
  const log = (line: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
  const run = async (label: string, cases: FinqaCase[], system: string) => {
    const results = await runCases(cases, system, concurrency, undefined, mode);
    log(`${label}: ${results.filter((r) => r.correct).length}/${results.length} correct, ${results.filter((r) => r.frameStatus === "failed").length} failed to run`);
    return results;
  };

  let champion = { generation: 0, system: base };
  let championDev = await run("dev, generation 0", dev.cases, champion.system);
  const baseDev = championDev;
  let championVal = await run("validation, generation 0 (run A)", val.cases, champion.system);
  const baseVal = championVal;
  // The same instructions on the same cases, a second time: how much does the score move by itself?
  const repeatVal = await run("validation, generation 0 (run B, noise floor)", val.cases, champion.system);
  const noise = pairedDelta(championVal, repeatVal);
  const noiseNet = Math.abs(noise.net);
  log(`noise floor on validation: ${noise.wins + noise.losses} cases flipped between identical runs, net ${noise.net}`);

  const ledger: Array<Record<string, unknown>> = [];
  const rejected: Array<{ system: string; reason: string }> = [];
  for (let g = 1; g <= generations; g += 1) {
    const failures = failuresOf(championDev);
    const entry: Record<string, unknown> = { generation: g, parentGeneration: champion.generation, parentHash: hash(champion.system), devFailuresShown: Math.min(failures.length, 12) };
    ledger.push(entry);
    if (!failures.length) { entry.outcome = "stopped"; entry.reason = "no dev failures left to learn from"; break; }
    let proposal: { system?: unknown; rationale?: unknown } = {};
    try {
      const reply = await invokeCliWithRetry(proposerPrompt(champion.system, failures, rejected, protocol, mode));
      proposal = JSON.parse(/\{[\s\S]*\}/.exec(reply.text)?.[0] ?? "{}");
    } catch (error) { entry.outcome = "rejected"; entry.reason = `proposer did not return a usable proposal: ${(error as Error).message.slice(0, 200)}`; continue; }
    const refused = guardCandidate(proposal.system, champion.system, failures, protocol);
    entry.rationale = String(proposal.rationale ?? "").slice(0, 600);
    entry.candidate = typeof proposal.system === "string" ? proposal.system.slice(0, MAX_SYSTEM_CHARS + 200) : null;
    if (refused.length) {
      entry.outcome = "rejected"; entry.reason = `guard: ${refused.join("; ")}`;
      if (typeof proposal.system === "string") rejected.push({ system: proposal.system, reason: entry.reason as string });
      log(`generation ${g}: ${entry.reason}`);
      continue;
    }
    const candidate = proposal.system as string;
    entry.candidateHash = hash(candidate);
    const candidateVal = await run(`validation, generation ${g} candidate`, val.cases, candidate);
    const delta = pairedDelta(championVal, candidateVal);
    const verdict = decide(delta, noiseNet, val.cases.length);
    entry.validation = { champion: summarize(championVal), candidate: summarize(candidateVal), paired: delta };
    entry.outcome = verdict.promote ? "promoted" : "rejected";
    entry.reason = verdict.reason;
    log(`generation ${g}: ${entry.outcome}. ${verdict.reason}`);
    if (!verdict.promote) { rejected.push({ system: candidate, reason: verdict.reason }); continue; }
    champion = { generation: g, system: candidate };
    championVal = candidateVal;
    championDev = await run(`dev, generation ${g}`, dev.cases, champion.system);
    entry.devAfter = summarize(championDev);
  }

  // One untouched split, used once: the first instructions and the last, side by side.
  const baseTest = await run("test, generation 0", test.cases, base);
  const finalTest = champion.generation === 0 ? baseTest : await run(`test, generation ${champion.generation}`, test.cases, champion.system);
  const testDelta = pairedDelta(baseTest, finalTest);
  const adopted = champion.generation > 0 && testDelta.net >= 0 && testDelta.void <= test.cases.length * MAX_VOID_SHARE;
  const adoption = champion.generation === 0 ? "no change was promoted; generation 0 stays in force"
    : adopted ? `generation ${champion.generation} adopted: on the test split it is no worse than generation 0 (net ${testDelta.net})`
    : `generation ${champion.generation} was promoted on validation but NOT adopted: on the test split it did worse than generation 0 or too many cases failed to run (net ${testDelta.net}, void ${testDelta.void})`;
  log(adoption);
  if (adopted) writeFileSync(resolve(championPath(mode)), `${JSON.stringify({ generation: champion.generation, system: champion.system, adoptedAt: new Date().toISOString(), ledger: arg("out") }, null, 2)}\n`);

  const receipt = {
    schema: "noderoom.harness-improvement-ledger.v1",
    what: "The agent proposes revisions to its own instructions from its dev-split failures. A proposal is kept only if it beats the current instructions on a validation split by more than run-to-run noise, and adopted only if it is no worse on an untouched test split.",
    dataset: { name: "FinQA", file: "dataset/test.json", sha256: createHash("sha256").update(raw).digest("hex"), license: "MIT" },
    splits: { dev: [dev.from, dev.to], validation: [val.from, val.to], test: [test.from, test.to], selection: "contiguous ranges in file order; nothing chosen by hand" },
    model: { name: arg("model", "gpt-6.1-terra"), effort: arg("effort", "medium"), route: "codex exec through a signed-in subscription CLI, read-only sandbox", apiCostUsd: 0, role: "the same model answers the questions and proposes the revisions" },
    scorer: { name: "numeric match on the stated final answer", official: false, tolerance: 0.01 },
    gate: { minNetGain: MIN_NET_GAIN, rule: "promote when wins minus losses on validation is at least max(minNetGain, noise + 1, ceil(1.64 * sqrt(wins + losses)))", noiseFloor: { paired: noise, net: noiseNet, how: "the generation 0 instructions run twice on the validation split" }, maxVoidShare: MAX_VOID_SHARE, guard: "reply-protocol lines intact; length cap; no failed case's ticker, page, question or reference answer" },
    mode,
    baseline: { generation: 0, hash: hash(base), system: base, dev: summarize(baseDev), validation: summarize(repeatVal), validationFirstRun: summarize(baseVal) },
    generations: ledger,
    test: { usedOnce: true, generation0: summarize(baseTest), final: { generation: champion.generation, ...summarize(finalTest) }, paired: testDelta },
    result: { championGeneration: champion.generation, adopted, adoption, championHash: hash(champion.system), championSystem: champion.system },
    caveats: ["Single runs per arm; only the validation baseline is repeated.", "Small splits: a real effect of a few points cannot be told from noise here.", "One dataset and one model. A change kept here is not shown to help any other task.", "FinQA dates from 2021 and is widely used in training."],
    startedAt, finishedAt: new Date().toISOString(),
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(receipt, null, 2)}\n`);
  log(`wrote ${outPath}`);
}
