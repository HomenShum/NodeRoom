# Public lane: FinAuditing (evals/public-lanes/finauditing)

## 2026-12-04 — Measure what the harness's own reply line did to the plain FinSM run

The write-up said the harness adds a reply line of its own to the plain FinSM
run, that the line allows an empty list ("[] if you find none"), and that we
had not measured what it caused. This measures it.

New option `--bare-reply` (FinSM only): the reply line carries only the wrapper
the harness needs, with no example and no word about an empty list. The 330
cases were run again with it, same model and effort, whole filing.

Result: empty lists fell from 132 to 97, and macro-F1 was 10.2% against 9.9%.
On the 283 pair cases the agent got a hit in 1 with the ordinary line and in 6
with the bare one; on the 47 bare-concept cases, in 41 both times. Our clause
changed how often the agent gave up and barely changed how often it was right.
One run each, so the 0.3-point difference is not read as an effect. The board
and the root README are unchanged: they still show the 9.9% run, which shares
its reply line with the format-told run beside it.

Cost of the re-run: 330 model calls, 35.2 million prompt characters through a
signed-in Codex CLI, no API charge.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `docs/eval/public-lanes/finauditing/finsm-full-bare-reply.json`, `receipt-checks.json` (`finsmReplyLineCheck`), `tests/proofBoard.test.ts`, `tests/publicLaneFinauditing.test.ts`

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
