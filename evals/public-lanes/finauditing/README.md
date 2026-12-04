# FinAuditing, run with controls

**Unofficial exploration lane. Run on 2026-12-02; one FinSM row re-run and the FinMR task added on 2026-12-04. Not part of the certified proof release.**

## What this is, in plain words

An auditor checking a company's regulatory filing has to answer questions like "these two line
items are linked in the filing; is that link wrong, and how?" or "which items in this filing break
this rule?". FinAuditing ([paper](https://arxiv.org/abs/2510.08886), CC-BY-4.0) is a public test
built from real US company filings (in the XBRL format regulators use) with known errors in them.
Each case hands over about 100,000 characters of one filing and asks one question.

We ran our agent on all three of its tasks. Before believing any score, we also ran **controls**:
runs that should score badly if the test measures what it says it measures. An agent that never
sees the filing should not be able to audit it. A rule that only reads the question should not
either.

On the first task a control with no model scored higher than the agent. On the second, one added
line stating an answer form the test never shows moved the score from 9.9% to 43.4%. On the third,
more than a third of the cases ask for a number that is not in what the agent is given. Those three
findings are the result of this lane. The agent's scores are only meaningful next to them.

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

*Our own reply line is part of the plain run, and taking out what it adds did not raise the
score.* The harness adds one line of its own to the benchmark's task text, saying how to reply. In
FinSM that line repeats the benchmark's bare-concept example, asks for the list "most certain
first", and adds "[] if you find none", which the benchmark never says. The plain run returned an
empty list in 132 of 330 cases. To measure what our line caused, we ran the 330 cases again with a
reply line that carries only the wrapper the harness needs (`--bare-reply`, the "bare reply line"
row). Macro-F1 was 10.2% against 9.9%. On the 283 pair cases the agent got a hit in 1 with the
ordinary line and in 6 with the bare one; on the 47 cases whose answer is bare concepts, in 41 both
times. With one run each and no variance estimate, we do not read the 0.3-point difference as an
effect. Empty lists fell from 132 to 97: 46 cases were empty only with the ordinary line and 11
only with the bare one. We do not credit that fall to the "[] if you find none" clause. The bare
line removes three things at once, the two runs were made two days apart, and inside a single run
the same prompt got an empty list for one case and a list for another in 10 of 79 repeated prompts
with the ordinary line and 19 of 79 with the bare one. Every model run still gets a reply line from
the harness, so "the benchmark's task text" is accurate and "the benchmark's prompt, unchanged"
would not be.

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

### FinMR: give the value a filing reports, and the value it should be (332 cases)

Each case names one line item and one period and asks two things: what value does the filing
report for it, and what should that value be under the filing's own calculation rules (for example,
a total that has to equal the sum of its parts). A case counts only if both numbers are right.

| Run | What was given | Both values right | Accuracy | Reported value right |
| --- | --- | --- | --- | --- |
| Code-only reader (control) | No model: code that finds the fact for the item and period, and answers that value and the same value with its sign flipped | 45 of 332 | 13.6% | 184 of 332 |
| No filing (control) | The task text and the two questions only | 0 of 332 | 0.0% | 15 of 332 |
| Whole filing | The filing in the prompt, one model call | 103 of 332 | 31.0% | 184 of 332 |

**How this was scored: it is not the benchmark's score.** The benchmark gives each answer to a
judge model (`gpt-5-mini` in its notebook) together with three written rules: the answer must be an
object with exactly the two fields; the reported value must equal the reference as a number; the
calculated value must equal the reference as a number. No judge model was called here. `judgeFinMR`
in `score.mjs` applies the three rules in code, in the judge prompt's order, and the tests run it
on the four worked examples in the benchmark's `evaluate-FinMR-example.ipynb`. Three things follow
from that:

- Nothing was compared with what the judge model actually outputs. Where it is lenient or
  inconsistent, these numbers will differ from the benchmark's.
- The "as a number" rule carries the result. 528 of the 664 reference values are written with
  thousands commas and no answer is, so matching the values as text would give 14 of 332, not 103.
  The judge prompt itself says `-1,284` equals `-1284`.
- The judge model would see the model's raw reply. Here the harness's `{"final": ...}` wrapper is
  removed first, and the raw reply is not kept in the receipt. A value written with a currency sign
  or a word would count as wrong in code; no answer in the whole-filing run contained one.

`receipt-checks.py` re-types the rules in Python and gives the same four counts as `score.mjs` on
both receipts (`receipt-checks.json`).

**What this shows, and what it does not.**

*The controls score low here.* With no filing the agent answered zero for both values all 332 times
and got no case right. (It is credited with 15 reported values because in 15 cases the reference
reported value is zero.) Code with no model gets 45. The agent with the filing gets 103. As with
FinSM, the no-filing run shows the agent did not guess, not that guessing would fail. Two exact
numbers are much harder to guess than one of three labels, but we did not test a guessing method.

