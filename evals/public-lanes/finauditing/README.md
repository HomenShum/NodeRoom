# FinAuditing, run with controls

**Unofficial exploration lane. Run on 2026-12-02; one FinSM row re-run on 2026-12-04. Not part of the certified proof release.**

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

On one task a control with no model scored higher than the agent. On the other, one added line
stating an answer form the test never shows moved the score from 9.9% to 43.4%. Those two findings
are the result of this lane. The agent's scores are only meaningful next to them.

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

**What this shows: in this release of the data, FinRE does not test reading the filing.** The two
elements named in the question give the answer away by how their names end. If the first ends in
`Axis` the answer is `CombinationErr`; otherwise, if the second ends in `Abstract` it is
`Inappropriateness`; otherwise it is `Reversal`. The task's own definitions suggest that rule (they
speak of "an axis" and "an abstract category"); that it is right on every one of the 440 cases is
what we observed. It is in `run.ts` as `wordingRule`. Every model run scored lower than the rule.
The two runs that had the filing made all of their mistakes between `Reversal` and
`Inappropriateness` (16 and 22 cases). The 440 cases are 260 distinct prompts and 138 distinct
pairs of concepts.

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

| Run | What was given | Exact answers | Hit rate (avg) | Recall (avg) | Macro-F1 (avg) |
| --- | --- | --- | --- | --- | --- |
| Fixed list per question (control) | No model, no filing: one list per question, fitted on the reference answers | not counted | 61.1% | 48.2% | 17.1% |
| No filing (control) | The task text and the question only | 0 of 330 | 0.0% | 0.0% | 0.0% |
| Whole filing | The benchmark's task text | 25 of 330 | 12.2% | 10.2% | 9.9% |
| Whole filing, bare reply line | The same, with our reply line cut down to its wrapper | 23 of 330 | 13.4% | 11.2% | 10.2% |
| Whole filing, format told | The same, plus one line on how to write a pair | 52 of 330 | 67.1% | 58.7% | 43.4% |

"avg" is the mean over the first 1, 5, 10 and 20 entries of the list, as the benchmark reports it.

**What this shows, and what it does not.**

*The reference answers use a form the agent is never shown.* 283 of the 330 reference answers are
pairs written `axis=member` (for example
`us-gaap:BalanceSheetLocationAxis=us-gaap:OtherCurrentLiabilitiesMember`). That form appears nowhere
in what the agent is given: not in the task text, not in any filing section, not in the question
(0 of 330 prompts, `dataset-audit.json`). The question does ask for "axis-member pairs", so the
unit is stated; how to write one is not, and the task text's one example lists bare concept names.

*One added line moved the score from 9.9% to 43.4%.* The line, `PAIR_FORMAT_HINT` in `run.ts`, tells
the agent how to write a pair and nothing about any answer. **That row is our setting, not the
benchmark's. Do not compare it with published scores.**

*The line did more than fix the spelling of answers.* On the plain run, comparing only the member
half of each pair would have given 15.7%, not 43.4%. Of the 201 pair cases the agent got a hit on
once it was told the form, the plain run had named a right member in only 30 and had returned an
empty list in 68. So the line changed what the agent went looking for. We have not separated how
much of the gain is form and how much is the agent understanding the question better.

*Our own reply line is part of the plain run, and it is not what held the score down.* The harness
adds one line of its own to the benchmark's task text, saying how to reply. In FinSM that line
repeats the benchmark's bare-concept example and adds "[] if you find none", which the benchmark
never says. The plain run returned an empty list in 132 of 330 cases. To measure what our line
caused, we ran the 330 cases again with a reply line that carries only the wrapper the harness
needs (`--bare-reply`, the "bare reply line" row). Empty lists fell from 132 to 97, and macro-F1
was 10.2% against 9.9%. On the 283 pair cases the agent got a hit in 1 with the ordinary line and
in 6 with the bare one; on the 47 cases whose answer is bare concepts, in 41 both times. So our
clause changed how often the agent gave up, and barely changed how often it was right. With one run
each and no variance estimate, we do not read the 0.3-point difference as an effect. Every model
run still gets a reply line from the harness, so "the benchmark's task text" is accurate and "the
benchmark's prompt, unchanged" would not be.

*This lane does not show that FinSM needs the filing.* With no filing the agent returned an empty
list all 330 times. That shows it did not guess; it does not show guessing would fail. A fixed
list per question, built from the reference answers themselves (so an upper bound, not a fair
method), reaches 17.1% macro-F1 and a 61.1% hit rate with no filing and no model. That is above the
agent with the benchmark's task text (9.9%) and close to the format-told agent's hit rate (67.1%),
though well below its macro-F1 (43.4%). The same few concepts recur across filings.

*Many cases cannot all be answered right.* The 330 cases contain only 183 distinct prompts, and 128
cases sit in groups where the prompt is word-for-word identical but the reference answers differ.
No method that answers the same prompt the same way can get more than 270 of 330 exactly right.

For reference, the paper's best FinSM scores over the first 20 entries are 12.42% hit rate and
10.17% macro-F1 (DeepSeek-V3, Table 5 of version 3, read on 2026-12-02). Our plain run scored 12.7%
and 10.8% there, and 14.2% and 11.3% with the bare reply line. As with FinRE this is not
like-for-like: a newer model, our reply line, and our port of the scorer.

## What was not done

- **FinMR, the third task, was not run.** Its official score needs a paid model as judge.
- **FinSM was not run in search mode.** Only the whole-filing setting was measured.
- **One run per row, and answers do vary.** Because many cases share an identical prompt, one run
  already contains repeats. In the plain FinSM run, 35 of the 79 prompts used by more than one case
  got different lists for different cases; in the no-filing FinRE run, 24 of 58. With the filing,
  FinRE varied on 2 of 58. A second run would not give exactly these numbers.
- **Not the official scorer.** `score.mjs` ports the metric definitions from the benchmark's
  evaluator notebooks (`StartKit/evaluateFinRE.ipynb`, `StartKit/evaluateFinSM.ipynb` at commit
  `cee2b4e5`). `receipt-checks.py` recomputes the FinRE numbers with scikit-learn and the FinSM
  numbers with the upstream formulas re-typed in Python; both agree to within floating-point error
  on every receipt (`receipt-checks.json`).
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
python -I evals/public-lanes/finauditing/receipt-checks.py docs/eval/public-lanes/finauditing finre.jsonl finsm.jsonl receipt-checks.json

npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode rule   --data finre.jsonl --out finre-rule.json   --limit 440
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode blind  --data finre.jsonl --out finre-blind.json  --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode full   --data finre.jsonl --out finre-full.json   --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode search --data finre.jsonl --out finre-search.json --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finsm --mode full   --data finsm.jsonl --out finsm-full.json   --limit 330 --launcher <codex wrapper> [--format-hint] [--bare-reply]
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
in each (recorded in `receipt-checks.json`; the two re-run files themselves are not committed).
