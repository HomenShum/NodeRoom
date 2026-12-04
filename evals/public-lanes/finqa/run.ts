/**
 * Runs FinQA questions through the NodeAgent frame runner with a model reached through a local,
 * already signed-in CLI. No provider key is read and no API is billed by this script.
 *
 *   npx --no-install tsx evals/public-lanes/finqa/run.ts --data <FinQA test.json> --out <receipt.json>
 *        [--limit 50] [--concurrency 4] [--launcher <path to a script that wraps `codex exec`>]
 *
 * What is measured: can the harness, given two tools (read the filing excerpt, do arithmetic), get
 * a model to state the right number. What is not measured: retrieval (the excerpt is handed over by
 * a tool, it is not searched for), spreadsheet or memo work, or anything about the room UI.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { runReasoningFrame } from "../../../src/nodeagent/core/frameRunner";
import type { ReasoningFrame } from "../../../src/nodeagent/core/reasoningFrames";
import type { AgentModel, AgentStep, AgentTool } from "../../../src/nodeagent/core/types";
import { inMemoryRoomTools } from "../../../examples/temporal-diligence-reference/run-frame";
// @ts-expect-error plain .mjs module without type declarations
import { scoreAnswer } from "./score.mjs";

export interface FinqaCase {
  id: string;
  pre_text: string[];
  post_text: string[];
  table: string[][];
  qa: { question: string; answer?: string; exe_ans: number | string };
}

const arg = (name: string, fallback?: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : fallback;
};
const MODEL = arg("model", "gpt-6.1-terra")!;
const EFFORT = arg("effort", "medium")!;
// No default: the launcher is a script on the machine of whoever runs this, wrapping codex exec.
const LAUNCHER = arg("launcher", process.env.FINQA_CODEX_LAUNCHER ?? "")!;
const CALL_TIMEOUT_MS = 180_000;
const MAX_STEPS = 8;

/** Generation 0: the instructions as first written by hand. improve.ts starts from these. */
export const BASE_SYSTEM = [
  "You are a financial analyst answering one question about an excerpt from a company's annual report.",
  "You have two tools. read_filing_excerpt returns the text and table you must use. calculate does arithmetic.",
  "Read the excerpt before answering. Use only numbers that appear in it.",
  "Reply with ONLY one JSON object and nothing else, in one of these two forms:",
  '{"tool":"read_filing_excerpt","args":{}}   or   {"tool":"calculate","args":{"expression":"(5829 - 5735) / 5735"}}',
  '{"final":"ANSWER: <the number>"}',
  "In the final answer give the number unrounded, to at least four significant digits. Write a percentage with a % sign. Answer yes or no for a yes/no question. Do not run any command.",
].join("\n");

/**
 * Two ways to run a case.
 * - "tool-loop": the agent asks for the excerpt, asks for arithmetic, then answers. About three model
 *   calls per case. Measures whether the agent uses its tools.
 * - "single-turn": the harness fetches the excerpt before the first call and evaluates the arithmetic
 *   the agent writes. One model call per case. Measured on this machine, a model call that does
 *   nothing takes about 4.8 s of the 7.4 s an average call takes, so the number of calls is what a
 *   run costs. It does not measure tool use: the agent is handed the evidence.
 */
export type Mode = "tool-loop" | "single-turn";
export const SINGLE_TURN_SYSTEM = [
  "You are a financial analyst answering one question about an excerpt from a company's annual report.",
  "The excerpt is given below: the text before the table, the table, and the text after it. Use only numbers that appear in it.",
  "Reply with ONLY one JSON object and nothing else, in one of these two forms:",
  '{"final_expression":"(5829 - 5735) / 5735","percent":true}',
  '{"final":"ANSWER: <yes, no, or a number that needs no arithmetic>"}',
  "final_expression is evaluated exactly for you: write the arithmetic, not its result, and do not round inside it. Set percent to true when the question asks for a percentage or a percentage change, false otherwise. Do not run any command.",
].join("\n");
export const baseSystem = (mode: Mode): string => (mode === "single-turn" ? SINGLE_TURN_SYSTEM : BASE_SYSTEM);

/** The instructions in force: the adopted champion from improve.ts if one exists for this mode, else generation 0. */
export const CHAMPION_PATH = "evals/public-lanes/finqa/champion.json";
export const championPath = (mode: Mode): string => (mode === "single-turn" ? "evals/public-lanes/finqa/champion-single-turn.json" : CHAMPION_PATH);
export function activeSystem(mode: Mode = "tool-loop"): { generation: number; system: string } {
  if (!existsSync(resolve(championPath(mode)))) return { generation: 0, system: baseSystem(mode) };
  const champion = JSON.parse(readFileSync(resolve(championPath(mode)), "utf8")) as { generation: number; system: string };
  return { generation: champion.generation, system: champion.system };
}

