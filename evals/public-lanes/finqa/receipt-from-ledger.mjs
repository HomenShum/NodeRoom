// Turns an improvement ledger whose three splits cover the whole file into a lane receipt for the
// results board. It adds nothing: the per-question verdicts are the ledger's own generation-0 runs
// (the first validation run, not the repeat), in file order.
//
//   node evals/public-lanes/finqa/receipt-from-ledger.mjs docs/eval/public-lanes/finqa-improvement-ledger-full.json docs/eval/public-lanes/finqa-full-1147.json
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [ledgerPath, outPath] = process.argv.slice(2);
const ledger = JSON.parse(readFileSync(resolve(ledgerPath), "utf8"));
const { dev, validation, test } = ledger.splits;
if (dev[0] !== 0 || dev[1] !== validation[0] || validation[1] !== test[0]) throw new Error("the ledger's splits are not contiguous from the first case");
const results = [...ledger.baseline.dev.perCase, ...ledger.baseline.validationFirstRun.perCase, ...ledger.test.generation0.perCase];
if (results.length !== test[1]) throw new Error(`expected ${test[1]} verdicts, found ${results.length}`);
if (new Set(results.map((r) => r.id)).size !== results.length) throw new Error("a case appears twice");
const parts = [ledger.baseline.dev, ledger.baseline.validationFirstRun, ledger.test.generation0];
const correct = results.filter((r) => r.correct).length;
const receipt = {
  schema: "noderoom.public-lane-receipt.v1",
  lane: "finqa-numeric-match",
  title: `FinQA (public test, all ${results.length.toLocaleString("en-US")})`,
  derivedFrom: ledgerPath.replace(/\\/g, "/"),
  dataset: { ...ledger.dataset, source: "https://github.com/czyssrs/FinQA", casesInFile: results.length, selection: `all ${results.length.toLocaleString("en-US")} cases in file order` },
  harness: "NodeAgent runReasoningFrame, one frame per case, single-turn: the harness fetches the excerpt and evaluates the agent's arithmetic",
  instructionsGeneration: 0,
  mode: ledger.mode,
  model: { name: ledger.model.name, effort: ledger.model.effort, route: ledger.model.route, apiCostUsd: 0, tokensRecorded: false },
  scorer: { name: "numeric match on the stated final answer", official: false, tolerance: ledger.scorer.tolerance, note: "Not FinQA's execution accuracy. The agent is handed the excerpt." },
  caveats: ["Not comparable with the tool-loop row: here the agent is handed the excerpt and replies once.", "Some FinQA reference answers are wrong; see the lane README.", "One run per question.", "FinQA dates from 2021 and is widely used in training."],
  startedAt: ledger.startedAt,
  finishedAt: ledger.finishedAt,
  summary: { cases: results.length, correct, accuracy: correct / results.length, runFailures: parts.reduce((n, p) => n + p.runFailures, 0), modelCalls: parts.reduce((n, p) => n + p.modelCalls, 0), retries: parts.reduce((n, p) => n + (p.retries ?? 0), 0) },
  // Verdicts only: the questions and answers stay in the dataset and are not copied here, so this lane has no case gallery.
  gallery: false,
  results,
};
writeFileSync(resolve(outPath), `${JSON.stringify(receipt, null, 2)}\n`);
console.log(`wrote ${outPath}: ${correct}/${results.length} correct`);