*More than a third of the cases ask for a number that is not in what the agent is given.* In 128 of
the 332 cases, no fact of the item asked about carries the reference reported value anywhere in the
prompt (`dataset-audit.json`). A fact for any period counts, so 128 is a floor. In 122 of those 128
the section of the filing that holds the reported facts is one of the 185 the dataset cut off
before its end, at about 32,768 characters. The task text says to answer 0 for a value that is not
found. The agent did that in all 128, and all 128 were marked wrong. So a method that reads the
value from what it is given can get at most 204 of 332 (61.4%), except by guessing. The agent got
103 of those 204 (50.5%).

*Where the other cases were lost.* In the 204 cases where the reported value can be read, the agent
read it wrong in 20, and read it right but gave the wrong calculated value in 81. In 46 of the 81 it
answered zero for the calculated value, which the task text allows when a value is "not computable".

*On sign errors the agent usually read the value and then missed the flip.* In 117 cases the
reference calculated value is the reported value with its sign flipped: the filing reports a number
with the wrong sign. In 52 of the 117 the reported value cannot be read at all (the paragraph
above). In the other 65 the agent read the reported value right in 45 and then gave the right
calculated value in 11. Code that only flips the sign gets 45 of 332 in all. On the other 215 cases
the agent got 92.

*Some cases cannot all be answered right.* The 332 cases are 295 distinct prompts, and 50 cases sit
in groups where the prompt is word-for-word identical but the reference answers differ. No method
that answers the same prompt the same way can get more than 307 of 332.

For reference, the paper's best FinMR accuracy is 13.86% (Fin-o1-14B, Section 4.3 and Figure 4 of
version 3, read on 2026-12-04). This is further from like-for-like than the other two tasks: a
newer model, our reply line, and a scorer that is code where the paper's is a judge model.

## What was not done

- **FinMR was not scored by the benchmark's judge model.** That needs a paid model. The FinMR
  numbers here are the judge's written rules applied in code.
- **FinSM and FinMR were not run in search mode.** Only the whole-filing setting was measured.
- **One run per row, and answers do vary.** Because many cases share an identical prompt, one run
  already contains repeats. In the plain FinSM run, 35 of the 79 prompts used by more than one case
  got different lists for different cases; in the no-filing FinRE run, 24 of 58. With the filing,
  FinRE varied on 2 of 58, and FinMR on 1 of 21. A second run would not give exactly these numbers.
- **Not the official scorer.** `score.mjs` ports the metric definitions from the benchmark's
  evaluator notebooks (`StartKit/evaluateFinRE.ipynb`, `StartKit/evaluateFinSM.ipynb` and, for the
  judge's rules, `StartKit/evaluateFinMR.ipynb`, at commit `cee2b4e5`). `receipt-checks.py`
  recomputes the FinRE numbers with scikit-learn, the FinSM numbers with the upstream formulas
  re-typed in Python, and the FinMR counts with the judge's rules re-typed in Python; all agree
  with `score.mjs` on every receipt (`receipt-checks.json`).
- **The dataset cuts filing sections that run past about 32,768 characters**, so some evidence is
  missing for any method.
- **The findings about the benchmark come from one model and one release of the data.** They have
  not been raised with the benchmark's authors.

The certified release's FinAuditing row (see the proof release table in the root README) scored a
baseline output with no agent run: 142 of 440 on FinRE, which is what always answering
`Inappropriateness` scores, and 0% on FinSM. It checked the format of FinMR answers and did not
score them. This lane is the first time the agent actually ran on
this benchmark. It does not replace that row.

## Reproduce

The dataset is not committed. Download `TheFinAI/FinRE`, `TheFinAI/FinSM` and `TheFinAI/FinMR` from Hugging Face, then:

```bash
python -I evals/public-lanes/finauditing/export.py <FinRE parquet> finre.jsonl
python -I evals/public-lanes/finauditing/export.py <FinSM parquet> finsm.jsonl
python -I evals/public-lanes/finauditing/export.py <FinMR parquet> finmr.jsonl
python -I evals/public-lanes/finauditing/dataset-audit.py finre.jsonl finsm.jsonl dataset-audit.json finmr.jsonl
python -I evals/public-lanes/finauditing/receipt-checks.py docs/eval/public-lanes/finauditing finre.jsonl finsm.jsonl receipt-checks.json <folder with the two 40-case re-runs> finmr.jsonl

npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode rule   --data finre.jsonl --out finre-rule.json   --limit 440
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode blind  --data finre.jsonl --out finre-blind.json  --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode full   --data finre.jsonl --out finre-full.json   --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finre --mode search --data finre.jsonl --out finre-search.json --limit 440 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finsm --mode full   --data finsm.jsonl --out finsm-full.json   --limit 330 --launcher <codex wrapper> [--format-hint] [--bare-reply]
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finmr --mode blind  --data finmr.jsonl --out finmr-blind.json  --limit 332 --launcher <codex wrapper>
npx --no-install tsx evals/public-lanes/finauditing/run.ts --task finmr --mode full   --data finmr.jsonl --out finmr-full.json   --limit 332 --launcher <codex wrapper>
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
