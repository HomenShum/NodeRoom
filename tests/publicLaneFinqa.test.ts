import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs module without type declarations
import { parseAnswer, scoreAnswer } from "../evals/public-lanes/finqa/score.mjs";
import { calculate } from "../evals/public-lanes/finqa/run";

// Persona: someone reading the FinQA number on the README and asking "would this scorer have
// passed a wrong answer?". These cases are the wrong-but-plausible answers an analyst agent gives.
describe("FinQA numeric-match scorer", () => {
  it("accepts the right number however an analyst would write it", () => {
    expect(scoreAnswer("ANSWER: 94", 94).correct).toBe(true);
    expect(scoreAnswer("ANSWER: $94 million", 94).correct).toBe(true);
    expect(scoreAnswer("The change was small. ANSWER: 1,234.5", 1234.5).correct).toBe(true);
    expect(scoreAnswer("ANSWER: (8.42%)", -0.0842, "-8.4%").correct).toBe(true); // accounting negative
    expect(scoreAnswer("ANSWER: 14.464%", 0.14464, "14%").correct).toBe(true); // dataset stores ratios
    expect(scoreAnswer("ANSWER: 0.14464", 0.14464, "14%").correct).toBe(true);
    expect(scoreAnswer("ANSWER: yes", "yes").correct).toBe(true);
  });

  it("rejects the wrong answers that look right", () => {
    expect(scoreAnswer("ANSWER: 98.7", 94).correct).toBe(false); // 5% off
    expect(scoreAnswer("ANSWER: -94", 94).correct).toBe(false); // sign
    expect(scoreAnswer("ANSWER: 94000", 94).correct).toBe(false); // thousands versus millions
    expect(scoreAnswer("ANSWER: 0.94", 94).correct).toBe(false); // no silent rescale without a percentage
    expect(scoreAnswer("ANSWER: 8.61%", 0.06757, "7%").correct).toBe(false); // right form, wrong figure
    expect(scoreAnswer("ANSWER: no", "yes").correct).toBe(false);
    expect(scoreAnswer("ANSWER: 1", "yes").correct).toBe(false);
  });

  it("gives no credit for an empty, refused or unparseable answer", () => {
    for (const text of ["", "ANSWER:", "ANSWER: cannot be determined from the excerpt", undefined, null]) {
      expect(scoreAnswer(text as string, 94).correct).toBe(false);
    }
    expect(parseAnswer("ANSWER: n/a")).toBeNull();
  });

  it("is stricter at a tighter tolerance and never looser", () => {
    expect(scoreAnswer("ANSWER: 94.5", 94, "", 0.01).correct).toBe(true);
    expect(scoreAnswer("ANSWER: 94.5", 94, "", 0.001).correct).toBe(false);
  });
});

describe("the agent's calculate tool", () => {
  it("does the arithmetic FinQA questions need", () => {
    expect(calculate("5829 - 5735")).toBe(94);
    expect(calculate("(5829 - 5735) / 5735")).toBeCloseTo(0.016391, 6);
    expect(calculate("-(1,200 + 300) * 2")).toBe(-3000);
    expect(calculate("2 ^ 3 ^ 2")).toBe(512);
    expect(calculate("50% * 200")).toBe(100);
  });

  it("refuses anything that is not arithmetic, including code", () => {
    for (const expression of ["process.exit(1)", "1; 2", "require('fs')", "2 +", "(1 + 2", "1 / 0", "abc", "", "0x10"]) {
      expect(() => calculate(expression), expression).toThrow();
    }
  });
});

describe("the committed FinQA receipt", () => {
  const receipt = JSON.parse(readFileSync("docs/eval/public-lanes/finqa-first50.json", "utf8"));

  it("adds up: the summary is a recount of its own rows, and every scored answer re-scores the same", () => {
    expect(receipt.summary.cases).toBe(receipt.results.length);
    expect(receipt.summary.correct).toBe(receipt.results.filter((row: { correct: boolean }) => row.correct).length);
    expect(receipt.summary.accuracy).toBeCloseTo(receipt.summary.correct / receipt.summary.cases, 10);
    for (const row of receipt.results as Array<{ answer: string; gold: number | string; numericMatch: boolean; correct: boolean; readExcerpt: boolean }>) {
      // gold percentage text is not stored in the row, so allow the percentage form as the run did
      const again = scoreAnswer(row.answer, row.gold, "%").correct;
      expect(again, `re-score of "${row.answer}"`).toBe(row.numericMatch);
      expect(row.correct).toBe(row.numericMatch && row.readExcerpt);
    }
  });

  it("says what it is: an unofficial scorer, a subscription route with no API charge, and its limits", () => {
    expect(receipt.scorer.official).toBe(false);
    expect(receipt.model.apiCostUsd).toBe(0);
    expect(receipt.dataset.license).toBe("MIT");
    expect(receipt.dataset.selection).toMatch(/file order/);
    expect(receipt.caveats.join(" ")).toMatch(/sanity check/);
  });
});
