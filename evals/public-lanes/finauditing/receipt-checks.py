"""Checks on the committed run receipts. No model, no network. Needs scikit-learn.

    python -I evals/public-lanes/finauditing/receipt-checks.py <receipts dir> <finre.jsonl> <finsm.jsonl> <out.json> [<recheck dir> [<finmr.jsonl>]]

1. Does score.mjs give the benchmark's numbers? FinRE is recomputed with scikit-learn, as the
   benchmark's evaluator does; FinSM with the evaluator's formulas re-typed here.
2. How much do answers vary inside one run? Many cases share a word-for-word identical prompt, so
   one run already contains repeats.
3. FinSM: what did the plain run do on the cases whose reference answer is an axis=member pair?
4. FinSM: did the harness's own reply line hold the plain run down? The same 330 cases were run again
   with a reply line that adds only the wrapper (--bare-reply).
5. Optional: does a later re-run of the first cases with the committed code give the same answers?
6. Optional, FinMR: do the judge rules re-typed here give score.mjs's letters, and where did the
   whole-filing run lose its cases?
"""
import collections
import hashlib
import json
import os
import re
import sys

from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score

LABELS = ["Reversal", "Inappropriateness", "CombinationErr"]
KS = [1, 5, 10, 20]
receipts, finre_path, finsm_path, out_path = sys.argv[1:5]


def receipt(name, folder=receipts):
    return json.load(open(os.path.join(folder, name + ".json"), encoding="utf-8"))


def prompt_hash(path):
    return {json.loads(line)["id"]: hashlib.sha256(json.loads(line)["query"].encode("utf-8")).hexdigest() for line in open(path, encoding="utf-8")}


def repeats(run, hashes):
    """Groups of cases with an identical prompt, and how many of those groups got more than one answer."""
    groups = collections.defaultdict(set)
    sizes = collections.Counter()
    for row in run["results"]:
        groups[hashes[row["id"]]].add(json.dumps(row["prediction"]))
        sizes[hashes[row["id"]]] += 1
    shared = [h for h, n in sizes.items() if n > 1]
    return {"promptsUsedByMoreThanOneCase": len(shared), "ofThoseAnsweredMoreThanOneWay": sum(len(groups[h]) > 1 for h in shared)}


def finsm_at(gold, pred, k):
    hit = rec = f1 = 0.0
    for g, p in zip(gold, pred):
        g, p = set(g), set(p[:k])
        tp = len(g & p)
        precision, r = (tp / len(p) if p else 0.0), tp / len(g)
        hit += tp > 0
        rec += r
        f1 += 2 * precision * r / (precision + r) if precision + r else 0.0
    return hit / len(gold), rec / len(gold), f1 / len(gold)


finre_hash, finsm_hash = prompt_hash(finre_path), prompt_hash(finsm_path)
checks = {"schema": "noderoom.receipt-checks.v1", "metricAgreement": {}, "repeatsInsideOneRun": {}}

for name in ("finre-rule", "finre-blind", "finre-full", "finre-search"):
    run = receipt(name)
    y, p = [r["gold"] for r in run["results"]], [r["prediction"] for r in run["results"]]
    ours = run["summary"]
    theirs = {"accuracy": accuracy_score(y, p), "macroPrecision": precision_score(y, p, labels=LABELS, average="macro", zero_division=0),
              "macroRecall": recall_score(y, p, labels=LABELS, average="macro", zero_division=0), "macroF1": f1_score(y, p, labels=LABELS, average="macro", zero_division=0)}
    checks["metricAgreement"][name] = {"against": "scikit-learn", "largestDifference": max(abs(theirs[k] - ours[k]) for k in theirs)}
    if name != "finre-rule":
        checks["repeatsInsideOneRun"][name] = repeats(run, finre_hash)

for name in ("finsm-blind", "finsm-full", "finsm-full-bare-reply", "finsm-full-format-told"):
    run = receipt(name)
    gold, pred = [r["gold"] for r in run["results"]], [r["prediction"] for r in run["results"]]
    worst = 0.0
    for row in run["summary"]["atK"]:
        hit, rec, f1 = finsm_at(gold, pred, row["k"])
        worst = max(worst, abs(hit - row["hitRate"]), abs(rec - row["recall"]), abs(f1 - row["macroF1"]))
    checks["metricAgreement"][name] = {"against": "the evaluator's formulas, re-typed", "largestDifference": worst}
    checks["repeatsInsideOneRun"][name] = repeats(run, finsm_hash)

