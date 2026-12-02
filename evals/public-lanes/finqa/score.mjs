// Numeric-match scorer for FinQA answers. Plain Node, no dependencies, no network, no model.
//
// This is NOT FinQA's official metric. The official one executes the model's reasoning program and
// compares the result; this compares the final number the agent states with the dataset's executed
// gold answer (`qa.exe_ans`). Say "numeric match", never "execution accuracy", when quoting it.
//
//   node evals/public-lanes/finqa/score.mjs --selftest <path to FinQA test.json> [limit]

/** Pull the answer out of "... ANSWER: 14.46%" (or the last number in the text). */
export function parseAnswer(text) {
  if (typeof text !== "string") return null;
  const tail = text.includes("ANSWER:") ? text.slice(text.lastIndexOf("ANSWER:") + 7) : text;
  const yesNo = tail.trim().toLowerCase().match(/^(yes|no)\b/);
  if (yesNo) return { kind: "boolean", value: yesNo[1] };
  // Accounting negatives come as "(8.42)" or "(8.42%)": the closing parenthesis may follow the % sign.
  const matches = [...tail.matchAll(/\(?-?\$?\s*\d[\d,]*(?:\.\d+)?\s*%?\)?/g)].map((m) => m[0]);
  if (!matches.length) return null;
  const raw = matches[matches.length - 1].trim();
  const negative = raw.startsWith("-") || (raw.startsWith("(") && raw.includes(")"));
  const digits = raw.replace(/[^\d.]/g, "");
  if (!digits || digits === ".") return null;
  const value = Number(digits) * (negative ? -1 : 1);
  return Number.isFinite(value) ? { kind: "number", value, percent: raw.includes("%") } : null;
}

function close(a, b, tolerance) {
  if (b === 0) return Math.abs(a) <= 1e-6;
  return Math.abs(a - b) <= tolerance * Math.abs(b);
}

/**
 * `gold` is the case's `qa.exe_ans` (a number, or "yes"/"no"). `goldText` is its `qa.answer`
 * string, used only to learn whether the dataset states the answer as a percentage.
 * FinQA stores percentages as ratios (0.1446 for "14.46%"), so a percentage answer is also
 * accepted divided by 100. Nothing else is rescaled: 94 does not match 0.94 or 94,000.
 */
export function scoreAnswer(predictionText, gold, goldText = "", tolerance = 0.01) {
  const parsed = parseAnswer(predictionText);
  if (!parsed) return { correct: false, reason: "no answer found" };
  if (typeof gold === "string") {
    const want = gold.trim().toLowerCase();
    if (want !== "yes" && want !== "no") return { correct: false, reason: "gold is not numeric or yes/no" };
    return parsed.kind === "boolean" && parsed.value === want ? { correct: true, reason: "boolean match" } : { correct: false, reason: "boolean mismatch" };
  }
  if (parsed.kind !== "number") return { correct: false, reason: "expected a number" };
  if (close(parsed.value, gold, tolerance)) return { correct: true, reason: "numeric match" };
  const percentForm = parsed.percent || /%/.test(goldText);
  if (percentForm && close(parsed.value / 100, gold, tolerance)) return { correct: true, reason: "numeric match as percentage" };
  return { correct: false, reason: "numeric mismatch" };
}

// The scorer has to fail wrong answers, not only pass right ones.
function selftest(path, limit) {
  const fs = process.getBuiltinModule("node:fs");
  const cases = JSON.parse(fs.readFileSync(path, "utf8")).slice(0, limit);
  const tally = { cases: cases.length, referencePass: 0, emptyFail: 0, offByFivePercentFail: 0, signFlipFail: 0, signFlipSkippedZero: 0, wrongScaleFail: 0, percentFormPass: 0, percentCases: 0, booleanFlipFail: 0, booleanCases: 0 };
  const problems = [];
  for (const item of cases) {
    const gold = item.qa.exe_ans;
    const goldText = item.qa.answer ?? "";
    if (scoreAnswer(`ANSWER: ${gold}`, gold, goldText).correct) tally.referencePass += 1; else problems.push(`${item.id}: reference answer rejected`);
    if (!scoreAnswer("", gold, goldText).correct && !scoreAnswer("ANSWER:", gold, goldText).correct) tally.emptyFail += 1; else problems.push(`${item.id}: empty answer accepted`);
    if (typeof gold === "string") {
      tally.booleanCases += 1;
      const flipped = gold.trim().toLowerCase() === "yes" ? "no" : "yes";
      if (!scoreAnswer(`ANSWER: ${flipped}`, gold, goldText).correct) tally.booleanFlipFail += 1; else problems.push(`${item.id}: flipped yes/no accepted`);
      continue;
    }
    if (!scoreAnswer(`ANSWER: ${gold * 1.05 + (gold === 0 ? 1 : 0)}`, gold, goldText).correct) tally.offByFivePercentFail += 1; else problems.push(`${item.id}: 5% off accepted`);
    if (gold === 0) tally.signFlipSkippedZero += 1;
    else if (!scoreAnswer(`ANSWER: ${-gold}`, gold, goldText).correct) tally.signFlipFail += 1; else problems.push(`${item.id}: sign flip accepted`);
    if (!scoreAnswer(`ANSWER: ${gold * 1000 + (gold === 0 ? 1 : 0)}`, gold, goldText).correct) tally.wrongScaleFail += 1; else problems.push(`${item.id}: thousand-fold scale error accepted`);
    if (/%/.test(goldText)) {
      tally.percentCases += 1;
      if (scoreAnswer(`ANSWER: ${gold * 100}%`, gold, goldText).correct) tally.percentFormPass += 1; else problems.push(`${item.id}: percentage form rejected`);
    }
  }
  console.log(JSON.stringify(tally, null, 2));
  if (problems.length) { console.error(problems.slice(0, 20).join("\n")); process.exitCode = 1; } else console.log("selftest: scorer accepts every reference answer and rejects every wrong one tried");
}

if (process.argv.includes("--selftest")) {
  const at = process.argv.indexOf("--selftest");
  selftest(process.argv[at + 1], Number(process.argv[at + 2] ?? 50));
}
