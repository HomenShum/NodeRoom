"""Turn a FinAuditing parquet file into the JSONL that run.ts reads. The dataset is not committed.

    python -I evals/public-lanes/finauditing/export.py <test-00000-of-00001.parquet> <out.jsonl>

Only `id`, `query` and `answer` are written. `dqc_id`, `choices` and `gold` are left out on purpose:
in FinRE each `dqc_id` maps to exactly one answer label, so passing it on would hand over the answer.
"""
import json
import sys

import pyarrow.parquet as pq

table = pq.read_table(sys.argv[1], columns=["id", "query", "answer"]).to_pylist()
with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as out:
    for row in table:
        query, answer = json.loads(row["query"]), json.loads(row["answer"])  # both are stored JSON-encoded
        assert "DQC_US" not in query, f"row {row['id']}: the prompt names its rule id"
        out.write(json.dumps({"id": row["id"], "query": query, "answer": answer}, ensure_ascii=False) + "\n")
print(f"wrote {len(table)} cases to {sys.argv[2]}")