# FinSM, the plain run, on the cases whose reference answer is a pair.
half = lambda tags: {tag.split("=")[-1] for tag in tags}  # the member half of "axis=member", or the bare concept
plain, told = receipt("finsm-full"), {r["id"]: r for r in receipt("finsm-full-format-told")["results"]}
pair_cases = [r for r in plain["results"] if any("=" in tag for tag in r["gold"])]
hit_when_told = [r for r in pair_cases if set(told[r["id"]]["gold"]) & set(told[r["id"]]["prediction"])]
gold_halves, pred_halves = [sorted(half(r["gold"])) for r in plain["results"]], [[tag.split("=")[-1] for tag in r["prediction"]] for r in plain["results"]]
checks["finsmPlainRunOnPairCases"] = {
    "pairCases": len(pair_cases),
    "returnedAnEmptyList": sum(not r["prediction"] for r in pair_cases),
    "namedARightMemberWithoutTheAxisPrefix": sum(bool(half(r["gold"]) & set(r["prediction"])) for r in pair_cases),
    "macroF1AtAvgIfOnlyTheMemberHalfIsCompared": sum(finsm_at(gold_halves, pred_halves, k)[2] for k in KS) / len(KS),
    "pairCasesWithAHitOnceTheFormWasTold": len(hit_when_told),
    "ofThoseWhereThePlainRunHadNamedARightMember": sum(bool(half(r["gold"]) & set(r["prediction"])) for r in hit_when_told),
    "ofThoseWhereThePlainRunWasEmpty": sum(not r["prediction"] for r in hit_when_told),
}

# FinSM: the plain run next to the same run with the bare reply line, and next to the format-told run.
bare = {r["id"]: r for r in receipt("finsm-full-bare-reply")["results"]}
pair_ids = {r["id"] for r in pair_cases}
single_cases = [r for r in plain["results"] if r["id"] not in pair_ids]
hit = lambda r: bool(set(r["gold"]) & set(r["prediction"]))
three = lambda rows, test: {"ordinaryReplyLine": sum(bool(test(r)) for r in rows), "bareReplyLine": sum(bool(test(bare[r["id"]])) for r in rows), "formatTold": sum(bool(test(told[r["id"]])) for r in rows)}
# Inside one run, how many repeated prompts got an empty list for one case and a list for another?
def mixed_empties(run):
    groups = collections.defaultdict(set)
    for r in run["results"]:
        groups[finsm_hash[r["id"]]].add(bool(r["prediction"]))
    return sum(len(seen) == 2 for seen in groups.values())

checks["finsmReplyLineCheck"] = {
    "emptyWithTheOrdinaryLineAndNotWithTheBareOne": sum(not r["prediction"] and bool(bare[r["id"]]["prediction"]) for r in plain["results"]),
    "emptyWithTheBareLineAndNotWithTheOrdinaryOne": sum(bool(r["prediction"]) and not bare[r["id"]]["prediction"] for r in plain["results"]),
    "repeatedPromptsGivenBothAnEmptyListAndAListInOneRun": {"ordinaryReplyLine": mixed_empties(plain), "bareReplyLine": mixed_empties(receipt("finsm-full-bare-reply"))},
    "emptyLists": three(plain["results"], lambda r: not r["prediction"]),
    "answersContainingAnAxisEqualsMemberString": three(plain["results"], lambda r: any("=" in tag for tag in r["prediction"])),
    "pairCasesWithAHit": {"of": len(pair_cases), **three(pair_cases, hit)},
    "bareConceptCasesWithAHit": {"of": len(single_cases), **three(single_cases, hit)},
    "sameListInBothPlainRuns": sum(r["prediction"] == bare[r["id"]]["prediction"] for r in plain["results"]),
}

if len(sys.argv) > 5:
    checks["rerunWithTheCommittedCode"] = {}
    for mode in ("full", "search"):
        again, first = receipt(f"recheck40-{mode}", sys.argv[5]), {r["id"]: r["prediction"] for r in receipt(f"finre-{mode}")["results"]}
        checks["rerunWithTheCommittedCode"][f"finre-{mode}"] = {"cases": len(again["results"]), "sameAnswerAsTheRecordedRun": sum(r["prediction"] == first[r["id"]] for r in again["results"]), "startedAt": again["startedAt"]}