/** What one model reply means. An expression is evaluated here, so the agent never does arithmetic in its head. */
export type Reply = { kind: "final"; text: string } | { kind: "tool"; tool: string; args: Record<string, unknown> } | { kind: "unparseable"; text: string };
export function parseReply(text: string): Reply {
  try {
    const parsed = JSON.parse(/\{[\s\S]*\}/.exec(text)?.[0] ?? "") as { tool?: unknown; args?: Record<string, unknown>; final?: unknown; final_expression?: unknown; percent?: unknown };
    if (typeof parsed.final_expression === "string") {
      const value = calculate(parsed.final_expression); // throws on anything that is not arithmetic
      return { kind: "final", text: parsed.percent === true ? `ANSWER: ${value * 100}%` : `ANSWER: ${value}` };
    }
    if (typeof parsed.final === "string") return { kind: "final", text: parsed.final };
    if (parsed.final && typeof parsed.final === "object") return { kind: "final", text: JSON.stringify(parsed.final) }; // a list or an object answer (FinAuditing FinSM, FinMR)
    if (typeof parsed.tool === "string") return { kind: "tool", tool: parsed.tool, args: parsed.args ?? {} };
  } catch { /* not JSON, or an expression that is not arithmetic */ }
  return { kind: "unparseable", text: text.slice(0, 500) };
}

/** Arithmetic only: numbers, + - * / ^, parentheses, unary minus. No names, no calls, no eval. */
export function calculate(expression: string): number {
  const src = expression.replace(/[\s,$]/g, "");
  let at = 0;
  const peek = () => src[at];
  const number = (): number => {
    const m = /^\d+(?:\.\d+)?(?:e[+-]?\d+)?/i.exec(src.slice(at));
    if (!m) throw new Error(`expected a number at position ${at}`);
    at += m[0].length;
    const value = Number(m[0]);
    if (peek() === "%") { at += 1; return value / 100; }
    return value;
  };
  const factor = (): number => {
    if (peek() === "-") { at += 1; return -factor(); }
    if (peek() === "+") { at += 1; return factor(); }
    if (peek() === "(") { at += 1; const v = sum(); if (peek() !== ")") throw new Error("missing )"); at += 1; return v; }
    return number();
  };
  const power = (): number => { const base = factor(); if (peek() === "^") { at += 1; return base ** power(); } return base; };
  const product = (): number => { let v = power(); while (peek() === "*" || peek() === "/") { const op = src[at++]; const r = power(); v = op === "*" ? v * r : v / r; } return v; };
  function sum(): number { let v = product(); while (peek() === "+" || peek() === "-") { const op = src[at++]; const r = product(); v = op === "+" ? v + r : v - r; } return v; }
  const value = sum();
  if (at !== src.length) throw new Error(`unexpected "${src[at]}" at position ${at}`);
  if (!Number.isFinite(value)) throw new Error("result is not a finite number");
  return value;
}

export function invokeCli(prompt: string): Promise<{ text: string; ms: number }> {
  if (!LAUNCHER) throw new Error("Pass --launcher <script that wraps codex exec> or set FINQA_CODEX_LAUNCHER.");
  const dir = mkdtempSync(join(tmpdir(), "finqa-"));
  const outFile = join(dir, "out.txt");
  const started = Date.now();
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [LAUNCHER, "exec", "-s", "read-only", "--skip-git-repo-check", "-m", MODEL, "-c", `model_reasoning_effort=${EFFORT}`, "-o", outFile, "-"], { cwd: dir, stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
    let stderr = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("model call timed out")); }, CALL_TIMEOUT_MS);
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); }); // bounded
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("exit", (code) => {
      clearTimeout(timer);
      try {
        if (code !== 0) return reject(new Error(`model CLI exited ${code}: ${stderr.slice(-300)}`));
        resolvePromise({ text: readFileSync(outFile, "utf8").slice(0, 20_000), ms: Date.now() - started });
      } catch (error) { reject(error as Error); } finally { rmSync(dir, { recursive: true, force: true }); }
    });
    child.stdin.end(prompt);
  });
}

/** A failed or timed-out call is retried twice, after 4 s and 12 s. A rate limit or a crashed CLI is not evidence about the agent. */
export async function invokeCliWithRetry(prompt: string, waitsMs: number[] = [4_000, 12_000], call: typeof invokeCli = invokeCli): Promise<{ text: string; ms: number; retries: number }> {
  for (let attempt = 0; ; attempt += 1) {
    try { return { ...(await call(prompt)), retries: attempt }; } catch (error) {
      if (attempt >= waitsMs.length) throw error;
      await new Promise((done) => setTimeout(done, waitsMs[attempt]));
    }
  }
}

