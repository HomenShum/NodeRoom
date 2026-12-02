// FinRE scoring: a port of the benchmark's own evaluator, StartKit/evaluateFinRE.ipynb in
// https://github.com/The-FinAI/FinAuditing at commit cee2b4e5. Plain Node, no dependencies.
//
// The metric definitions are upstream's: accuracy over all rows (an unreadable prediction counts as
// wrong) and macro precision, recall and F1 over the three labels. The port was checked against
// scikit-learn on a full set of this lane's predictions; the lane README records that check.

export const LABELS = ["Reversal", "Inappropriateness", "CombinationErr"];
export const INVALID = "invalid";

// Order matters and is upstream's: the first key found anywhere in the text wins.
const CANONICAL = [
  ["reversal", "Reversal"],
  ["inappropriateness", "Inappropriateness"],
  ["combinationerr", "CombinationErr"],
  ["combination_err", "CombinationErr"],
  ["combination error", "CombinationErr"],
  ["combination", "CombinationErr"],
];

/** Turn whatever the model wrote into one of LABELS, or INVALID. */
export function normalizeLabel(raw) {
  if (raw === null || raw === undefined) return INVALID;
  let text = String(raw).trim();
  if (!text) return INVALID;
  const fenced = /^```[a-zA-Z0-9]*\n([\s\S]*?)\n```$/m.exec(text);
  if (fenced) text = fenced[1].trim();
  if ((text.startsWith("{") && text.endsWith("}")) || (text.startsWith("[") && text.endsWith("]"))) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) { if (parsed.length) text = String(parsed[0]).trim(); }
      else if (parsed && typeof parsed === "object") {
        const key = ["label", "prediction", "answer", "output"].find((name) => typeof parsed[name] === "string");
        if (key) text = parsed[key].trim();
      }
    } catch { /* not JSON: score the text as written */ }
  }
  const low = text.toLowerCase();
  for (const [key, label] of CANONICAL) if (low.includes(key)) return label;
  // Upstream's last resort: the same keys after dropping everything but letters ("re versal").
  const squeezed = low.replace(/[^a-z_]+/g, "");
  return CANONICAL.find(([key]) => key.replace(/ /g, "") === squeezed)?.[1] ?? INVALID;
}

/** Upstream's headline numbers for a list of { gold, prediction } rows. */
export function scoreFinRE(rows) {
  const pairs = rows.map((row) => [normalizeLabel(row.gold), normalizeLabel(row.prediction)]);
  const perLabel = LABELS.map((label) => {
    const tp = pairs.filter(([gold, pred]) => gold === label && pred === label).length;
    const predicted = pairs.filter(([, pred]) => pred === label).length;
    const actual = pairs.filter(([gold]) => gold === label).length;
    const precision = predicted ? tp / predicted : 0; // zero_division=0, as upstream
    const recall = actual ? tp / actual : 0;
    return { label, support: actual, predicted, precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0 };
  });
  const mean = (pick) => perLabel.reduce((sum, row) => sum + pick(row), 0) / LABELS.length;
  const correct = pairs.filter(([gold, pred]) => gold === pred).length;
  return {
    n: pairs.length, correct, accuracy: pairs.length ? correct / pairs.length : 0,
    macroPrecision: mean((row) => row.precision), macroRecall: mean((row) => row.recall), macroF1: mean((row) => row.f1),
    invalidPredictions: pairs.filter(([, pred]) => pred === INVALID).length, perLabel,
  };
}

// FinSM scoring: a port of StartKit/evaluateFinSM.ipynb at the same commit. An answer is an ordered
// list of concept names; the metrics look at its first k entries for k = 1, 5, 10, 20.

/** Read a list of concept names out of whatever was written. Returns [] when there is no list to read. */
export function parseTagList(raw) {
  const clean = (list) => list.map((item) => String(item).trim()).filter(Boolean);
  if (raw === null || raw === undefined) return [];
  if (Array.isArray(raw)) return clean(raw);
  if (typeof raw === "object") return [];
  const text = String(raw).trim().replace(/^```[a-zA-Z0-9]*\n/, "").replace(/\n```$/, "").trim();
  const attempts = [text, /\[[\s\S]*?\]/.exec(text)?.[0]].filter(Boolean).flatMap((candidate) => [candidate, candidate.replace(/'/g, '"')]);
  for (const candidate of attempts) {
    try { const parsed = JSON.parse(candidate); if (Array.isArray(parsed)) return clean(parsed); } catch { /* try the next reading */ }
  }
  return [];
}

export const FINSM_KS = [1, 5, 10, 20];

/** Upstream's numbers for a list of { gold: string[], prediction: string[] } rows. Cases with no gold answer are skipped, as upstream does. */
export function scoreFinSM(rows) {
  const scored = rows.map((row) => ({ gold: new Set(row.gold), prediction: row.prediction })).filter((row) => row.gold.size > 0);
  const mean = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);
  const at = (k) => {
    const perCase = scored.map(({ gold, prediction }) => {
      const top = new Set(prediction.slice(0, k));
      const tp = [...top].filter((tag) => gold.has(tag)).length;
      const precision = top.size ? tp / top.size : 0;
      const recall = tp / gold.size;
      return { hit: tp > 0 ? 1 : 0, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0 };
    });
    return { k, hitRate: mean(perCase.map((c) => c.hit)), recall: mean(perCase.map((c) => c.recall)), macroF1: mean(perCase.map((c) => c.f1)) };
  };
  const atK = FINSM_KS.map(at);
  const exact = (row) => row.prediction.length === new Set(row.prediction).size && row.prediction.length === row.gold.size && row.prediction.every((tag) => row.gold.has(tag));
  return {
    n: rows.length, scored: scored.length, correct: scored.filter(exact).length, emptyPredictions: scored.filter((row) => row.prediction.length === 0).length, atK,
    hitRateAtAvg: mean(atK.map((row) => row.hitRate)), recallAtAvg: mean(atK.map((row) => row.recall)), macroF1AtAvg: mean(atK.map((row) => row.macroF1)),
  };
}
