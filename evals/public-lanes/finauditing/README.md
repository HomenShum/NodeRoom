# FinAuditing, run with controls

**Unofficial exploration lane. Run on 2026-12-02. Not part of the certified proof release.**

## What this is, in plain words

An auditor checking a company's regulatory filing has to answer questions like "these two line
items are linked in the filing; is that link wrong, and how?" or "which items in this filing break
this rule?". FinAuditing ([paper](https://arxiv.org/abs/2510.08886), CC-BY-4.0) is a public test
built from real US company filings (in the XBRL format regulators use) with known errors in them.
Each case hands over about 100,000 characters of one filing and asks one question.

We ran our agent on two of its three tasks. Before believing any score, we also ran **controls**:
runs that should score badly if the test measures what it says it measures. An agent that never
sees the filing should not be able to audit it. A rule that only reads the question should not
either.

On one task the controls scored as well as the agent. On the other, most of the difficulty turned
out to be an answer format the test never states. Those two findings are the result of this lane.
The agent's scores are only meaningful next to them.

![FinAuditing with controls](../../../docs/release/media/finauditing-controls-light.svg)

## Results

Same model in every model row: `gpt-6.1-terra`, medium effort, through the NodeAgent frame runner
on a signed-in Codex CLI. No API charge. One run each, so there is no variance estimate.

### FinRE: name the kind of error that links two elements (440 cases, 3 possible answers)

| Run | What the agent was given | Correct | Accuracy | Macro-F1 |
| --- | --- | --- | --- | --- |
| Wording rule (control) | No model, no filing: three lines of code reading the question | 440 of 440 | 100.0% | 1.000 |
| No filing (control) | The task text and the question only | 353 of 440 | 80.2% | 0.837 |
| Whole filing | The filing in the prompt, one model call | 424 of 440 | 96.4% | 0.955 |
| Search | Three tools to look through the filing, never the filing whole | 418 of 440 | 95.0% | 0.938 |

**What this shows: FinRE does not test reading the filing.** The two elements named in the question
give the answer away by how their names end. If the first ends in `Axis` the answer is
`CombinationErr`; otherwise, if the second ends in `Abstract` it is `Inappropriateness`; otherwise it
is `Reversal`. That rule follows from the task's own definitions, it is in `run.ts` as
`wordingRule`, and it answers all 440 cases. Every model run scored lower than the rule. The two
runs that had the filing made all of their mistakes between `Reversal` and `Inappropriateness`
(16 and 22 cases).

With no filing the agent declined to answer 79 times ("cannot determine without the filing"), which
is the honest reply, and those count as wrong. Of the 361 it did answer, 353 were right.

For reference, the paper's best published FinRE accuracy is 91.82% (GPT-4o, Table 6 of version 3,
read on 2026-12-02). The paper describes the task as requiring interpretation "rather than
surface-level semantic cues"; the wording rule is evidence against that for this release of the data.
Our model is newer than the ones in the paper, so the model rows are not a like-for-like comparison.

In search mode the agent made 4.4 model calls per case and was sent about 58,000 characters per
case in total, against about 103,000 for the whole filing. In all 440 cases it searched or read
the filing before answering.

### FinSM: list the concepts in a filing that break an audit rule (330 cases)

| Run | What the agent was given | Exact answers | Hit rate (avg) | Recall (avg) | Macro-F1 (avg) |
| --- | --- | --- | --- | --- | --- |
| No filing (control) | The task text and the question only | 0 of 330 | 0.0% | 0.0% | 0.0% |
| Whole filing | The benchmark's prompt as written | 25 of 330 | 12.2% | 10.2% | 9.9% |
| Whole filing, format told | The same, plus one line on how to write a pair | 52 of 330 | 67.1% | 58.7% | 43.4% |

"avg" is the mean over the first 1, 5, 10 and 20 entries of the agent's list, as the benchmark
reports it.

**What this shows: FinSM needs the filing, and most of its difficulty as published is an unstated
answer format.** The control is clean: with no filing the agent answered nothing, 330 times.