export function cliModel(stats: { calls: number; ms: number; parseErrors: number; retries: number; promptChars?: number }, evidence?: string): AgentModel {
  let callId = 0;
  return {
    name: `${MODEL}:${EFFORT} via codex exec`,
    async next({ system, messages, tools }): Promise<AgentStep> {
      const transcript = messages.map((m) => {
        if (m.role === "tool") return `TOOL RESULT (${m.toolName}): ${m.content}`;
        if (m.role === "assistant") return `YOU: ${m.toolCalls?.length ? JSON.stringify(m.toolCalls.map((c) => ({ tool: c.tool, args: c.args }))) : m.content}`;
        return `${m.role.toUpperCase()}: ${m.content}`;
      }).join("\n\n");
      const context = evidence === undefined ? `TOOLS: ${tools.map((t) => `${t.name} (${t.description})`).join("; ")}` : `EXCERPT: ${evidence}`;
      const prompt = `${system}\n\n${context}\n\n${transcript}\n\nYour next reply (one JSON object only):`;
      const reply = await invokeCliWithRetry(prompt);
      stats.calls += 1; stats.ms += reply.ms; stats.retries += reply.retries; stats.promptChars = (stats.promptChars ?? 0) + prompt.length;
      const parsed = parseReply(reply.text);
      if (parsed.kind === "final") return { text: parsed.text, toolCalls: [], done: true };
      if (parsed.kind === "tool" && evidence === undefined) return { toolCalls: [{ id: `c${++callId}`, tool: parsed.tool, args: parsed.args }], done: false };
      stats.parseErrors += 1;
      return { text: reply.text.slice(0, 500), toolCalls: [], done: true }; // an unparseable reply ends the case and is scored as given
    },
  };
}

export async function runCase(item: FinqaCase, system: string = activeSystem().system, mode: Mode = "tool-loop") {
  const stats = { calls: 0, ms: 0, parseErrors: 0, retries: 0 };
  const excerpt = { status: "found", text_before_table: item.pre_text, table: item.table, text_after_table: item.post_text };
  const allTools: AgentTool[] = [
    { name: "read_filing_excerpt", description: "Return the report text and table for this question.", schema: z.object({}).strict(),
      async execute() { return excerpt; } },
    { name: "calculate", description: "Evaluate an arithmetic expression.", schema: z.object({ expression: z.string().max(400) }).strict(),
      async execute(args: { expression: string }) { try { return { ok: true, value: calculate(args.expression) }; } catch (error) { return { ok: false, error: (error as Error).message }; } } },
  ];
  // Single-turn: the harness has already fetched the evidence, so the agent gets no tools and one step.
  const tools = mode === "single-turn" ? [] : allTools;
  const evidence = mode === "single-turn" ? JSON.stringify(excerpt) : undefined;
  const frame: ReasoningFrame = {
    frameId: `finqa:${item.id}`, goal: item.qa.question, phase: "execute", status: "pending",
    contextPack: { globalGoal: item.qa.question, currentArtifactDigest: "FinQA public test case", relevantCacheKeys: [], relevantOkfConceptIds: [], openQuestions: [], constraints: ["Read only. Use only the excerpt returned by read_filing_excerpt."], expectedOutputSchema: "ANSWER: <number>" },
    toolAllowlist: tools.map((tool) => tool.name),
    evidenceState: { required: ["filing excerpt"], availableRefs: mode === "single-turn" ? ["filing excerpt (fetched by the harness)"] : [], missingRefs: [], staleRefs: [] },
  };
  const started = Date.now();
  try {
    const receipt = await runReasoningFrame({ rt: inMemoryRoomTools(), frame, tools, model: cliModel(stats, evidence), maxSteps: mode === "single-turn" ? 1 : MAX_STEPS, includeRoomContext: false, systemPrompt: system });
    // Tool-loop: the agent must be observed reading. Single-turn: the harness put the excerpt in the prompt.
    const readExcerpt = mode === "single-turn" || receipt.agentResult.trace.some((event) => event.tool === "read_filing_excerpt" && (event.result as { status?: string })?.status === "found");
    const verdict = scoreAnswer(receipt.agentResult.finalText, item.qa.exe_ans, item.qa.answer ?? "", 0.01) as { correct: boolean; reason: string };
    const strict = scoreAnswer(receipt.agentResult.finalText, item.qa.exe_ans, item.qa.answer ?? "", 0.001) as { correct: boolean };
    return {
      id: item.id, question: item.qa.question, gold: item.qa.exe_ans, answer: receipt.agentResult.finalText.slice(0, 200),
      // An answer only counts if the agent was observed reading the excerpt first.
      correct: verdict.correct && readExcerpt, correctStrict: strict.correct && readExcerpt, numericMatch: verdict.correct, reason: readExcerpt ? verdict.reason : "answered without reading the excerpt",
      readExcerpt, frameStatus: receipt.status, stopReason: receipt.agentResult.stopReason, toolCalls: receipt.agentResult.trace.map((event) => event.tool),
      modelCalls: stats.calls, modelMs: stats.ms, parseErrors: stats.parseErrors, retries: stats.retries, wallMs: Date.now() - started, error: receipt.runtimeError,
    };
  } catch (error) {
    return { id: item.id, question: item.qa.question, gold: item.qa.exe_ans, answer: "", correct: false, correctStrict: false, numericMatch: false, reason: "run failed", readExcerpt: false, frameStatus: "failed", stopReason: "error", toolCalls: [], modelCalls: stats.calls, modelMs: stats.ms, parseErrors: stats.parseErrors, wallMs: Date.now() - started, error: String((error as Error).message).slice(0, 300) };
  }
}

