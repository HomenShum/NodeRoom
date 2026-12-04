"""Checks on the FinAuditing test files themselves. No model, no network, nothing about the agent.

    python -I evals/public-lanes/finauditing/dataset-audit.py <finre.jsonl> <finsm.jsonl> <out.json> [<finmr.jsonl>]

Questions a reader should ask before trusting any score on these sets:
1. FinRE: can the answer be read off the question without opening the filing?
2. FinSM: does anything the agent is shown say how an answer must be written to be marked right?
3. All: do any cases share one identical prompt, and if so do they share one answer?
4. FinMR: is the value the reference answer says was reported anywhere in what the agent is shown,
   and how far does code with no model get by finding the fact and flipping its sign?
It also scores one answer-fitted list per FinSM question, to show what no filing at all can reach.
"""
import collections
import hashlib
import json
import re
import sys
from datetime import date

KS = [1, 5, 10, 20]


def load(path):
    return [json.loads(line) for line in open(path, encoding="utf-8")]


def question(row):
    return row["query"][row["query"].rfind("\nQuestion:"):].replace("\nAnswer:", "").strip()


def prompts(rows):
    groups = collections.defaultdict(list)
    for row in rows:
        groups[hashlib.sha256(row["query"].encode("utf-8")).hexdigest()].append(row["answer"] if isinstance(row["answer"], str) else json.dumps(row["answer"], sort_keys=True))
    shared = [answers for answers in groups.values() if len(answers) > 1]
    split = [answers for answers in shared if len(set(answers)) > 1]
    return {
        "cases": len(rows),
        "distinctPrompts": len(groups),
        "casesSharingAPrompt": sum(len(a) for a in shared),
        "sharedPromptsWithDifferentGold": len(split),
        "casesInThoseGroups": sum(len(a) for a in split),
        # If identical prompts must get identical answers, this is the most cases any method can answer exactly.
        "exactAnswerCeiling": sum(max(collections.Counter(a).values()) for a in groups.values()),
    }


def ending(name):
    return next((s for s in ("Axis", "Abstract") if name.endswith(s)), "other")


def finsm_scores(gold_lists, pred_lists):
    """The benchmark's three FinSM metrics, averaged over k = 1, 5, 10, 20 (StartKit/evaluateFinSM.ipynb)."""
    hit = recall = f1 = 0.0
    for k in KS:
        for gold, pred in zip(gold_lists, pred_lists):
            g, p = set(gold), set(pred[:k])
            tp = len(g & p)
            precision, rec = (tp / len(p) if p else 0.0), tp / len(g)
            hit += tp > 0
            recall += rec
            f1 += 2 * precision * rec / (precision + rec) if precision + rec else 0.0
    n = len(gold_lists) * len(KS)
    return {"hitRateAtAvg": hit / n, "recallAtAvg": recall / n, "macroF1AtAvg": f1 / n}


finre, finsm = load(sys.argv[1]), load(sys.argv[2])

shapes, pairs = collections.Counter(), set()
for row in finre:
    first, second = re.search(r"between (\S+) and (\S+?),? based on", question(row)).groups()
    shapes[(ending(first), ending(second), row["answer"])] += 1
    pairs.add((first, second))
by_shape = collections.defaultdict(set)
for (first, second, label), _ in shapes.items():
    by_shape[(first, second)].add(label)

gold_lists = [json.loads(row["answer"].replace("'", '"')) for row in finsm]
questions = collections.Counter(question(row) for row in finsm)

# One fixed list per distinct question: the 20 concepts that appear most often in that question's
# reference answers. It is fitted on the answers, so it is an upper bound for "no filing", not a fair method.
frequent = collections.defaultdict(collections.Counter)
for row, gold in zip(finsm, gold_lists):
    frequent[question(row)].update(gold)
fixed = {q: [tag for tag, _ in sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))[:20]] for q, c in frequent.items()}

audit = {
    "schema": "noderoom.dataset-audit.v1",
    "generatedOn": date.today().isoformat(),
    "dataset": {"name": "FinAuditing", "paper": "https://arxiv.org/abs/2510.08886", "license": "CC-BY-4.0",
                "files": ["TheFinAI/FinRE data/test-00000-of-00001.parquet", "TheFinAI/FinSM data/test-00000-of-00001.parquet"]},
    "finre": {
        **prompts(finre),
        "distinctConceptPairs": len(pairs),
        "nameEndingsToLabel": [{"firstConceptEndsIn": f, "secondConceptEndsIn": s, "label": label, "cases": n} for (f, s, label), n in sorted(shapes.items(), key=lambda kv: -kv[1])],
        "everyNameEndingPairHasOneLabel": all(len(labels) == 1 for labels in by_shape.values()),
    },
    "finsm": {
        **prompts(finsm),
        "distinctQuestions": [{"cases": n, "question": text[:240]} for text, n in questions.most_common()],
        "goldWrittenAsAxisEqualsMember": sum(any("=" in tag for tag in tags) for tags in gold_lists),
        "goldWrittenAsBareConcepts": sum(all("=" not in tag for tag in tags) for tags in gold_lists),
        # Searched in everything the agent is shown: task text, every filing section, the question.
        "promptsContainingAnAxisEqualsMemberString": sum(bool(re.search(r"Axis=[\w-]+:\w", row["query"])) for row in finsm),
        "promptsContainingOneOfTheirOwnGoldPairs": sum(any("=" in tag and tag in row["query"] for tag in tags) for row, tags in zip(finsm, gold_lists)),
        "pairQuestionsThatSayAxisMemberPairs": sum("axis-member pairs" in question(row) for row, tags in zip(finsm, gold_lists) if any("=" in tag for tag in tags)),
        "promptOutputExample": re.search(r"Output Example:\n(.*)\n", finsm[0]["query"]).group(1),
        "fixedListPerQuestionFittedOnTheAnswers": {"note": "upper bound for answering with no filing; fitted on the reference answers, so not a fair method",
                                                    **finsm_scores(gold_lists, [fixed[question(row)] for row in finsm])},
    },
}


