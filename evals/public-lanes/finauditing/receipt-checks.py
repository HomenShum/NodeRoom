"""Checks on the committed run receipts. No model, no network. Needs scikit-learn.

    python -I evals/public-lanes/finauditing/receipt-checks.py <receipts dir> <finre.jsonl> <finsm.jsonl> <out.json> [<recheck dir>]

1. Does score.mjs give the benchmark's numbers? FinRE is recomputed with scikit-learn, as the
   benchmark's evaluator does; FinSM with the evaluator's formulas re-typed here.
2. How much do answers vary inside one run? Many cases share a word-for-word identical prompt, so
   one run already contains repeats.
3. FinSM: what did the plain run do on the cases whose reference answer is an axis=member pair?
4. FinSM: did the harness's own reply line hold the plain run down? The same 330 cases were run again
   with a reply line that adds only the wrapper (--bare-reply).
5. Optional: does a later re-run of the first cases with the committed code give the same answers?
"""
import collections
import hashlib
import json
import os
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
checks["finsmReplyLineCheck"] = {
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

with open(out_path, "w", encoding="utf-8", newline="\n") as out:
    out.write(json.dumps(checks, indent=2) + "\n")
print(json.dumps(checks, indent=1))
