# Public lane: FinAuditing (evals/public-lanes/finauditing)

## 2026-12-02 — Narrow two FinSM conclusions after an independent check

An independent pass recomputed every number from the receipts and confirmed
them, and found two conclusions stronger than the evidence. Both are rewritten.

"FinSM needs the filing" is withdrawn. The no-filing run scored 0 because the
agent returned an empty list every time, which shows it did not guess, not that
guessing fails. A fixed list per question fitted on the reference answers
scores 17.1% macro-F1 with no filing and no model; that row is now in the
audit, the README and the image.

"Most of FinSM's difficulty is the answer format" is narrowed. Comparing only
the member half of each pair on the plain run gives 15.7%, not 43.4%, so the
added line changed what the agent looked for, not only how it wrote it. The
write-up now also says the harness's own reply line is part of the plain run.

Added `receipt-checks.py` and its output, so the scorer agreement, the 40-case
re-run and the variation between identical prompts each have a file behind them.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `docs/eval/public-lanes/finauditing/receipt-checks.json`, `dataset-audit.json`, `tests/proofBoard.test.ts`

## 2026-12-02 — Run the agent on FinAuditing for the first time, with controls

The certified release's FinAuditing row scored a baseline with no agent run.
This lane runs the agent on two of the benchmark's three tasks, each beside a
control that should score badly if the task tests what it says.

FinRE (440 cases, name the error linking two elements): the agent scored 424
with the whole filing and 418 when it had to search the filing with tools. But
with no filing it scored 353, and a three-line rule on the wording of the
question scored 440. The task does not test reading the filing.

FinSM (330 cases, list the concepts that break a rule): 0 with no filing, so
the control is clean. With the benchmark's prompt the agent scored 9.9%
macro-F1. 283 of the 330 reference answers use an `axis=member` form the prompt
never shows; with one added line stating that form, 43.4%. That row is our
setting, not the benchmark's. 128 cases share an identical prompt with a case
whose reference answer differs.

FinMR was not run: its official score needs a paid judge model. FinSM was not
run in search mode. One run per row.

Shared code: `cliModel` and a generic `pool` are now exported from the FinQA
runner, and `parseReply` accepts a list as a final answer.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `docs/eval/public-lanes/finauditing/` (seven run receipts and `dataset-audit.json`), `tests/publicLaneFinauditing.test.ts`, `evals/public-lanes/finauditing/README.md`
