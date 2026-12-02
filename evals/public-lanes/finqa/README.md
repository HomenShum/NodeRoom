# FinQA exploration lane

An analyst is handed a page of an annual report, a table and a question such as "what is the net
change in net revenue during 2015?", and has to state the number. FinQA is a public set of 1,147
such test questions written by finance experts. This lane runs them through NodeRoom's own agent
harness to answer one thing: given the excerpt and a calculator, does the agent state the right
number?

It is an **exploration lane**. Its score is not part of the certified proof release and must never
be quoted as an official FinQA result.

## What was run

| | |
| --- | --- |
| Dataset | FinQA `dataset/test.json` at commit `0f16e286`, MIT. First 50 cases in file order. |
| Harness | `runReasoningFrame`, one frame per case, two tools: `read_filing_excerpt`, `calculate`. |
| Model | `gpt-6.1-terra`, medium effort, through a signed-in Codex CLI in a read-only sandbox. No API key, no API charge. |
| Scorer | Numeric match on the stated final answer, 1% relative tolerance (`score.mjs`). An answer counts only if the agent was observed reading the excerpt. |
| Result | See the receipt: [`docs/eval/public-lanes/finqa-first50.json`](../../../docs/eval/public-lanes/finqa-first50.json). |

## Re-run it

The dataset is not committed here. Fetch `dataset/test.json` from
<https://github.com/czyssrs/FinQA> at the commit above, then:

```bash
node evals/public-lanes/finqa/score.mjs --selftest <path>/test.json 1147    # scorer self-test, no model
npx --no-install tsx evals/public-lanes/finqa/run.ts --data <path>/test.json \
  --out docs/eval/public-lanes/finqa-first50.json --limit 50 --concurrency 4
node scripts/proof-board.mjs                                                 # redraw the board
```

The runner shells out to a local launcher that wraps `codex exec`; pass `--launcher` (or set
`FINQA_CODEX_LAUNCHER`) to point at yours; there is no default. It reads no provider key.

## Two ways to run it, and what a run costs

Someone who wants to run all 1,147 questions, or run them again after every change, cares how long
a run takes. Measured on the machine these receipts came from: a model call that does nothing takes
about 4.8 seconds, and an average real call takes 7.4. Two thirds of every call is the fixed cost
of starting the CLI, so the number of calls per question is what a run costs.

| Mode (`--mode`) | What happens | Calls per question | First 50 questions |
| --- | --- | --- | --- |
| `tool-loop` (default) | The agent asks for the excerpt, asks for arithmetic, then answers. | about 2.8 | 262 s at 4 at a time, 139 calls, 43 correct |
| `single-turn` | The harness fetches the excerpt first and evaluates the arithmetic the agent writes. | 1 | 35 s at 12 at a time, 50 calls, 44 correct |

That is 7.5 times faster and 2.8 times fewer calls on the same 50 questions, with no question lost
(one gained). The two modes do not measure the same thing: `tool-loop` shows the agent using its
tools, `single-turn` hands it the evidence. Receipts record which mode produced them, and each mode
keeps its own adopted instructions.

A failed or timed-out model call is retried twice (after 4 and 12 seconds) before the question is
recorded as failed to run. Up to 16 questions run at once.

## Letting the agent improve its own instructions

`improve.ts` lets the agent rewrite the instructions it runs under, and keeps a rewrite only if it
holds up on questions the rewrite never saw.

Someone maintaining this agent wants fewer wrong answers. The obvious loop (show the agent its
failures, let it rewrite its instructions, re-run the same questions) reports an improvement
almost every time, because the new instructions fit the questions they were written from. So each
generation here works on three separate sets of questions:

1. The agent runs on a **development** set and its failures are collected.
2. The same model proposes revised instructions from those failures.
3. A fixed check refuses the proposal if it changes the reply format, is too long, or mentions a
   failed case's company, page, question or reference answer.
4. The proposal runs on a **validation** set it never saw, paired case by case against the current
   instructions. It is kept only if it wins by at least two questions and by more than the same
   instructions differ from themselves when run twice (the noise floor, measured each run).
5. At the end the first and last instructions both run once on an untouched **test** set. A kept
   proposal is adopted (written to `champion.json`, which `run.ts` then uses) only if it is no
   worse there.

```bash
npx --no-install tsx evals/public-lanes/finqa/improve.ts --data <path>/test.json \
  --out docs/eval/public-lanes/finqa-improvement-ledger.json --launcher <codex wrapper> \
  --generations 2 --dev 0:50 --val 50:110 --test 110:190 --concurrency 5
```

### First run, 2026-11-29