def finmr_audit(rows):
    """FinMR: every reference answer is two numbers, a reported value and a calculated one."""
    number = lambda text: float(str(text).replace(",", ""))
    asked = re.compile(r"Question1: What's the reported value of (\S+) in the Instance document for the period (.+?)\?\nQuestion2:")
    context = re.compile(r'<(?:xbrli:)?context id="([^"]+)">(.*?)</(?:xbrli:)?context>', re.S)
    entity = re.compile(r"<(?:xbrli:)?entity>.*?</(?:xbrli:)?entity>", re.S)
    day = re.compile(r"\d{4}-\d{2}-\d{2}")
    counts = collections.Counter()
    letters = collections.Counter()
    for row in rows:
        query, gold = row["query"], row["answer"]
        reported, calculated = number(gold["extracted_value"]), number(gold["calculated_value"])
        concept, period = asked.search(query).groups()
        start = query.find("\n##Instance document\n")
        instance = query[start:query.find("\n##", start + 5)]
        counts["calculatedIsTheReportedValueWithItsSignFlipped"] += reported != 0 and calculated == -reported
        counts["referenceReportedValueIsZero"] += reported == 0
        # Cut means the section stops before the document's closing tag. (A length test alone would
        # also count a few complete documents that happen to be about that long.)
        cut = not re.search(r"</(?:xbrli:)?xbrl>\s*$", instance)
        counts["instanceSectionsCutBeforeTheirEnd"] += cut
        counts["conceptNotNamedInTheInstanceSection"] += concept.split(":")[-1] not in instance
        # Can the reported value be read? Yes if some fact of the asked item, anywhere in the prompt and
        # for any period, carries it. (Looking for its digits anywhere in 100,000 characters is too
        # loose: it also finds them inside longer numbers, dates and addresses.) A reference of zero
        # with no fact for the item at all is answerable too: the task says to answer 0 if not found.
        carried = [value.strip() for value in re.findall("<" + re.escape(concept) + r"(?:\s[^>]*)?>([^<]*)</", query)]
        carried = {float(value) for value in carried if re.fullmatch(r"-?\d+(\.\d+)?", value)}
        unreadable = reported not in carried and not (reported == 0 and not carried)
        counts["referenceReportedValueIsZeroAndTheItemHasNoFact"] += reported == 0 and not carried
        counts["noFactOfTheAskedItemCarriesTheReferenceReportedValue"] += unreadable
        counts["ofThoseInstanceSectionCutBeforeItsEnd"] += unreadable and cut
        # A reader with no model: the first fact for the concept whose context has exactly the asked
        # dates (one with no dimension, if there is one), and that value with its sign flipped.
        contexts = {cid: (day.findall(entity.sub("", body)), "explicitMember" in body) for cid, body in context.findall(instance)}
        facts = re.findall("<" + re.escape(concept) + r'\s[^>]*contextRef="([^"]+)"[^>]*>([^<]*)</', instance)
        match = [(cid, value.strip()) for cid, value in facts if contexts.get(cid, ([], False))[0] == day.findall(period)]
        pick = ([value for cid, value in match if not contexts[cid][1]] or [value for _, value in match] or [None])[0]
        read = float(pick) if pick is not None and re.fullmatch(r"-?\d+(\.\d+)?", pick) else 0.0
        letters["E" if read != reported else "A" if -read == calculated else "C"] += 1
    return {
        **prompts(rows),
        "everyReferenceAnswerIsTwoPlainNumbers": all(re.fullmatch(r"-?[\d,]+(\.\d+)?", str(row["answer"][key])) for row in rows for key in ("extracted_value", "calculated_value")) and all(len(row["answer"]) == 2 for row in rows),
        **{key: int(value) for key, value in sorted(counts.items())},
        "codeOnlyReaderThatFlipsTheSign": {"note": "no model: finds the fact for the concept and period in the Instance section and answers that value and its negation",
                                           "allCorrect": letters["A"], "reportedValueRight": letters["A"] + letters["C"], "reportedValueWrongOrNotFound": letters["E"]},
    }


if len(sys.argv) > 4:
    audit["dataset"]["files"].append("TheFinAI/FinMR data/test-00000-of-00001.parquet")
    audit["finmr"] = finmr_audit(load(sys.argv[4]))

with open(sys.argv[3], "w", encoding="utf-8", newline="\n") as out:
    out.write(json.dumps(audit, indent=2) + "\n")
print(json.dumps({k: {kk: vv for kk, vv in v.items() if not isinstance(vv, list)} for k, v in audit.items() if k in ("finre", "finsm", "finmr")}, indent=1))