export type CaseResult = Awaited<ReturnType<typeof runCase>>;

/** Run cases through a fixed-size pool, in order. `onProgress` gets the finished results so far. */
export const MAX_CONCURRENCY = 16;
export async function pool<T, R>(items: T[], concurrency: number, work: (item: T) => Promise<R>, onProgress?: (done: R[]) => void): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, MAX_CONCURRENCY)) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
      onProgress?.(results.filter(Boolean));
    }
  }));
  return results;
}
export const runCases = (cases: FinqaCase[], system: string, concurrency: number, onProgress?: (done: CaseResult[]) => void, mode: Mode = "tool-loop"): Promise<CaseResult[]> =>
  pool(cases, concurrency, (item) => runCase(item, system, mode), onProgress);

if (process.argv[1]?.replace(/\\/g, "/").endsWith("evals/public-lanes/finqa/run.ts")) {
  const dataPath = resolve(arg("data")!);
  const outPath = resolve(arg("out")!);
  const limit = Math.min(Number(arg("limit", "50")), 1147);
  const concurrency = Math.max(1, Math.min(Number(arg("concurrency", "4")), MAX_CONCURRENCY));
  const mode = (arg("mode", "tool-loop") === "single-turn" ? "single-turn" : "tool-loop") as Mode;
  const raw = readFileSync(dataPath);
  const cases = (JSON.parse(raw.toString("utf8")) as FinqaCase[]).slice(0, limit); // file order, no selection
  const startedAt = new Date().toISOString();
  const active = activeSystem(mode);
  const results = await runCases(cases, active.system, concurrency, (done) => process.stdout.write(`\r${done.length}/${cases.length} done, ${done.filter((r) => r.correct).length} correct `), mode);
  const correct = results.filter((r) => r.correct).length;
  const receipt = {
    schema: "noderoom.public-lane-receipt.v1",
    lane: "finqa-numeric-match",
    title: "FinQA (public test, first 50)",
    dataset: { name: "FinQA", source: "https://github.com/czyssrs/FinQA", commit: "0f16e2867befa6840783e58be38c9efb9229d742", file: "dataset/test.json", sha256: createHash("sha256").update(raw).digest("hex"), license: "MIT", casesInFile: 1147, selection: `first ${cases.length} cases in file order` },
    harness: "NodeAgent runReasoningFrame, one frame per case, tools: read_filing_excerpt, calculate",
    instructionsGeneration: active.generation,
    mode,
    wallSeconds: Math.round((Date.now() - Date.parse(startedAt)) / 1000),
    model: { name: MODEL, effort: EFFORT, route: "codex exec through a signed-in subscription CLI, read-only sandbox", apiCostUsd: 0, tokensRecorded: false },
    scorer: { name: "numeric match on the stated final answer", official: false, tolerance: 0.01, strictTolerance: 0.001, note: "Not FinQA's execution accuracy. An answer counts only if the agent was observed reading the excerpt." },
    caveats: ["FinQA dates from 2021 and is widely used in training; treat the score as a sanity check, not a leaderboard result.", "The excerpt is handed to the agent by a tool, so retrieval is not tested.", "One run, no repeats: no variance estimate."],
    startedAt, finishedAt: new Date().toISOString(),
    summary: { cases: results.length, correct, accuracy: correct / results.length, correctStrict: results.filter((r) => r.correctStrict).length, answeredWithoutReading: results.filter((r) => !r.readExcerpt && r.numericMatch).length, runFailures: results.filter((r) => r.reason === "run failed").length, parseErrors: results.reduce((n, r) => n + r.parseErrors, 0), modelCalls: results.reduce((n, r) => n + r.modelCalls, 0), meanModelCallsPerCase: results.reduce((n, r) => n + r.modelCalls, 0) / results.length, medianWallMs: [...results.map((r) => r.wallMs)].sort((a, b) => a - b)[Math.floor(results.length / 2)] },
    results,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(receipt, null, 2)}\n`);
  console.log(`\nwrote ${outPath}: ${correct}/${results.length} correct`);
}