if len(sys.argv) > 6:
    finmr_cases = {json.loads(line)["id"]: json.loads(line) for line in open(sys.argv[6], encoding="utf-8")}
    finmr_hash = prompt_hash(sys.argv[6])

    def number(value):
        text = re.sub(r"[,\s]", "", str("" if value is None else value))
        return float(text) if re.fullmatch(r"[-+]?(\d+\.?\d*|\.\d+)", text) else None

    def letter(gold, answer):
        """The judge prompt's three rules, in its order. A value that is not a plain number equals nothing."""
        if not isinstance(answer, dict) or set(answer) != {"extracted_value", "calculated_value"}:
            return "S"
        got = number(answer["extracted_value"])
        if got is None or got != number(gold["extracted_value"]):
            return "E"
        got = number(answer["calculated_value"])
        return "A" if got is not None and got == number(gold["calculated_value"]) else "C"

    for name in ("finmr-blind", "finmr-full"):
        run = receipt(name)
        letters = collections.Counter(letter(r["gold"], r["prediction"]) for r in run["results"])
        ours = run["summary"]
        checks["metricAgreement"][name] = {"against": "the judge prompt's rules, re-typed", "largestDifference": float(max(
            abs(letters["A"] - ours["correct"]), abs(letters["S"] - ours["structuralErrors"]), abs(letters["E"] - ours["extractionErrors"]), abs(letters["C"] - ours["calculationErrors"])))}
        checks["repeatsInsideOneRun"][name] = repeats(run, finmr_hash)

    # Where the whole-filing run lost its cases.
    def unreadable(row):
        """No fact of the asked item, anywhere in the prompt, carries the reference reported value.
        Same test as dataset-audit.py; a reference of zero with no fact for the item is answerable."""
        query, reported = finmr_cases[row["id"]]["query"], number(row["gold"]["extracted_value"])
        concept = re.search(r"Question1: What's the reported value of (\S+) in the Instance document", query).group(1)
        carried = [value.strip() for value in re.findall("<" + re.escape(concept) + r"(?:\s[^>]*)?>([^<]*)</", query)]
        carried = {float(value) for value in carried if re.fullmatch(r"-?\d+(\.\d+)?", value)}
        return reported not in carried and not (reported == 0 and not carried)

    def flipped(row):
        reported, calculated = number(row["gold"]["extracted_value"]), number(row["gold"]["calculated_value"])
        return reported != 0 and calculated == -reported

    full = receipt("finmr-full")["results"]
    split = lambda rows: {"cases": len(rows), **{name: sum(letter(r["gold"], r["prediction"]) == key for r in rows) for key, name in (("A", "allCorrect"), ("C", "calculatedValueWrong"), ("E", "reportedValueWrong"), ("S", "notAnAnswerObject"))}}
    wrong_calc = [r for r in full if letter(r["gold"], r["prediction"]) == "C"]
    checks["finmrWholeFilingRun"] = {
        "noFactOfTheAskedItemCarriesTheReferenceReportedValue": {**split([r for r in full if unreadable(r)]),
            "agentAnsweredZeroForTheReportedValue": sum(unreadable(r) and isinstance(r["prediction"], dict) and number(r["prediction"].get("extracted_value")) == 0 for r in full)},
        "theReferenceReportedValueCanBeRead": split([r for r in full if not unreadable(r)]),
        "signFlippedCasesWhereItCannotBeRead": sum(flipped(r) and unreadable(r) for r in full),
        # The judge prompt says -1,284 equals -1284. Most reference values carry commas; no answer does.
        "allCorrectIfTheTwoValuesHadToMatchAsText": sum(isinstance(r["prediction"], dict) and all(str(r["prediction"].get(key)) == str(r["gold"][key]) for key in r["gold"]) for r in full),
        "referenceValuesWrittenWithCommas": sum("," in str(value) for r in full for value in r["gold"].values()),
        "calculatedIsTheReportedValueWithItsSignFlipped": split([r for r in full if flipped(r)]),
        "otherCases": split([r for r in full if not flipped(r)]),
        "calculatedValueWrongAndTheAgentAnsweredZeroForIt": sum(number(r["prediction"]["calculated_value"]) == 0 for r in wrong_calc),
        "answersWithAValueThatIsNotAPlainNumber": sum(isinstance(r["prediction"], dict) and any(number(v) is None for v in r["prediction"].values()) for r in full),
    }

with open(out_path, "w", encoding="utf-8", newline="\n") as out:
    out.write(json.dumps(checks, indent=2) + "\n")
print(json.dumps(checks, indent=1))
