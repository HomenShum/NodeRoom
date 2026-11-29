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

/** The instructions in force: the adopted champion from improve.ts if one exists, else generation 0. */
export const CHAMPION_PATH = "evals/public-lanes/finqa/champion.json";
export function activeSystem(): { generation: number; system: string } {
  if (!existsSync(resolve(CHAMPION_PATH))) return { generation: 0, system: BASE_SYSTEM };
  const champion = JSON.parse(readFileSync(resolve(CHAMPION_PATH), "utf8")) as { generation: number; system: string };
  return { generation: champion.generation, system: champion.system };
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

function cliModel(stats: { calls: number; ms: number; parseErrors: number }): AgentModel {
  let callId = 0;
  return {
    name: `${MODEL}:${EFFORT} via codex exec`,
    async next({ system, messages, tools }): Promise<AgentStep> {
      const transcript = messages.map((m) => {
        if (m.role === "tool") return `TOOL RESULT (${m.toolName}): ${m.content}`;
        if (m.role === "assistant") return `YOU: ${m.toolCalls?.length ? JSON.stringify(m.toolCalls.map((c) => ({ tool: c.tool, args: c.args }))) : m.content}`;
        return `${m.role.toUpperCase()}: ${m.content}`;
      }).join("\n\n");
      const prompt = `${system}\n\nTOOLS: ${tools.map((t) => `${t.name} (${t.description})`).join("; ")}\n\n${transcript}\n\nYour next reply (one JSON object only):`;
      const reply = await invokeCli(prompt);
      stats.calls += 1; stats.ms += reply.ms;
      const json = /\{[\s\S]*\}/.exec(reply.text)?.[0];
      try {
        const parsed = JSON.parse(json ?? "") as { tool?: string; args?: Record<string, unknown>; final?: string };
        if (typeof parsed.final === "string") return { text: parsed.final, toolCalls: [], done: true };
        if (typeof parsed.tool === "string") return { toolCalls: [{ id: `c${++callId}`, tool: parsed.tool, args: parsed.args ?? {} }], done: false };
      } catch { /* fall through */ }
      stats.parseErrors += 1;
      return { text: reply.text.slice(0, 500), toolCalls: [], done: true }; // an unparseable reply ends the case and is scored as given
    },
  };
}

export async function runCase(item: FinqaCase, system: string = activeSystem().system) {
  const stats = { calls: 0, ms: 0, parseErrors: 0 };
  const tools: AgentTool[] = [
    { name: "read_filing_excerpt", description: "Return the report text and table for this question.", schema: z.object({}).strict(),
      async execute() { return { status: "found", text_before_table: item.pre_text, table: item.table, text_after_table: item.post_text }; } },
    { name: "calculate", description: "Evaluate an arithmetic expression.", schema: z.object({ expression: z.string().max(400) }).strict(),
      async execute(args: { expression: string }) { try { return { ok: true, value: calculate(args.expression) }; } catch (error) { return { ok: false, error: (error as Error).message }; } } },
  ];
  const frame: ReasoningFrame = {
    frameId: `finqa:${item.id}`, goal: item.qa.question, phase: "execute", status: "pending",
    contextPack: { globalGoal: item.qa.question, currentArtifactDigest: "FinQA public test case", relevantCacheKeys: [], relevantOkfConceptIds: [], openQuestions: [], constraints: ["Read only. Use only the excerpt returned by read_filing_excerpt."], expectedOutputSchema: "ANSWER: <number>" },
    toolAllowlist: tools.map((tool) => tool.name),
    evidenceState: { required: ["filing excerpt"], availableRefs: [], missingRefs: [], staleRefs: [] },
  };
  const started = Date.now();
  try {
    const receipt = await runReasoningFrame({ rt: inMemoryRoomTools(), frame, tools, model: cliModel(stats), maxSteps: MAX_STEPS, includeRoomContext: false, systemPrompt: system });
    const readExcerpt = receipt.agentResult.trace.some((event) => event.tool === "read_filing_excerpt" && (event.result as { status?: string })?.status === "found");
    const verdict = scoreAnswer(receipt.agentResult.finalText, item.qa.exe_ans, item.qa.answer ?? "", 0.01) as { correct: boolean; reason: string };
    const strict = scoreAnswer(receipt.agentResult.finalText, item.qa.exe_ans, item.qa.answer ?? "", 0.001) as { correct: boolean };
    return {
      id: item.id, question: item.qa.question, gold: item.qa.exe_ans, answer: receipt.agentResult.finalText.slice(0, 200),
      // An answer only counts if the agent was observed reading the excerpt first.
      correct: verdict.correct && readExcerpt, correctStrict: strict.correct && readExcerpt, numericMatch: verdict.correct, reason: readExcerpt ? verdict.reason : "answered without reading the excerpt",
      readExcerpt, frameStatus: receipt.status, stopReason: receipt.agentResult.stopReason, toolCalls: receipt.agentResult.trace.map((event) => event.tool),
      modelCalls: stats.calls, modelMs: stats.ms, parseErrors: stats.parseErrors, wallMs: Date.now() - started, error: receipt.runtimeError,
    };
  } catch (error) {
    return { id: item.id, question: item.qa.question, gold: item.qa.exe_ans, answer: "", correct: false, correctStrict: false, numericMatch: false, reason: "run failed", readExcerpt: false, frameStatus: "failed", stopReason: "error", toolCalls: [], modelCalls: stats.calls, modelMs: stats.ms, parseErrors: stats.parseErrors, wallMs: Date.now() - started, error: String((error as Error).message).slice(0, 300) };
  }
}

export type CaseResult = Awaited<ReturnType<typeof runCase>>;

/** Run cases through a fixed-size pool, in order. `onProgress` gets the finished results so far. */
export async function runCases(cases: FinqaCase[], system: string, concurrency: number, onProgress?: (done: CaseResult[]) => void): Promise<CaseResult[]> {
  const results: CaseResult[] = new Array(cases.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, 8)) }, async () => {
    while (next < cases.length) {
      const index = next++;
      results[index] = await runCase(cases[index], system);
      onProgress?.(results.filter(Boolean));
    }
  }));
  return results;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("evals/public-lanes/finqa/run.ts")) {
  const dataPath = resolve(arg("data")!);
  const outPath = resolve(arg("out")!);
  const limit = Math.min(Number(arg("limit", "50")), 1147);
  const concurrency = Math.max(1, Math.min(Number(arg("concurrency", "4")), 8));
  const raw = readFileSync(dataPath);
  const cases = (JSON.parse(raw.toString("utf8")) as FinqaCase[]).slice(0, limit); // file order, no selection
  const startedAt = new Date().toISOString();
  const active = activeSystem();
  const results = await runCases(cases, active.system, concurrency, (done) => process.stdout.write(`\r${done.length}/${cases.length} done, ${done.filter((r) => r.correct).length} correct `));
  const correct = results.filter((r) => r.correct).length;
  const receipt = {
    schema: "noderoom.public-lane-receipt.v1",
    lane: "finqa-numeric-match",
    title: "FinQA (public test, first 50)",
    dataset: { name: "FinQA", source: "https://github.com/czyssrs/FinQA", commit: "0f16e2867befa6840783e58be38c9efb9229d742", file: "dataset/test.json", sha256: createHash("sha256").update(raw).digest("hex"), license: "MIT", casesInFile: 1147, selection: `first ${cases.length} cases in file order` },
    harness: "NodeAgent runReasoningFrame, one frame per case, tools: read_filing_excerpt, calculate",
    instructionsGeneration: active.generation,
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