But 283 of the 330 reference answers are pairs written `axis=member` (for example
`us-gaap:BalanceSheetLocationAxis=us-gaap:OtherCurrentLiabilitiesMember`). The benchmark's prompt
never shows that form; its one example lists bare concept names. An answer naming the right member
without the `axis=` prefix is marked wrong. With the benchmark's prompt as written our agent scored
10.8% macro-F1 and 12.7% hit rate over its first 20 entries, in line with the paper's best at 20
(10.17% and 12.42%, DeepSeek-V3, Table 5). Nearly all of it came from the 47 cases whose answers
are bare concepts: 24 of the 25 exact answers.

One added line, `PAIR_FORMAT_HINT` in `run.ts`, tells the agent how to write a pair and nothing about
any answer. The same 330 cases then score 43.4%. **That row is our setting, not the benchmark's.
Do not compare it with published scores.** It measures the agent with the format ambiguity removed.

A second limit, from `dataset-audit.py`: the 330 cases contain only 183 distinct prompts, and 128
cases sit in groups where the prompt is word-for-word identical but the reference answers differ.
No method that answers the same prompt the same way can get more than 270 of 330 exactly right.

## What was not done

- **FinMR, the third task, was not run.** Its official score needs a paid model as judge.
- **FinSM was not run in search mode.** Only the whole-filing setting was measured.
- **One run per row.** No repeats, so no measure of run-to-run variation.
- **Not the official scorer.** `score.mjs` ports the metric definitions from the benchmark's
  evaluator notebooks (`StartKit/evaluateFinRE.ipynb`, `StartKit/evaluateFinSM.ipynb` at commit
  `cee2b4e5`). The FinRE numbers were checked against scikit-learn and the FinSM numbers against the
  upstream formulas re-typed in Python; both agreed to within floating-point error on every receipt.
- **The dataset cuts every filing section at about 32,768 characters**, so some evidence is missing
  for any method.
- **The findings about the benchmark come from one model and one release of the data.** They have
  not been raised with the benchmark's authors.

The certified release's FinAuditing row (see the proof release table in the root README) scored a
baseline output with no agent run: 142 of 440 on FinRE, which is what always answering
`Inappropriateness` scores, and 0% on FinSM. This lane is the first time the agent actually ran on
this benchmark. It does not replace that row.

## Reproduce

The dataset is not committed. Download `TheFinAI/FinRE` and `TheFinAI/FinSM` from Hugging Face, then:

```bash
python -I evals/public-lanes/finauditing/export.py <FinRE parquet> finre.jsonl
python -I evals/public-lanes/finauditing/export.py <FinSM parquet> finsm.jsonl
python -I evals/public-lanes/finauditing/dataset-audit.py finre.jsonl finsm.jsonl dataset-audit.json

npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode rule   --data finre.jsonl --out finre-rule.json   --limit 440
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode blind  --data finre.jsonl --out finre-blind.json  --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode full   --data finre.jsonl --out finre-full.json   --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode search --data finre.jsonl --out finre-search.json --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finsm --mode full   --data finsm.jsonl --out finsm-full.json   --limit 330 --launcher <codex wrapper> [--format-hint]
```

`export.py` leaves out the dataset's `dqc_id` column on purpose: in FinRE each value of it maps to
exactly one answer, so passing it to the agent would hand over the answer.

Receipts: [`docs/eval/public-lanes/finauditing/`](../../../docs/eval/public-lanes/finauditing/).
Every case is in them with its reference answer, the agent's answer, the tools it called and the
number of characters it was sent. Three FinRE receipts (`blind`, `full`, `search`) were written
before the wording rule was run; each carries one `annotations` entry added afterwards saying so,
and nothing else in them was changed. Those three were also produced by an earlier revision of
`run.ts`, before it was restructured to cover FinSM. The committed code was re-run on the first 40
FinRE cases in `full` and in `search` mode and gave the same answer as the recorded run on 40 of 40
in each.
