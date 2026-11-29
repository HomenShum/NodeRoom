# Public lane: FinQA (evals/public-lanes/finqa)

## 2026-11-29 — Add a gated loop in which the agent rewrites its own instructions

Add `improve.ts`. The agent's failures on a development set are shown to the same
model, which proposes revised instructions. A proposal is refused if it breaks
the reply format or mentions a failed case, kept only if it beats the current
instructions on unseen validation questions by more than run-to-run noise, and
adopted only if it is no worse on an untouched test set.

First run: two proposals, each one question better out of 60, neither kept. No
change adopted. The hand-written instructions scored 152 of 190 (80%) across
the three sets. Also recorded: at least three of the seven original misses are
errors in the dataset's reference answers.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/harnessImprovementGate.test.ts`, `docs/eval/public-lanes/finqa-improvement-ledger.json`

## 2026-11-29 — Run the first 50 FinQA test questions through the NodeAgent frame

Add a runner that gives the agent two tools (read the filing excerpt, calculate)
and scores the stated answer by numeric match. One run: 43 of 50 correct at 1%
tolerance, 41 at 0.1%, `gpt-6.1-terra` at medium effort through a signed-in Codex
CLI, no API charge. This is not FinQA's official metric, retrieval is not tested,
and the dataset is old enough to be in training data. The dataset is not committed.

**Commit**: `25437fa`. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/publicLaneFinqa.test.ts`, `docs/eval/public-lanes/finqa-first50.json`
