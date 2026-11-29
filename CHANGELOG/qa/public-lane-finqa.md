# Public lane: FinQA (evals/public-lanes/finqa)

## 2026-11-29 — Run the first 50 FinQA test questions through the NodeAgent frame

Add a runner that gives the agent two tools (read the filing excerpt, calculate)
and scores the stated answer by numeric match. One run: 43 of 50 correct at 1%
tolerance, 41 at 0.1%, `gpt-6.1-terra` at medium effort through a signed-in Codex
CLI, no API charge. This is not FinQA's official metric, retrieval is not tested,
and the dataset is old enough to be in training data. The dataset is not committed.

**Commit**: `25437fa`. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/publicLaneFinqa.test.ts`, `docs/eval/public-lanes/finqa-first50.json`
