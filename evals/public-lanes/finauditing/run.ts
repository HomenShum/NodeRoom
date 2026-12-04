/**
 * Runs FinAuditing's three tasks through the NodeAgent frame runner with a model reached
 * through a local, already signed-in CLI. No provider key is read and no API is billed by this script.
 *
 *   python -I evals/public-lanes/finauditing/export.py <task parquet> <cases.jsonl>
 *   npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre|finsm|finmr --data <cases.jsonl>
 *        --out <receipt.json> --launcher <script that wraps `codex exec`>
 *        [--mode search|full|blind|rule] [--limit 30] [--offset 0] [--concurrency 8] [--format-hint] [--bare-reply]
 *
 * Every task hands an auditor about 100,000 characters of one company's XBRL filing.
 * - finre: given two elements of the filing, say which of three kinds of structural error links them.
 * - finsm: given an audit rule in words, list the US-GAAP concepts in the filing that break it.
 * - finmr: given one concept and period, give the value the filing reports and the value its
 *   calculation relationships say it should be.
 *
 * Four ways to run a case:
 * - "search": the agent gets the question and three tools to look through the filing (list its
 *   sections, search them, read lines). It never receives the filing whole. Measures whether the
 *   agent can find the evidence.
 * - "full": the whole filing is put in the prompt and the agent answers in one call. This is the
 *   benchmark's own setting.
 * - "blind": the agent sees the task text and the question and no filing at all. A control: whatever
 *   this scores is what the wording of the question gives away.
 * - "rule" (finre only): no model and no filing. The label is read off the endings of the two
 *   concept names in the question. A second control.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";
import { runReasoningFrame } from "../../../src/nodeagent/core/frameRunner";
import type { ReasoningFrame } from "../../../src/nodeagent/core/reasoningFrames";
import type { AgentTool } from "../../../src/nodeagent/core/types";
import { inMemoryRoomTools } from "../../../examples/temporal-diligence-reference/run-frame";
import { MAX_CONCURRENCY, cliModel, pool } from "../finqa/run";
// @ts-expect-error plain .mjs module without type declarations
import { judgeFinMR, normalizeLabel, parseAnswerObject, parseTagList, scoreFinMR, scoreFinRE, scoreFinSM } from "./score.mjs";

export interface AuditCase { id: number; query: string; answer: string | Record<string, string> }
export type Mode = "search" | "full" | "blind" | "rule";
export type TaskId = "finre" | "finsm" | "finmr";
export interface Section { name: string; lines: string[] }
type Prediction = string | string[] | Record<string, unknown>;
type Score = (rows: Array<{ gold: Prediction; prediction: Prediction }>) => Record<string, unknown> & { correct: number };

const MAX_STEPS = 10;
const MAX_HITS = 30;
const MAX_READ = 60;
const LINE_CHARS = 400;

/** Split a benchmark prompt into its task text, its filing sections and its question. */
export function parseCase(query: string): { task: string; sections: Section[]; filing: string; question: string } {
  const questionAt = Math.max(query.lastIndexOf("\nQuestion:"), query.lastIndexOf("\nQuestion1:")); // FinMR asks two numbered questions
  if (questionAt < 0) throw new Error("case has no Question line");
  const question = query.slice(questionAt).replace(/\nAnswer:\s*$/, "").trim();
  const parts = query.slice(0, questionAt).split(/^##([^\n]{1,80})\n/m);
  const sections = [];
  for (let at = 1; at < parts.length; at += 2) sections.push({ name: parts[at].trim(), lines: parts[at + 1].split("\n") });
  if (!sections.length) throw new Error("case has no filing sections");
  return { task: parts[0].trim(), sections, filing: query.slice(parts[0].length, questionAt), question };
}

/**
 * FinRE control with no model and no filing. It follows from the task's own definitions: a
 * CombinationErr is about an axis, an Inappropriateness is about an abstract category.
 */
export function wordingRule(question: string): string {
  const names = /between (\S+) and (\S+?),? based on/.exec(question);
  if (!names) return "invalid";
  if (names[1].endsWith("Axis")) return "CombinationErr";
  return names[2].endsWith("Abstract") ? "Inappropriateness" : "Reversal";
}

const clip = (line: string) => (line.length > LINE_CHARS ? `${line.slice(0, LINE_CHARS)} …[${line.length - LINE_CHARS} more characters]` : line);

/** The three read-only tools the agent searches a filing with. Every result is bounded. */
export function filingTools(sections: Section[]): AgentTool[] {
  const find = (name: string) => sections.find((section) => section.name.toLowerCase() === String(name).toLowerCase());
  return [
    { name: "list_sections", description: "List the filing's sections and how many lines each has.", schema: z.object({}).strict(),
      async execute() { return sections.map((section) => ({ section: section.name, lines: section.lines.length })); } },
    { name: "search_filing", description: `Find lines containing a text (case-insensitive, no wildcards), in one section or all. At most ${MAX_HITS} lines come back.`,
      schema: z.object({ text: z.string().min(2).max(200), section: z.string().max(80).optional() }).strict(),
      async execute(args: { text: string; section?: string }) {
        const scope = args.section ? [find(args.section)].filter(Boolean) as Section[] : sections;
        if (args.section && !scope.length) return { ok: false, error: `no section named "${args.section}"`, sections: sections.map((section) => section.name) };
        const needle = args.text.toLowerCase();
        const hits = scope.flatMap((section) => section.lines.flatMap((line, index) => (line.toLowerCase().includes(needle) ? [{ section: section.name, line: index + 1, text: clip(line) }] : [])));
        return { ok: true, total: hits.length, shown: Math.min(hits.length, MAX_HITS), hits: hits.slice(0, MAX_HITS) };
      } },
    { name: "read_lines", description: `Read up to ${MAX_READ} consecutive lines of one section, starting at a line number.`,
      schema: z.object({ section: z.string().max(80), from: z.number().int().min(1), count: z.number().int().min(1).max(MAX_READ).optional() }).strict(),
      async execute(args: { section: string; from: number; count?: number }) {
        const section = find(args.section);
        if (!section) return { ok: false, error: `no section named "${args.section}"`, sections: sections.map((item) => item.name) };
        const lines = section.lines.slice(args.from - 1, args.from - 1 + (args.count ?? MAX_READ));
        return { ok: true, section: section.name, from: args.from, of: section.lines.length, lines: lines.map(clip) };
      } },
  ];
}

/** What differs between the two tasks: how to answer, how an answer is read, and how a run is scored. */
const TASKS = {
  finre: {
    name: "FinRE", source: "https://huggingface.co/datasets/TheFinAI/FinRE", evaluator: "StartKit/evaluateFinRE.ipynb", metric: "FinRE accuracy and macro-F1",
    finalForm: '{"final":"<exactly one of Reversal, Inappropriateness, CombinationErr>"}',
    searchHint: "Search for both concepts named in the question, in the filing's linkbases and in the US GAAP Taxonomy section, and compare how the filing relates them with how the taxonomy does.",
    gold: (answer: AuditCase["answer"]): Prediction => answer,
    read: (finalText: string): Prediction => normalizeLabel(finalText),
    empty: "invalid" as Prediction,
    correct: (prediction: Prediction, gold: Prediction) => prediction === gold,
    score: scoreFinRE as Score,
    headline: (score: Record<string, unknown>) => `macro-F1 ${(score.macroF1 as number).toFixed(3)}`,
    caveats: ["A rule that reads only the endings of the two concept names in the question (run with --mode rule) answers every case in this set correctly. This task does not test reading the filing; quote its scores only next to that control.", "Three labels: always answering the commonest one scores 192 of 440 (43.6%) on the whole set."],
  },
  finsm: {
    name: "FinSM", source: "https://huggingface.co/datasets/TheFinAI/FinSM", evaluator: "StartKit/evaluateFinSM.ipynb", metric: "FinSM hit rate, recall and macro-F1 at 1, 5, 10 and 20",
    finalForm: '{"final":["us-gaap:Revenues","us-gaap:OperatingIncomeLoss"]}   (the erroneous concepts, most certain first; [] if you find none)',
    searchHint: "Work out which sections the rule in the question is about, read them through, and list only concepts you saw in the filing.",
    gold: (answer: AuditCase["answer"]): Prediction => parseTagList(answer),
    read: (finalText: string): Prediction => parseTagList(finalText),
    empty: [] as Prediction,
    // A case is "correct" here only when the predicted set equals the gold set. The headline metrics give partial credit.
    correct: (prediction: Prediction, gold: Prediction) => (prediction as string[]).length === (gold as string[]).length && (gold as string[]).every((tag) => (prediction as string[]).includes(tag)),
    score: scoreFinSM as Score,
    headline: (score: Record<string, unknown>) => `macro-F1@avg ${((score.macroF1AtAvg as number) * 100).toFixed(1)}%`,
    caveats: ["The gold answers are stored as Python list text; they are read with the same single-quote fix the benchmark's evaluator applies to predictions."],
  },
  finmr: {
    name: "FinMR", source: "https://huggingface.co/datasets/TheFinAI/FinMR", evaluator: "StartKit/evaluateFinMR.ipynb", metric: "FinMR accuracy and the three error rates, by the judge prompt's rules applied in code",
    // Only the wrapper: the task text already says what the object must hold.
    finalForm: '{"final":<the JSON object the task above asks for>}',
    searchHint: "Find the fact for the concept and period in the Instance document. Then find the concept's calculation relationships in the Calculation linkbase and read the facts they name.",
    gold: (answer: AuditCase["answer"]): Prediction => answer,
    read: (finalText: string): Prediction => parseAnswerObject(finalText) ?? finalText,
    empty: {} as Prediction,
    correct: (prediction: Prediction, gold: Prediction) => judgeFinMR(gold, prediction) === "A",
    score: scoreFinMR as Score,
    headline: (score: Record<string, unknown>) => `accuracy ${((score.accuracy as number) * 100).toFixed(1)}%`,
    caveats: ["The benchmark scores FinMR with a judge model (gpt-5-mini in its notebook) that is told three rules. This run applies those rules in code and calls no judge, so it is not the benchmark's score. Nothing here was compared with that judge's output.", "A value written as anything but a plain number, for example with a currency sign, counts as wrong here; a judge model might accept it."],
  },
} as const;

const SEARCH_RULES = [
  "The filing is held by the harness you are talking to, not shown here. To look at it, make your whole reply one of the three JSON objects below; the harness runs it and sends the result back as TOOL RESULT in your next turn. These are requests you write as text, not commands or built-in tools, and they always work:",
  '{"tool":"list_sections","args":{}}',
  '{"tool":"search_filing","args":{"text":"StatementEquityComponentsAxis","section":"Definition linkbase document"}}   (section is optional)',
  '{"tool":"read_lines","args":{"section":"US GAAP Taxonomy","from":1,"count":40}}',
].join("\n");
/**
 * FinSM only, off by default. 283 of the 330 gold answers are axis-member pairs written "axis=member",
 * a form the benchmark's prompt never shows (its example lists bare concepts). This line tells the
 * agent the form and nothing about any answer. A run with it is our setting, not the benchmark's.
 */
export const PAIR_FORMAT_HINT = 'Answer format, added by this harness: when the question asks for axis-member pairs, write each pair as one string "<axis>=<member>", both with their prefixes, for example "us-gaap:StatementClassOfStockAxis=us-gaap:CommonClassAMember".';
/**
 * FinSM only, off by default. The ordinary FinSM reply line repeats the benchmark's example and adds
 * "[] if you find none", which the benchmark never says. This one carries only the wrapper the harness
 * needs to read a reply, so the task text alone decides what the agent writes.
 */
export const BARE_REPLY = '{"final":<the JSON array the task above asks for>}';
const replyForm = (taskId: TaskId, bareReply: boolean): string => (bareReply ? BARE_REPLY : TASKS[taskId].finalForm);
export const systemFor = (mode: Mode, task: string, taskId: TaskId = "finre", formatHint = false, bareReply = false): string => [
  `THE TASK, as the benchmark states it:\n${task}`,
  ...(formatHint ? [PAIR_FORMAT_HINT] : []),
  mode === "search" ? `${SEARCH_RULES}\n${TASKS[taskId].searchHint}` : mode === "full" ? "The filing is given below." : "The filing is not available. Answer from the question alone.",
  `Reply with ONLY one JSON object and nothing else. Do not run any command.\nWhen you are ready to answer: ${replyForm(taskId, bareReply)}`,
].join("\n\n");

export async function runCase(item: AuditCase, mode: Mode, taskId: TaskId = "finre", formatHint = false, bareReply = false) {
  const task = TASKS[taskId];
  const stats = { calls: 0, ms: 0, parseErrors: 0, retries: 0, promptChars: 0 };
  const started = Date.now();
  const gold = task.gold(item.answer);
  const blank = { id: item.id, gold, question: "", answer: "", prediction: task.empty, answerMatch: false, correct: false, looked: false, frameStatus: "failed", stopReason: "error", toolCalls: [] as string[], modelCalls: 0, modelMs: 0, promptChars: 0, filingChars: 0, parseErrors: 0, retries: 0, wallMs: 0, error: undefined as string | undefined };
  try {
    const parsed = parseCase(item.query);
    const question = parsed.question.slice(0, 400);
    if (mode === "rule") {
      const prediction = wordingRule(parsed.question);
      return { ...blank, question, answer: prediction, prediction, answerMatch: prediction === gold, correct: prediction === gold, looked: true, frameStatus: "not run", stopReason: "rule", filingChars: parsed.filing.length };
    }
    const tools = mode === "search" ? filingTools(parsed.sections) : [];
    const frame: ReasoningFrame = {
      frameId: `${taskId}:${item.id}`, goal: parsed.question, phase: "execute", status: "pending",
      contextPack: { globalGoal: parsed.question, currentArtifactDigest: `FinAuditing ${task.name} public test case`, relevantCacheKeys: [], relevantOkfConceptIds: [], openQuestions: [], constraints: ["Read only. Use only the filing provided with this case."], expectedOutputSchema: replyForm(taskId, bareReply) },
      toolAllowlist: tools.map((tool) => tool.name),
      evidenceState: { required: ["XBRL filing"], availableRefs: mode === "full" ? ["XBRL filing (in the prompt)"] : [], missingRefs: [], staleRefs: [] },
    };
    const receipt = await runReasoningFrame({ rt: inMemoryRoomTools(), frame, tools, model: cliModel(stats, mode === "search" ? undefined : mode === "full" ? parsed.filing : "(withheld)"), maxSteps: mode === "search" ? MAX_STEPS : 1, includeRoomContext: false, systemPrompt: systemFor(mode, parsed.task, taskId, formatHint, bareReply) });
    const toolCalls = receipt.agentResult.trace.map((event) => event.tool);
    const read = task.read(receipt.agentResult.finalText);
    // In search mode an answer counts only if the agent was observed looking at the filing first.
    const looked = mode !== "search" || toolCalls.some((tool) => tool === "search_filing" || tool === "read_lines");
    const answerMatch = task.correct(read, gold);
    return { ...blank, question, answer: receipt.agentResult.finalText.slice(0, 300), prediction: looked ? read : task.empty, answerMatch, correct: looked && answerMatch, looked,
      frameStatus: receipt.status as string, stopReason: receipt.agentResult.stopReason as string, toolCalls, modelCalls: stats.calls, modelMs: stats.ms, promptChars: stats.promptChars, filingChars: parsed.filing.length, parseErrors: stats.parseErrors, retries: stats.retries, wallMs: Date.now() - started, error: receipt.runtimeError as string | undefined };
  } catch (error) {
    return { ...blank, modelCalls: stats.calls, modelMs: stats.ms, promptChars: stats.promptChars, parseErrors: stats.parseErrors, retries: stats.retries, wallMs: Date.now() - started, error: String((error as Error).message).slice(0, 300) };
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("evals/public-lanes/finauditing/run.ts")) {
  const arg = (name: string, fallback?: string) => { const at = process.argv.indexOf(`--${name}`); return at >= 0 ? process.argv[at + 1] : fallback; };
  const pick = <T extends string>(name: string, allowed: readonly T[]): T => { const value = arg(name, allowed[0]) as T; if (!allowed.includes(value)) throw new Error(`--${name} must be one of ${allowed.join(", ")}`); return value; };
  const taskId = pick("task", ["finre", "finsm", "finmr"] as const);
  const mode = pick("mode", ["search", "full", "blind", "rule"] as const);
  if (mode === "rule" && taskId !== "finre") throw new Error("--mode rule exists for finre only");
  const formatHint = process.argv.includes("--format-hint");
  if (formatHint && taskId !== "finsm") throw new Error("--format-hint exists for finsm only");
  const bareReply = process.argv.includes("--bare-reply");
  if (bareReply && taskId !== "finsm") throw new Error("--bare-reply exists for finsm only");
  const task = TASKS[taskId];
  const dataPath = resolve(arg("data")!);
  const outPath = resolve(arg("out")!);
  const concurrency = Math.max(1, Math.min(Number(arg("concurrency", "8")), MAX_CONCURRENCY));
  const raw = readFileSync(dataPath);
  const all = raw.toString("utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as AuditCase);
  const offset = Math.max(0, Number(arg("offset", "0")));
  const cases = all.slice(offset, offset + Math.max(1, Number(arg("limit", "30")))); // file order, no selection
  const startedAt = new Date().toISOString();
  const results = await pool(cases, concurrency, (item) => runCase(item, mode, taskId, formatHint, bareReply), (done) => process.stdout.write(`\r${done.length}/${cases.length} done, ${done.filter((r) => r.correct).length} correct `));
  const score = task.score(results.map((r) => ({ gold: r.gold, prediction: r.prediction })));
  const sum = (count: (r: (typeof results)[number]) => number) => results.reduce((n, r) => n + count(r), 0);
  const harness = { search: "NodeAgent runReasoningFrame, one frame per case, tools: list_sections, search_filing, read_lines", full: "NodeAgent runReasoningFrame, one frame per case, no tools, the filing in the prompt", blind: "NodeAgent runReasoningFrame, one frame per case, no tools and no filing (control)", rule: "none: a rule on the wording of the question, no model and no filing (control)" }[mode];
  const receipt = {
    schema: "noderoom.public-lane-receipt.v1",
    lane: `finauditing-${taskId}`,
    title: `FinAuditing ${task.name} (${cases.length === all.length ? `all ${all.length}` : `cases ${offset + 1} to ${offset + cases.length} of ${all.length}`}, ${mode}${formatHint ? ", answer format told" : ""}${bareReply ? ", bare reply line" : ""})`,
    dataset: { name: `FinAuditing ${task.name}`, source: task.source, paper: "https://arxiv.org/abs/2510.08886", file: "data/test-00000-of-00001.parquet, exported by export.py", exportSha256: createHash("sha256").update(raw).digest("hex"), license: "CC-BY-4.0", casesInFile: all.length, selection: `cases ${offset + 1} to ${offset + cases.length} in file order` },
    harness, mode, formatHint, bareReply,
    wallSeconds: Math.round((Date.now() - Date.parse(startedAt)) / 1000),
    model: mode === "rule" ? { name: "none", apiCostUsd: 0 } : { name: arg("model", "gpt-6.1-terra"), effort: arg("effort", "medium"), route: "codex exec through a signed-in subscription CLI, read-only sandbox", apiCostUsd: 0, tokensRecorded: false },
    scorer: { name: task.metric, official: false, note: `The benchmark's own metric definitions (${task.evaluator} in github.com/The-FinAI/FinAuditing at cee2b4e5), ported to JavaScript in score.mjs. In search mode an answer counts only if the agent was observed searching or reading the filing.` },
    caveats: [...task.caveats, ...(formatHint ? ["This run adds one line telling the agent how to write an axis-member pair. That is this harness's setting, not the benchmark's: do not compare it with published scores."] : []), "The dataset cuts each filing section at about 32,768 characters, so some evidence is missing for every method.", ...(taskId === "finsm" && !bareReply ? ['The reply line of this run repeats the benchmark\'s example and adds "[] if you find none". The benchmark does not say that; a run with --bare-reply leaves it out.'] : []), "One run, no repeats: no variance estimate."],
    startedAt, finishedAt: new Date().toISOString(),
    summary: { cases: results.length, ...score,
      answeredWithoutLooking: results.filter((r) => !r.looked && r.answerMatch).length, runFailures: results.filter((r) => r.stopReason === "error").length, parseErrors: sum((r) => r.parseErrors), retries: sum((r) => r.retries),
      modelCalls: sum((r) => r.modelCalls), meanModelCallsPerCase: sum((r) => r.modelCalls) / results.length, meanPromptCharsPerCase: Math.round(sum((r) => r.promptChars) / results.length), meanFilingChars: Math.round(sum((r) => r.filingChars) / results.length),
      medianWallMs: [...results.map((r) => r.wallMs)].sort((a, b) => a - b)[Math.floor(results.length / 2)] },
    results,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(receipt, null, 2)}\n`);
  console.log(`\nwrote ${outPath}: ${score.correct}/${results.length} correct, ${task.headline(score)}`);
}