Ledger: [`docs/eval/public-lanes/finqa-improvement-ledger.json`](../../../docs/eval/public-lanes/finqa-improvement-ledger.json).

| | Result |
| --- | --- |
| Noise floor | 0 of 60 validation answers changed between two identical runs |
| Generation 1 proposal | 45 of 60 against 44 of 60: one question gained, none lost. **Not kept** (needs two). |
| Generation 2 proposal | 45 of 60 against 44 of 60: one question gained, none lost. **Not kept.** |
| Outcome | No change adopted. The hand-written instructions stay in force. |
| Hand-written instructions on all 190 questions | 152 correct (80%): 43 of 50, 44 of 60, 65 of 80 |

What this shows: the loop runs end to end and the gate holds. Two rewrites that each looked like
an improvement on paper (longer, more careful instructions about periods, units and signs) were
each worth one question out of 60, and a different question each time. That is not enough to tell
from luck, so nothing changed. It does not show that the instructions cannot be improved.

The threshold of two was set before the run and was not changed after seeing the result.

One thing to watch, visible in the ledger: the first proposal taught "for a high and a low, use
(high - low) / low". It learned that from a development question whose reference answer is itself
doubtful (see Limits). The validation gate is what stops such a habit from being adopted on the
strength of the questions that taught it.

About 1,070 model calls, 25 minutes, no API charge.

### Second run, all 1,147 questions, 2026-11-30

Ledger: [`docs/eval/public-lanes/finqa-improvement-ledger-full.json`](../../../docs/eval/public-lanes/finqa-improvement-ledger-full.json).
Run in `single-turn` mode, 16 questions at a time: development questions 1 to 150, validation 151
to 550, test 551 to 1,147. Before this run the rule gained a third bar: wins minus losses must also
reach `ceil(1.64 * sqrt(wins + losses))`, a one-sided sign test.

| | Result |
| --- | --- |
| Noise floor | 11 of 400 validation answers changed between two identical runs (6 one way, 5 the other) |
| Generation 1 rewrite | 299 of 400 against 317: 10 gained, 28 lost. **Not kept.** |
| Generation 2 rewrite | 294 of 400 against 317: 7 gained, 30 lost. **Not kept.** |
| Generation 3 rewrite | 319 of 400 against 317: 7 gained, 5 lost. **Not kept** (needs 6, has 2). |
| Outcome | No change adopted. The hand-written instructions stay in force. |
| Hand-written instructions on all 1,147 questions | 898 correct (78.3%): 122 of 150, 317 of 400, 459 of 597 |

What this shows that the first run could not:

- **The first two rewrites made the agent worse**, by 18 and 23 questions out of 400. On 60
  questions the same kind of rewrite looked one question better. A small validation set did not
  only fail to see an improvement; it failed to see a regression.
- **The third rewrite is the case the sign test was added for.** Two questions better with twelve
  answers changing is what chance looks like. Under the earlier rule (at least two, and more than
  the noise of one) it would have been kept.
- **The agent is not fully repeatable.** 11 of 400 answers changed between identical runs. On 60
  questions none did, which was luck.

2,747 questions answered in 29 minutes (about 94 a minute), no failed calls, no retries, no API
charge. The first run answered 370 in 25 minutes.

## Limits

- **Not the official metric.** FinQA's own metric executes the model's reasoning program. This
  compares the final number only.
- **No retrieval.** A tool hands the agent the right excerpt. Finding the page is not tested.
- **Old, well-known data.** FinQA dates from 2021 and is widely used in training. Read the score as
  a sanity check that the harness and tools work, not as evidence of capability.
- **One run of 50.** The 95% interval is wide (see the board). No repeat runs, no variance estimate.
- **Token use is not recorded**, because the model is reached through a subscription CLI.
- **Some reference answers are wrong, so some "misses" are not agent mistakes.** Checked by reading
  the dataset's own solution program for each of the seven misses in the first 50:
  - `SYY/2006/page_71.pdf-1` asks for the change from 2005 to 2006. The reference computes 2004 to
    2005 (`(92710000 - 86842000) / 86842000` = 6.76%). The agent's 8.61% is the 2005 to 2006 figure.
  - `PNC/2012/page_68.pdf-2` asks for the change from 2008 to 2009. The reference uses the 2011 and
    2012 balances, the only ones in the excerpt. The agent answered that it cannot be determined.
  - `AMT/2016/page_49.pdf-1` asks about a 2015 quarter, "from the highest to the lowest". The
    reference uses the 2016 row and reports a positive change.
  - The other four were not resolved either way.

  So 43 of 50 is a floor under this scorer, and a loop that tunes the agent against these
  references can be rewarded for copying their mistakes. `improve.ts` exists with that in mind.
