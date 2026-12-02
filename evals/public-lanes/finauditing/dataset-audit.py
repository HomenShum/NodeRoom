"""Checks on the FinAuditing test files themselves. No model, no network, nothing about the agent.

    python -I evals/public-lanes/finauditing/dataset-audit.py <finre.jsonl> <finsm.jsonl> <out.json>

Three questions a reader should ask before trusting any score on these sets:
1. FinRE: can the answer be read off the question without opening the filing?
2. FinSM: does the prompt say how an answer must be written to be marked right?
3. Both: do any cases share one identical prompt, and if so do they share one answer?
"""
import collections
import hashlib
import json
import re
import sys
from datetime import date


def load(path):
    return [json.loads(line) for line in open(path, encoding="utf-8")]


def question(row):
    return row["query"][row["query"].rfind("\nQuestion:"):].replace("\nAnswer:", "").strip()


def prompts(rows):
    groups = collections.defaultdict(list)
    for row in rows:
        groups[hashlib.sha256(row["query"].encode("utf-8")).hexdigest()].append(row["answer"])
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


finre, finsm = load(sys.argv[1]), load(sys.argv[2])

shapes = collections.Counter()
for row in finre:
    first, second = re.search(r"between (\S+) and (\S+?),? based on", question(row)).groups()
    shapes[(ending(first), ending(second), row["answer"])] += 1
by_shape = collections.defaultdict(set)
for (first, second, label), _ in shapes.items():
    by_shape[(first, second)].add(label)

gold_lists = [json.loads(row["answer"].replace("'", '"')) for row in finsm]
questions = collections.Counter(question(row) for row in finsm)

audit = {
    "schema": "noderoom.dataset-audit.v1",
    "generatedOn": date.today().isoformat(),
    "dataset": {"name": "FinAuditing", "paper": "https://arxiv.org/abs/2510.08886", "license": "CC-BY-4.0",
                "files": ["TheFinAI/FinRE data/test-00000-of-00001.parquet", "TheFinAI/FinSM data/test-00000-of-00001.parquet"]},
    "finre": {
        **prompts(finre),
        "nameEndingsToLabel": [{"firstConceptEndsIn": f, "secondConceptEndsIn": s, "label": label, "cases": n} for (f, s, label), n in sorted(shapes.items(), key=lambda kv: -kv[1])],
        "everyNameEndingPairHasOneLabel": all(len(labels) == 1 for labels in by_shape.values()),
    },
    "finsm": {
        **prompts(finsm),
        "distinctQuestions": [{"cases": n, "question": text[:240]} for text, n in questions.most_common()],
        "goldWrittenAsAxisEqualsMember": sum(any("=" in tag for tag in tags) for tags in gold_lists),
        "goldWrittenAsBareConcepts": sum(all("=" not in tag for tag in tags) for tags in gold_lists),
        "promptMentionsEqualsForm": sum("Axis=" in row["query"][:600] for row in finsm),
        "promptOutputExample": re.search(r"Output Example:\n(.*)\n", finsm[0]["query"]).group(1),
    },
}
with open(sys.argv[3], "w", encoding="utf-8", newline="\n") as out:
    out.write(json.dumps(audit, indent=2) + "\n")
print(json.dumps({k: {kk: vv for kk, vv in v.items() if not isinstance(vv, list)} for k, v in audit.items() if k in ("finre", "finsm")}, indent=1))
