import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script with no type declarations
import { boardOutputs, boardRows, finauditingPanels, galleryMisses, readFinauditing, readOutputPolicies, readPublicLanes, renderCaseGallery, renderFinauditingControls, renderProofBoard, renderPublicLanes, wilson } from "../scripts/proof-board.mjs";

// Persona: a hiring manager or a benchmark author reads the README board and decides whether to
// believe it. The board must show exactly what the release receipt says, and must never draw a
// "how full" bar for a score whose scale the receipt does not state.
const release = JSON.parse(readFileSync("docs/release/noderoom-proof-release.json", "utf8"));

describe("README proof board", () => {
  it("shows each lane's value as the release records it", () => {
    const rows = boardRows(release) as Array<{ id: string; value: string; detail: string; fraction: number | null; official: boolean; costUsd: number }>;
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));

    for (const lane of release.results.spreadsheets) {
      expect(byId[lane.id].detail).toBe(`${lane.passCount.toLocaleString("en-US")} of ${lane.cases.toLocaleString("en-US")} passed`);
      expect(byId[lane.id].fraction).toBe(lane.passRate);
      expect(Math.abs(lane.passRate - lane.passCount / lane.cases)).toBeLessThan(1e-6); // the receipt's rate matches its own counts
      expect(byId[lane.id].official).toBe(lane.status === "official_scored");
    }
    for (const lane of release.results.external) {
      expect(Number(byId[lane.id].value)).toBeCloseTo(lane.primaryMetric.value, 2);
      expect(byId[lane.id].costUsd).toBe(lane.providerCostUsd);
    }
  });

  // Persona: a reader comparing agents sees "Finch 0.087, official scorer" and takes it as what the
  // NodeRoom agent scored. The repository's own output manifests say those outputs were a baseline:
  // an unchanged or placeholder file, no agent. The board has to say so on the row.
  it("marks a lane as baseline when its own output manifest says no agent produced the outputs", () => {
    const policies = readOutputPolicies(release) as Record<string, string>;
    // Pinned to the committed manifests, so a manifest that goes missing fails here instead of silently unmarking a row.
    expect(Object.keys(policies).sort()).toEqual(["finauditing", "finch", "workstreambench"]);
    for (const id of Object.keys(policies)) expect(policies[id], id).toMatch(/baseline/i);

    const rows = boardRows(release) as Array<{ id: string; basis: string; baseline?: boolean; official: boolean }>;
    const marked = rows.filter((row) => row.baseline).map((row) => row.id).sort();
    expect(marked).toEqual(["finauditing", "finch", "workstreambench"]);
    for (const row of rows.filter((r) => r.baseline)) expect(row).toMatchObject({ basis: "baseline output, no agent run", official: false });
    for (const lane of release.results.spreadsheets) expect(rows.find((row) => row.id === lane.id)!.baseline, lane.id).toBeUndefined();

    const svg = renderProofBoard(release, "light");
    expect(svg.match(/baseline output, no agent run<\/text>/g)).toHaveLength(3);
    expect(svg).toContain("3 of 6 lanes scored a baseline output, not an agent run");
    expect(svg).not.toContain("proves the agent produced an answer");

    // A lane whose manifest describes a real model run is not marked, and the board drops the baseline wording.
    const real = boardRows(release, { finch: "Model outputs from the room agent, one workbook per task." }) as Array<{ id: string; baseline?: boolean; basis: string }>;
    expect(real.find((row) => row.id === "finch")).toMatchObject({ baseline: false, basis: "official scorer" });
  });

  it("draws a bar only where the scale is definitional, and labels a proxy judge as not official", () => {
    const rows = boardRows(release) as Array<{ id: string; fraction: number | null; basis: string }>;
    const withBar = rows.filter((row) => row.fraction !== null).map((row) => row.id);
    expect(withBar).toEqual(["spreadsheetbench-v1", "spreadsheetbench-verified-400", "spreadsheetbench-v2", "finauditing"]);
    expect(rows.find((row) => row.id === "spreadsheetbench-verified-400")?.basis).toBe("proxy judge, not official");

    const svg = renderProofBoard(release, "light") as string;
    expect(svg).toContain("proxy judge, not official");
    expect(svg).toContain("Coverage is not quality.");
    // No summed cost and no lane count: the rows mix candidate and judge cost, and one lane is a subset of another.
    expect(svg).not.toMatch(/in total|\d+ public benchmark lanes/);
    expect(svg).toContain("scale not stated");
    expect(svg).not.toContain("scale in receipt"); // the receipts carry no scale field
    expect(svg).not.toMatch(/<animate|@keyframes|transition/); // a trust surface carries no motion
  });

  it("matches the committed images, so a changed receipt cannot leave a stale picture", () => {
    for (const theme of ["light", "dark"]) {
      expect(readFileSync(`docs/release/media/proof-board-${theme}.svg`, "utf8")).toBe(renderProofBoard(release, theme));
      expect(readFileSync(`docs/release/media/public-lanes-${theme}.svg`, "utf8")).toBe(renderPublicLanes(readPublicLanes(), theme));
    }
    // Every generated image, the case galleries included, through the same list the writer uses.
    const outputs = boardOutputs(release);
    expect(outputs.map(([path]: string[]) => path)).toContain("docs/release/media/case-gallery-finqa-first50-light.svg");
    for (const [path, fresh] of outputs) expect(readFileSync(path, "utf8"), path).toBe(fresh);
  });

  // Persona: a reader deciding whether to trust "43 of 50". They count the cells and read the misses.
  // A gallery that hid a miss, or showed the reference in a different unit from the answer, would mislead them.
  it("shows every case in the gallery and lists every miss, in the unit the agent answered in", () => {
    const [lane] = readPublicLanes();
    const misses = galleryMisses(lane);
    const svg = renderCaseGallery(lane, "light");

    expect(misses.map((m: { id: string }) => m.id)).toEqual(lane.results.filter((c: { correct: boolean }) => !c.correct).map((c: { id: string }) => c.id));
    expect(misses).toHaveLength(lane.summary.cases - lane.summary.correct);
    // One cell per case: filled for correct, outlined for missed. The header marker and the two legend swatches are extra.
    expect(svg.match(/rx="3" fill="#D97757"/g)).toHaveLength(lane.summary.correct);
    expect(svg.match(/rx="3" fill="none"/g)).toHaveLength(misses.length);
    expect(svg).toContain("not the official metric");
    // Stored as the ratio 0.06757; the agent said 8.61%. Shown side by side as percentages.
    expect(misses[0]).toMatchObject({ id: "SYY/2006/page_71.pdf-1", reference: "6.76%", said: "8.61%" });
    // A refusal is shown as the agent's words, not turned into a number.
    expect(misses.find((m: { id: string }) => m.id === "PNC/2012/page_68.pdf-2")).toMatchObject({ reference: "-8.42%" });
    expect(misses.find((m: { id: string }) => m.id === "PNC/2012/page_68.pdf-2")!.said).toMatch(/^Cannot be determined/);

    // With no misses the gallery says so and draws no outlined cell.
    const clean = { ...lane, summary: { ...lane.summary, correct: lane.summary.cases }, results: lane.results.map((c: object) => ({ ...c, correct: true })) };
    expect(galleryMisses(clean)).toEqual([]);
    expect(renderCaseGallery(clean, "dark")).toContain("No case was missed in this run.");
    expect(renderCaseGallery(clean, "dark")).not.toContain('rx="3" fill="none"');
  });

  it("keeps exploration lanes visibly apart from the certified release", () => {
    const lanes = readPublicLanes() as Array<{ title: string; summary: { correct: number; cases: number }; scorer: { official: boolean } }>;
    expect(lanes.length).toBeGreaterThan(0);
    const svg = renderPublicLanes(lanes, "light") as string;
    expect(svg).toContain("EXPLORATION LANES · UNOFFICIAL");
    expect(svg).toContain("Not part of the certified proof release.");
    for (const lane of lanes) {
      // Counts are written with thousands separators (1,147), as the board prints them.
      expect(svg).toContain(`${lane.summary.correct.toLocaleString("en-US")} of ${lane.summary.cases.toLocaleString("en-US")} correct, one run`);
      if (!lane.scorer.official) expect(svg).toContain("our scorer, not the official metric");
    }
    // The certified board must not pick up an exploration lane by accident.
    expect(renderProofBoard(release, "light")).not.toContain(lanes[0].title);
    expect(svg).not.toMatch(/<animate|@keyframes|transition/);
  });

  it("keeps the README's hand-written exploration sentence equal to the receipt", () => {
    const readme = readFileSync("README.md", "utf8");
    for (const lane of readPublicLanes() as Array<{ path: string; summary: { correct: number; cases: number } }>) {
      expect(readme, `README states the count in ${lane.path}`).toContain(`${lane.summary.correct.toLocaleString("en-US")} of ${lane.summary.cases.toLocaleString("en-US")} correct`);
      expect(readme).toContain(lane.path);
    }
    expect(readme).toContain("Exploration lanes are unofficial");
  });

  it("draws an honest interval for a small sample", () => {
    const [low, high] = wilson(43, 50) as [number, number];
    expect(low).toBeCloseTo(0.738, 2);
    expect(high).toBeCloseTo(0.931, 2);
    expect(wilson(0, 10)[0]).toBe(0);
    expect(wilson(10, 10)[1]).toBe(1);
  });

  // Persona: a benchmark author, or a hiring manager who knows evals, reads the FinAuditing picture
  // and asks whether a high score there means anything. The picture must put the controls first and
  // must not say more than the receipts do.
  it("draws FinAuditing controls beside the agent runs, from the receipts", () => {
    const data = readFinauditing();
    const [finre, finsm, finmr] = finauditingPanels(data) as Array<{ rows: Array<{ label: string; control: boolean; value: number; detail: string }>; reading: string[] }>;
    expect(finre.rows.map((row) => [row.control, row.detail])).toEqual([[true, "440 of 440"], [true, "353 of 440"], [false, "424 of 440"], [false, "418 of 440"]]);
    expect(finre.rows[2].value).toBe(data.finre.full.summary.accuracy);
    expect(finsm.rows.map((row) => row.control)).toEqual([true, true, false, false]);
    expect(finsm.rows.map((row) => row.value)).toEqual([data.audit.finsm.fixedListPerQuestionFittedOnTheAnswers.macroF1AtAvg, 0, data.finsm.full.summary.macroF1AtAvg, data.finsm.told.summary.macroF1AtAvg]);
    // The no-filing run is described as what it was (an abstention), and a no-model row sits beside it.
    expect(finsm.rows[1].label).toMatch(/empty list every time/);
    expect(finsm.rows[0].value).toBeGreaterThan(finsm.rows[2].value); // the fitted list beats the agent on the benchmark's task text
    expect(finsm.reading.join(" ")).toContain("283 of 330");
    expect(finsm.reading.join(" ")).toContain("128 cases");
    // FinMR: two controls, then the agent. The panel says in words that no judge model was called.
    expect(finmr.rows.map((row) => [row.control, row.detail])).toEqual([[true, "45 of 332"], [true, "0 of 332"], [false, "103 of 332"]]);
    expect(finmr.rows[1].label).toMatch(/answered zero every time/);
    expect(finmr.rows[2].value).toBe(data.finmr.full.summary.accuracy);
    expect(finmr.reading.join(" ")).toContain("In 128 of 332 cases");
    expect(finmr.reading.join(" ")).toContain("In all 128 the agent answered zero");
    expect(finmr.reading.join(" ")).toMatch(/None was called here/);

    const svg = renderFinauditingControls(data, "dark") as string;
    for (const shown of ["100.0%", "80.2%", "96.4%", "95.0%", "17.1%", "9.9%", "43.4%", "13.6%", "31.0%", "UNOFFICIAL", "no judge model", "Three public audit tasks", "· control", "our setting, not the benchmark's", "In this release"]) expect(svg, shown).toContain(shown);
    expect(svg).not.toMatch(/<animate|@keyframes|transition/); // a trust surface carries no motion
    expect(boardOutputs(release).map(([path]: string[]) => path)).toContain("docs/release/media/finauditing-controls-dark.svg");
  });

  it("says the wording rule wins on FinRE only while the receipts say so", () => {
    const data = readFinauditing();
    expect(finauditingPanels(data)[0].reading[0]).toMatch(/^In this release the filing is not needed/);
    // If a later model run beat the rule, the sentence must stop claiming the filing is not needed.
    const better = { ...data, finre: { ...data.finre, rule: { ...data.finre.rule, summary: { ...data.finre.rule.summary, correct: 400, accuracy: 400 / 440 } } } };
    expect(finauditingPanels(better)[0].reading[0]).not.toMatch(/not needed/);
  });

  // Persona: a reader who knows the benchmark scores FinMR with a judge model sees "31.0%" and asks
  // what was actually measured. Every FinMR sentence in the write-up must have its number in a file,
  // and the receipts must say in their own text that no judge was called.
  it("pins the FinMR receipts, the audit of its data and the write-up to the same numbers", () => {
    const data = readFinauditing();
    for (const run of [data.finmr.blind, data.finmr.full]) {
      expect(run.scorer.official).toBe(false);
      expect(run.caveats.join(" ")).toMatch(/calls no judge, so it is not the benchmark's score/);
      expect(run.summary).toMatchObject({ cases: 332, runFailures: 0, parseErrors: 0, structuralErrors: 0 });
      expect(run.model.apiCostUsd).toBe(0);
    }
    expect(data.finmr.blind.summary).toMatchObject({ correct: 0, answeredZeroForBoth: 332, reportedValueRight: 15 });
    expect(data.finmr.full.summary).toMatchObject({ correct: 103, extractionErrors: 148, calculationErrors: 81, reportedValueRight: 184, answeredZeroForBoth: 129 });
    expect(data.finmr.full.summary.accuracy).toBeCloseTo(0.3102, 4);
    expect(data.audit.finmr).toMatchObject({
      cases: 332, distinctPrompts: 295, casesInThoseGroups: 50, exactAnswerCeiling: 307, everyReferenceAnswerIsTwoPlainNumbers: true,
      calculatedIsTheReportedValueWithItsSignFlipped: 117, instanceSectionsCutBeforeTheirEnd: 185, referenceReportedValueIsZero: 15,
      noFactOfTheAskedItemCarriesTheReferenceReportedValue: 128, ofThoseInstanceSectionCutBeforeItsEnd: 122, referenceReportedValueIsZeroAndTheItemHasNoFact: 3,
      codeOnlyReaderThatFlipsTheSign: { allCorrect: 45, reportedValueRight: 184, reportedValueWrongOrNotFound: 148 },
    });
    expect(data.checks.finmrWholeFilingRun).toEqual({
      noFactOfTheAskedItemCarriesTheReferenceReportedValue: { cases: 128, allCorrect: 0, calculatedValueWrong: 0, reportedValueWrong: 128, notAnAnswerObject: 0, agentAnsweredZeroForTheReportedValue: 128 },
      theReferenceReportedValueCanBeRead: { cases: 204, allCorrect: 103, calculatedValueWrong: 81, reportedValueWrong: 20, notAnAnswerObject: 0 },
      signFlippedCasesWhereItCannotBeRead: 52,
      allCorrectIfTheTwoValuesHadToMatchAsText: 14,
      referenceValuesWrittenWithCommas: 528,
      calculatedIsTheReportedValueWithItsSignFlipped: { cases: 117, allCorrect: 11, calculatedValueWrong: 34, reportedValueWrong: 72, notAnAnswerObject: 0 },
      otherCases: { cases: 215, allCorrect: 92, calculatedValueWrong: 47, reportedValueWrong: 76, notAnAnswerObject: 0 },
      calculatedValueWrongAndTheAgentAnsweredZeroForIt: 46,
      answersWithAValueThatIsNotAPlainNumber: 0,
    });
    expect(data.checks.repeatsInsideOneRun["finmr-full"]).toEqual({ promptsUsedByMoreThanOneCase: 21, ofThoseAnsweredMoreThanOneWay: 1 });
    // If the sentence's condition stops holding, the board must stop saying it.
    const guessed = { ...data, checks: { ...data.checks, finmrWholeFilingRun: { ...data.checks.finmrWholeFilingRun, noFactOfTheAskedItemCarriesTheReferenceReportedValue: { ...data.checks.finmrWholeFilingRun.noFactOfTheAskedItemCarriesTheReferenceReportedValue, agentAnsweredZeroForTheReportedValue: 100 } } } };
    expect(finauditingPanels(guessed)[2].reading.join(" ")).not.toMatch(/In all 128/);
    const lane = readFileSync("evals/public-lanes/finauditing/README.md", "utf8").replace(/\s+/g, " ");
    for (const said of ["103 of 332", "45 of 332", "In 128 of the 332 cases", "In 122 of those 128", "one of the 185", "in all 128", "at most 204 of 332 (61.4%)", "103 of those 204 (50.5%)", "read it wrong in 20", "In 46 of the 81", "In 52 of the 117", "right in 45 and then gave the right calculated value in 11", "295 distinct prompts", "307 of 332", "13.86%", "not the benchmark's score", "No judge model was called", "528 of the 664", "would give 14 of 332, not 103", "evaluate-FinMR-example.ipynb", "did not test a guessing method"]) expect(lane, said).toContain(said);
    const readme = readFileSync("README.md", "utf8");
    for (const said of ["Three public audit tasks", "103 of 332 (31.0%)", "0 with no filing", "45 for code with no model", "In 128 of the 332 cases", "not by the benchmark's judge model"]) expect(readme, said).toContain(said);
  });

  it("keeps the format-told FinSM run labelled as ours in its own receipt and in the README", () => {
    const data = readFinauditing();
    expect(data.finsm.told.formatHint).toBe(true);
    expect(data.finsm.full.formatHint).toBeUndefined(); // written before the option existed: that run could not have had the line
    expect(data.finsm.told.caveats.join(" ")).toMatch(/not the benchmark's/);
    for (const name of ["blind", "full", "search"]) expect(data.finre[name].annotations[0].text, name).toMatch(/answers all 440 FinRE cases correctly/);
    const readme = readFileSync("README.md", "utf8");
    for (const said of ["In this release FinRE", "answers all 440 cases", "424 with the whole filing", "418 searching it with tools", "353 with no filing", "283 of 330", "9.9% macro-F1", "43.4%", "our setting, not the benchmark's", "does not show that FinSM needs the filing", "scores 17.1%"]) expect(readme, said).toContain(said);
    expect(data.audit.finsm).toMatchObject({ cases: 330, distinctPrompts: 183, casesInThoseGroups: 128, exactAnswerCeiling: 270, goldWrittenAsAxisEqualsMember: 283, goldWrittenAsBareConcepts: 47, promptsContainingAnAxisEqualsMemberString: 0, promptsContainingOneOfTheirOwnGoldPairs: 0, pairQuestionsThatSayAxisMemberPairs: 283 });
    expect(data.audit.finsm.fixedListPerQuestionFittedOnTheAnswers.macroF1AtAvg).toBeCloseTo(0.1708, 4);
    expect(data.audit.finre).toMatchObject({ cases: 440, distinctPrompts: 260, distinctConceptPairs: 138, everyNameEndingPairHasOneLabel: true });

    // The lane write-up's remaining claims each have a number in a committed file.
    const checks = JSON.parse(readFileSync("docs/eval/public-lanes/finauditing/receipt-checks.json", "utf8"));
    for (const [name, check] of Object.entries(checks.metricAgreement) as Array<[string, { largestDifference: number }]>) expect(check.largestDifference, name).toBeLessThan(1e-12);
    expect(checks.finsmPlainRunOnPairCases).toMatchObject({ pairCases: 283, returnedAnEmptyList: 129, pairCasesWithAHitOnceTheFormWasTold: 201, ofThoseWhereThePlainRunHadNamedARightMember: 30, ofThoseWhereThePlainRunWasEmpty: 68 });
    expect(checks.finsmPlainRunOnPairCases.macroF1AtAvgIfOnlyTheMemberHalfIsCompared).toBeCloseTo(0.157, 3);
    expect(checks.repeatsInsideOneRun["finsm-full"]).toEqual({ promptsUsedByMoreThanOneCase: 79, ofThoseAnsweredMoreThanOneWay: 35 });
    expect(checks.repeatsInsideOneRun["finre-blind"]).toEqual({ promptsUsedByMoreThanOneCase: 58, ofThoseAnsweredMoreThanOneWay: 24 });
    expect(checks.rerunWithTheCommittedCode["finre-search"]).toMatchObject({ cases: 40, sameAnswerAsTheRecordedRun: 40 });
    // The harness's own reply line was measured, not argued about: the same 330 cases with a line that adds only the wrapper.
    const bare = JSON.parse(readFileSync("docs/eval/public-lanes/finauditing/finsm-full-bare-reply.json", "utf8"));
    expect(bare).toMatchObject({ bareReply: true, formatHint: false, mode: "full", dataset: { exportSha256: data.finsm.full.dataset.exportSha256 } });
    expect(bare.summary).toMatchObject({ cases: 330, correct: 23, emptyPredictions: 97, runFailures: 0, parseErrors: 0 });
    expect(bare.summary.macroF1AtAvg).toBeCloseTo(0.102, 3);
    expect(checks.finsmReplyLineCheck).toEqual({
      emptyWithTheOrdinaryLineAndNotWithTheBareOne: 46,
      emptyWithTheBareLineAndNotWithTheOrdinaryOne: 11,
      repeatedPromptsGivenBothAnEmptyListAndAListInOneRun: { ordinaryReplyLine: 10, bareReplyLine: 19 },
      emptyLists: { ordinaryReplyLine: 132, bareReplyLine: 97, formatTold: 77 },
      answersContainingAnAxisEqualsMemberString: { ordinaryReplyLine: 4, bareReplyLine: 43, formatTold: 208 },
      pairCasesWithAHit: { of: 283, ordinaryReplyLine: 1, bareReplyLine: 6, formatTold: 201 },
      bareConceptCasesWithAHit: { of: 47, ordinaryReplyLine: 41, bareReplyLine: 41, formatTold: 41 },
      sameListInBothPlainRuns: 161,
    });
    const lane = readFileSync("evals/public-lanes/finauditing/README.md", "utf8");
    for (const said of ["15.7%, not 43.4%", "only 30 and had returned an\nempty list in 68", "132 of 330 cases", "35 of the 79", "24 of 58", "17.1% macro-F1 and a 61.1% hit rate", "138 distinct", "fell from 132 to 97", "10.2% against 9.9%", "a hit in 1 with the\nordinary line and in 6 with the bare one", "in 41 both\ntimes", "We do not credit that fall", "10 of 79 repeated prompts", "14.2% and 11.3% with the bare reply line"]) expect(lane, said).toContain(said);
  });
});
