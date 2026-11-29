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

## Limits

- **Not the official metric.** FinQA's own metric executes the model's reasoning program. This
  compares the final number only.
- **No retrieval.** A tool hands the agent the right excerpt. Finding the page is not tested.
- **Old, well-known data.** FinQA dates from 2021 and is widely used in training. Read the score as
  a sanity check that the harness and tools work, not as evidence of capability.
- **One run of 50.** The 95% interval is wide (see the board). No repeat runs, no variance estimate.
- **Token use is not recorded**, because the model is reached through a subscription CLI.
