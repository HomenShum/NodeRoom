// Renders the README results board from the machine-readable proof release.
//   node scripts/proof-board.mjs           write docs/release/media/proof-board-{light,dark}.svg
//   node scripts/proof-board.mjs --check   fail if the files on disk differ from a fresh render
//
// Every number on the board is read from docs/release/noderoom-proof-release.json at render time.
// A bar is drawn only where the scale is definitional (a pass count out of a task count, or an F1
// between 0 and 1). A score whose scale the release does not state is printed as a number with no
// bar, so the picture never implies "x out of y" that the receipt does not say.
// No motion: this is a surface where a reader decides whether to believe a result.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RELEASE = "docs/release/noderoom-proof-release.json";
const PUBLIC_LANES = "docs/eval/public-lanes";
// Palette shared with the portfolio README banners (HomenShum.github.io tools/brand).
const THEMES = {
  light: { bg: "#fafafa", panel: "#ffffff", ink: "#111418", muted: "#4b5563", faint: "#636c77", line: "#e2e5e9", wire: "#c3c8cf", accent: "#D97757", accentInk: "#9c4f37" },
  dark: { bg: "#101317", panel: "#171b20", ink: "#f3f4f6", muted: "#a7afb9", faint: "#8d96a1", line: "#262c33", wire: "#3a424c", accent: "#D97757", accentInk: "#EC9C82" },
};
const SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const usd = (v) => `$${v.toFixed(2)}`;
const int = (v) => v.toLocaleString("en-US");

/**
 * What was actually scored in each external lane, in the repository's own words. Each lane's score
 * receipt names an output manifest, and the manifest's `generationPolicy` says how the scored
 * outputs were made. Three of them say "baseline": an unchanged or placeholder output, no agent.
 */
export function readOutputPolicies(release) {
  const policies = {};
  for (const lane of release.results.external) {
    try {
      const manifest = JSON.parse(readFileSync(resolve(lane.receipt), "utf8")).officialOutputManifest?.path;
      if (manifest) policies[lane.id] = JSON.parse(readFileSync(resolve(manifest), "utf8")).generationPolicy ?? null;
    } catch { /* a missing manifest leaves the lane unmarked; the test pins the three that exist */ }
  }
  return policies;
}

/** One row per lane. `fraction` is set only when the scale is definitional. */
export function boardRows(release, policies = readOutputPolicies(release)) {
  const spreadsheets = release.results.spreadsheets.map((lane) => {
    const official = lane.status === "official_scored";
    return {
      id: lane.id,
      title: lane.title,
      ran: `${int(lane.cases)} of ${int(lane.cases)} tasks ran`,
      basis: official ? "official scorer" : "proxy judge, not official",
      official,
      value: pct(lane.passRate),
      detail: `${int(lane.passCount)} of ${int(lane.cases)} passed`,
      fraction: lane.passRate,
      costUsd: lane.embeddedProviderCostUsd,
    };
  });
  const external = release.results.external.map((lane) => {
    const isF1 = /\bF1\b/.test(lane.primaryMetric.label);
    const baseline = /baseline|scaffold/i.test(policies[lane.id] ?? "");
    return {
      id: lane.id,
      title: lane.title,
      ran: baseline ? `${int(lane.completed)} ${lane.unit}` : `${int(lane.completed)} of ${int(lane.expected)} ${lane.unit} ran`,
      basis: baseline ? "baseline output, no agent run" : "official scorer",
      baseline,
      official: !baseline,
      value: lane.primaryMetric.value.toFixed(isF1 || lane.primaryMetric.value < 1 ? 3 : 2),
      detail: isF1 ? `${lane.primaryMetric.label}, 0 to 1` : `${lane.primaryMetric.label.toLowerCase()}; scale not stated`,
      fraction: isF1 ? lane.primaryMetric.value : null,
      costUsd: lane.providerCostUsd,
    };
  });
  return [...spreadsheets, ...external];
}

export function renderProofBoard(release, theme) {
  const t = THEMES[theme];
  const rows = boardRows(release);
  // No totals in the headline, on purpose:
  // - The release's 1,739-task coverage figure is a different set from the rows below (it includes
  //   BankerToolBench and an internal suite and leaves out the three external lanes).
  // - The rows are not six independent lanes: Verified400 is a subset of the V1 run.
  // - The cost column is not one kind of cost. Spreadsheet rows record the candidate model's cost;
  //   external rows record what the release calls provider cost, which is mostly the judge. Adding
  //   them would double count the subset and present judge spend as agent spend.
  const W = 1280, X = 56, BAR_X = 430, BAR_W = 420, VALUE_X = 884, COST_X = W - X;
  const baselines = rows.filter((row) => row.baseline).length;
  const HEAD = 196, ROW = 84, FOOT = baselines ? 130 : 104;
  const H = HEAD + rows.length * ROW + FOOT;
  // The month the runs belong to comes from the release id. generatedAt moves every time the
  // release files are regenerated, which says nothing about when the lanes were run.
  const month = /\d{4}-\d{2}$/.exec(release.releaseId)?.[0] ?? release.generatedAt.slice(0, 7);
  const summary = "Public benchmark lanes, run end to end. " + rows.map((row) => `${row.title}: ${row.value} (${row.detail}, ${row.basis})`).join(". ") + ".";

  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="pb-t pb-d">`);
  out.push(`<title id="pb-t">NodeRoom public benchmark board, ${esc(month)}</title><desc id="pb-d">${esc(summary)}</desc>`);
  out.push(`<rect width="${W}" height="${H}" rx="16" fill="${t.bg}"/><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="none" stroke="${t.line}"/>`);

  // Header
  out.push(`<rect x="${X}" y="46" width="10" height="10" rx="2" fill="${t.accent}"/>`);
  out.push(`<text x="${X + 22}" y="56" font-family="${MONO}" font-size="15" letter-spacing="1.2" fill="${t.faint}">PROOF RELEASE · ${esc(month)}</text>`);
  out.push(`<text x="${X}" y="104" font-family="${SANS}" font-size="36" font-weight="700" fill="${t.ink}">Public benchmark lanes, run end to end</text>`);
  out.push(`<text x="${X}" y="138" font-family="${SANS}" font-size="19" fill="${t.muted}">${baselines ? `Every task was scored. ${baselines} of ${rows.length} lanes scored a baseline output, not an agent run; they are marked.` : "Every task was run and scored. The bars show how many passed; coverage and quality are separate."}</text>`);
  // Legend
  out.push(`<rect x="${X}" y="162" width="28" height="5" rx="2.5" fill="${t.wire}"/><text x="${X + 38}" y="169" font-family="${SANS}" font-size="15" fill="${t.faint}">ran to the scorer</text>`);
  out.push(`<rect x="${X + 190}" y="158" width="28" height="12" rx="3" fill="${t.accent}"/><text x="${X + 228}" y="169" font-family="${SANS}" font-size="15" fill="${t.faint}">passed, or score on a 0 to 1 scale</text>`);
  out.push(`<text x="${COST_X}" y="169" text-anchor="end" font-family="${MONO}" font-size="14" letter-spacing="1" fill="${t.faint}">COST IN RECEIPT</text>`);

  rows.forEach((row, i) => {
    const y = HEAD + i * ROW;
    out.push(`<line x1="${X}" y1="${y}" x2="${W - X}" y2="${y}" stroke="${t.line}"/>`);
    out.push(`<text x="${X}" y="${y + 36}" font-family="${SANS}" font-size="22" font-weight="600" fill="${t.ink}">${esc(row.title)}</text>`);
    out.push(`<text x="${X}" y="${y + 60}" font-family="${SANS}" font-size="15" fill="${row.official ? t.faint : t.accentInk}">${esc(row.ran)} · ${esc(row.basis)}</text>`);
    // Coverage: every lane ran all of its tasks, so this rail is always full.
    out.push(`<rect x="${BAR_X}" y="${y + 26}" width="${BAR_W}" height="5" rx="2.5" fill="${t.wire}"/>`);
    if (row.fraction === null) {
      out.push(`<rect x="${BAR_X}" y="${y + 40}" width="${BAR_W}" height="14" rx="4" fill="none" stroke="${t.line}" stroke-dasharray="4 5"/>`);
    } else {
      out.push(`<rect x="${BAR_X}" y="${y + 40}" width="${BAR_W}" height="14" rx="4" fill="${t.line}"/>`);
      if (row.fraction > 0) out.push(`<rect x="${BAR_X}" y="${y + 40}" width="${Math.max(3, Math.round(row.fraction * BAR_W))}" height="14" rx="4" fill="${t.accent}"/>`);
    }
    out.push(`<text x="${VALUE_X}" y="${y + 40}" font-family="${SANS}" font-size="24" font-weight="700" fill="${t.ink}">${esc(row.value)}</text>`);
    out.push(`<text x="${VALUE_X}" y="${y + 62}" font-family="${SANS}" font-size="15" fill="${t.muted}">${esc(row.detail)}</text>`);
    out.push(`<text x="${COST_X}" y="${y + 46}" text-anchor="end" font-family="${MONO}" font-size="18" fill="${t.ink}">${esc(usd(row.costUsd))}</text>`);
  });

  const fy = HEAD + rows.length * ROW;
  out.push(`<line x1="${X}" y1="${fy}" x2="${W - X}" y2="${fy}" stroke="${t.line}"/>`);
  out.push(`<text x="${X}" y="${fy + 40}" font-family="${SANS}" font-size="16" fill="${t.muted}">Coverage is not quality. A finished run proves an output reached the scorer, not that it passed.</text>`);
  if (baselines) out.push(`<text x="${X}" y="${fy + 66}" font-family="${SANS}" font-size="16" fill="${t.accentInk}">Baseline rows scored an unchanged or placeholder output. They show the pipeline runs, not what the agent can do.</text>`);
  out.push(`<text x="${X}" y="${fy + (baselines ? 94 : 68)}" font-family="${MONO}" font-size="14" fill="${t.faint}">source: ${esc(RELEASE)} · ${esc(release.releaseId)} · generated ${esc(release.generatedAt.slice(0, 10))}</text>`);
  out.push(`</svg>`);
  return `${out.join("\n")}\n`;
}

/** Receipts for lanes that are NOT in the certified release: our own runs with our own scorers. */
export function readPublicLanes(dir = PUBLIC_LANES) {
  if (!existsSync(resolve(dir))) return [];
  return readdirSync(resolve(dir)).filter((name) => name.endsWith(".json")).sort()
    .map((name) => ({ path: `${dir}/${name}`, ...JSON.parse(readFileSync(resolve(dir, name), "utf8")) }))
    .filter((receipt) => receipt.schema === "noderoom.public-lane-receipt.v1");
}

/** 95% Wilson interval for a pass count. One run of n cases is a sample, and the picture says so. */
export function wilson(correct, n) {
  const z = 1.96, p = correct / n, denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

export function renderPublicLanes(receipts, theme) {
  const t = THEMES[theme];
  const W = 1280, X = 56, BAR_X = 430, BAR_W = 420, VALUE_X = 884, RIGHT = W - X;
  const HEAD = 176, ROW = 96, FOOT = 92;
  const H = HEAD + Math.max(1, receipts.length) * ROW + FOOT;
  const out = [];
  const summary = receipts.map((r) => `${r.title}: ${r.summary.correct} of ${r.summary.cases} correct by ${r.scorer.name}, ${r.scorer.official ? "official" : "not the official metric"}`).join(". ");
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="pl-t pl-d">`);
  out.push(`<title id="pl-t">NodeRoom exploration lanes, unofficial</title><desc id="pl-d">${esc(summary || "No exploration lanes have been run.")}</desc>`);
  out.push(`<rect width="${W}" height="${H}" rx="16" fill="${t.bg}"/><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="none" stroke="${t.line}"/>`);
  out.push(`<rect x="${X}" y="46" width="10" height="10" rx="2" fill="none" stroke="${t.accent}" stroke-width="2"/>`);
  out.push(`<text x="${X + 22}" y="56" font-family="${MONO}" font-size="15" letter-spacing="1.2" fill="${t.accentInk}">EXPLORATION LANES · UNOFFICIAL</text>`);
  out.push(`<text x="${X}" y="104" font-family="${SANS}" font-size="36" font-weight="700" fill="${t.ink}">New public tasks through the agent harness</text>`);
  out.push(`<text x="${X}" y="138" font-family="${SANS}" font-size="19" fill="${t.muted}">Not part of the certified proof release. Each row names its own scorer, sample and model.</text>`);
  if (!receipts.length) out.push(`<text x="${X}" y="${HEAD + 52}" font-family="${SANS}" font-size="20" fill="${t.muted}">No exploration lane has been run yet.</text>`);
  receipts.forEach((r, i) => {
    const y = HEAD + i * ROW;
    const [low, high] = wilson(r.summary.correct, r.summary.cases);
    out.push(`<line x1="${X}" y1="${y}" x2="${W - X}" y2="${y}" stroke="${t.line}"/>`);
    out.push(`<text x="${X}" y="${y + 36}" font-family="${SANS}" font-size="22" font-weight="600" fill="${t.ink}">${esc(r.title)}</text>`);
    out.push(`<text x="${X}" y="${y + 60}" font-family="${SANS}" font-size="15" fill="${t.faint}">${esc(int(r.summary.cases))} of ${esc(int(r.dataset.casesInFile))} cases, in file order${r.mode === "single-turn" ? " · one call each" : ""}</text>`);
    out.push(`<text x="${X}" y="${y + 80}" font-family="${SANS}" font-size="15" fill="${r.scorer.official ? t.faint : t.accentInk}">${esc(r.scorer.official ? "official scorer" : "our scorer, not the official metric")}</text>`);
    out.push(`<rect x="${BAR_X}" y="${y + 34}" width="${BAR_W}" height="14" rx="4" fill="${t.line}"/>`);
    out.push(`<rect x="${BAR_X}" y="${y + 34}" width="${Math.max(3, Math.round(r.summary.accuracy * BAR_W))}" height="14" rx="4" fill="${t.accent}"/>`);
    // The interval is drawn as a bracket under the bar: where the true rate plausibly lies for a sample this small.
    out.push(`<path d="M${BAR_X + Math.round(low * BAR_W)} ${y + 56}v8H${BAR_X + Math.round(high * BAR_W)}v-8" fill="none" stroke="${t.faint}" stroke-width="1.5"/>`);
    out.push(`<text x="${BAR_X}" y="${y + 82}" font-family="${SANS}" font-size="14" fill="${t.faint}">bracket: 95% interval, ${Math.round(low * 100)}% to ${Math.round(high * 100)}%</text>`);
    out.push(`<text x="${VALUE_X}" y="${y + 44}" font-family="${SANS}" font-size="24" font-weight="700" fill="${t.ink}">${esc(pct(r.summary.accuracy))}</text>`);
    out.push(`<text x="${VALUE_X}" y="${y + 66}" font-family="${SANS}" font-size="15" fill="${t.muted}">${esc(int(r.summary.correct))} of ${esc(int(r.summary.cases))} correct, one run</text>`);
    out.push(`<text x="${RIGHT}" y="${y + 42}" text-anchor="end" font-family="${MONO}" font-size="15" fill="${t.ink}">${esc(r.model.name)} · ${esc(r.model.effort)}</text>`);
    out.push(`<text x="${RIGHT}" y="${y + 64}" text-anchor="end" font-family="${MONO}" font-size="14" fill="${t.faint}">${r.model.apiCostUsd === 0 ? "no API charge" : esc(usd(r.model.apiCostUsd))}</text>`);
  });
  const fy = HEAD + Math.max(1, receipts.length) * ROW;
  out.push(`<line x1="${X}" y1="${fy}" x2="${W - X}" y2="${fy}" stroke="${t.line}"/>`);
  out.push(`<text x="${X}" y="${fy + 38}" font-family="${SANS}" font-size="16" fill="${t.muted}">A sanity check, not a leaderboard result: our own scorers, one run each. Rows are not comparable with each other.</text>`);
  out.push(`<text x="${X}" y="${fy + 64}" font-family="${MONO}" font-size="14" fill="${t.faint}">source: ${esc(PUBLIC_LANES)}/*.json</text>`);
  out.push(`</svg>`);
  return `${out.join("\n")}\n`;
}

const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** One row per missed case, as the reader should see it: the reference and what the agent said, in the same unit. */
export function galleryMisses(receipt) {
  return receipt.results.filter((c) => !c.correct).map((c) => {
    const said = String(c.answer).replace(/^ANSWER:\s*/i, "").replace(/-?\d+\.\d{3,}/g, (n) => Number(n).toFixed(2));
    // FinQA stores a percentage as a ratio. When the question asks for a percentage, or the agent
    // answered in percent, show the reference in percent so the two columns are in the same unit.
    const reference = typeof c.gold === "number" && (/\d\s*%/.test(said) || /percent/i.test(c.question)) ? `${(c.gold * 100).toFixed(2)}%` : String(c.gold);
    return { id: c.id, question: c.question, reference, said };
  });
}

/** Every case in the run as one cell, then every miss in full. Nothing is picked by hand. */
export function renderCaseGallery(receipt, theme) {
  const t = THEMES[theme];
  const W = 1280, X = 56, RIGHT = W - X, HEAD = 176, STRIP = 104, ROW = 40, FOOT = 92;
  const misses = galleryMisses(receipt);
  const cases = receipt.results;
  const tableY = HEAD + STRIP;
  const H = tableY + 40 + Math.max(1, misses.length) * ROW + FOOT;
  const step = (RIGHT - X) / cases.length, cell = Math.min(18, step - 4);
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="cg-t cg-d">`);
  out.push(`<title id="cg-t">${esc(receipt.title)}: every case</title><desc id="cg-d">${esc(`${receipt.summary.correct} of ${receipt.summary.cases} correct. Missed: ${misses.map((m) => `${m.id} (reference ${m.reference}, agent said ${clip(m.said, 60)})`).join("; ") || "none"}.`)}</desc>`);
  out.push(`<rect width="${W}" height="${H}" rx="16" fill="${t.bg}"/><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="none" stroke="${t.line}"/>`);
  out.push(`<rect x="${X}" y="46" width="10" height="10" rx="2" fill="none" stroke="${t.accent}" stroke-width="2"/>`);
  out.push(`<text x="${X + 22}" y="56" font-family="${MONO}" font-size="15" letter-spacing="1.2" fill="${t.accentInk}">CASE GALLERY · UNOFFICIAL</text>`);
  out.push(`<text x="${X}" y="104" font-family="${SANS}" font-size="36" font-weight="700" fill="${t.ink}">${esc(receipt.dataset.name)}: every case, and every miss</text>`);
  out.push(`<text x="${X}" y="138" font-family="${SANS}" font-size="19" fill="${t.muted}">${esc(receipt.dataset.selection.replace(/^./, (c) => c.toUpperCase()))}. One cell per case; the misses are listed in full below.</text>`);
  cases.forEach((c, i) => {
    const x = X + i * step;
    out.push(c.correct
      ? `<rect x="${x.toFixed(1)}" y="${HEAD}" width="${cell}" height="${cell}" rx="3" fill="${t.accent}"/>`
      : `<rect x="${(x + 1).toFixed(1)}" y="${HEAD + 1}" width="${cell - 2}" height="${cell - 2}" rx="3" fill="none" stroke="${t.ink}" stroke-width="2"/>`);
  });
  out.push(`<rect x="${X}" y="${HEAD + 40}" width="12" height="12" rx="2" fill="${t.accent}"/><text x="${X + 20}" y="${HEAD + 51}" font-family="${SANS}" font-size="15" fill="${t.muted}">correct, ${receipt.summary.correct}</text>`);
  out.push(`<rect x="${X + 131}" y="${HEAD + 41}" width="10" height="10" rx="2" fill="none" stroke="${t.ink}" stroke-width="2"/><text x="${X + 150}" y="${HEAD + 51}" font-family="${SANS}" font-size="15" fill="${t.muted}">missed, ${misses.length}</text>`);
  const COLS = [[X, "CASE"], [X + 236, "QUESTION"], [X + 770, "REFERENCE"], [X + 900, "AGENT SAID"]];
  for (const [x, label] of COLS) out.push(`<text x="${x}" y="${tableY + 22}" font-family="${MONO}" font-size="13" letter-spacing="1" fill="${t.faint}">${label}</text>`);
  if (!misses.length) out.push(`<text x="${X}" y="${tableY + 66}" font-family="${SANS}" font-size="16" fill="${t.muted}">No case was missed in this run.</text>`);
  misses.forEach((m, i) => {
    const y = tableY + 40 + i * ROW;
    out.push(`<line x1="${X}" y1="${y}" x2="${RIGHT}" y2="${y}" stroke="${t.line}"/>`);
    out.push(`<text x="${COLS[0][0]}" y="${y + 26}" font-family="${MONO}" font-size="14" fill="${t.muted}">${esc(clip(m.id.replace(/\/page_/, " p.").replace(/\.pdf/, ""), 24))}</text>`);
    out.push(`<text x="${COLS[1][0]}" y="${y + 26}" font-family="${SANS}" font-size="15" fill="${t.ink}">${esc(clip(m.question, 72))}</text>`);
    out.push(`<text x="${COLS[2][0]}" y="${y + 26}" font-family="${MONO}" font-size="14" fill="${t.ink}">${esc(clip(m.reference, 13))}</text>`);
    out.push(`<text x="${COLS[3][0]}" y="${y + 26}" font-family="${MONO}" font-size="14" fill="${t.accentInk}">${esc(clip(m.said, 31))}</text>`);
  });
  const fy = tableY + 40 + Math.max(1, misses.length) * ROW;
  out.push(`<line x1="${X}" y1="${fy}" x2="${RIGHT}" y2="${fy}" stroke="${t.line}"/>`);
  out.push(`<text x="${X}" y="${fy + 38}" font-family="${SANS}" font-size="16" fill="${t.muted}">Scored by ${esc(receipt.scorer.name)}, ${receipt.scorer.official ? "the official metric" : "not the official metric"}. Questions: ${esc(receipt.dataset.name)}, ${esc(receipt.dataset.license)} license.</text>`);
  out.push(`<text x="${X}" y="${fy + 64}" font-family="${MONO}" font-size="14" fill="${t.faint}">source: ${esc(receipt.path)}</text>`);
  out.push(`</svg>`);
  return `${out.join("\n")}\n`;
}

const FINAUDITING = `${PUBLIC_LANES}/finauditing`;

/** The seven FinAuditing run receipts and the dataset audit, or null where that folder does not exist. */
export function readFinauditing(dir = FINAUDITING) {
  if (!existsSync(resolve(dir, "dataset-audit.json"))) return null;
  const read = (name) => JSON.parse(readFileSync(resolve(dir, `${name}.json`), "utf8"));
  return {
    dir, audit: read("dataset-audit"),
    finre: { rule: read("finre-rule"), blind: read("finre-blind"), full: read("finre-full"), search: read("finre-search") },
    finsm: { blind: read("finsm-blind"), full: read("finsm-full"), told: read("finsm-full-format-told") },
    finmr: { blind: read("finmr-blind"), full: read("finmr-full") },
    checks: read("receipt-checks"),
  };
}

/**
 * The rows of the FinAuditing picture. A control is a run that should score badly if the task tests
 * what it says it tests: no filing, or no model at all. Controls are drawn grey, agent runs in colour.
 */
export function finauditingPanels({ audit, finre, finsm, finmr, checks }) {
  const missing = checks.finmrWholeFilingRun.noFactOfTheAskedItemCarriesTheReferenceReportedValue;
  const accuracy = (label, receipt, control) => ({ label, control, value: receipt.summary.accuracy, detail: `${int(receipt.summary.correct)} of ${int(receipt.summary.cases)}` });
  const f1 = (label, receipt, control) => ({ label, control, value: receipt.summary.macroF1AtAvg, detail: `${int(receipt.summary.correct)} of ${int(receipt.summary.cases)} exact` });
  const finreRows = [
    accuracy("Rule on the question's wording: no model, no filing", finre.rule, true),
    accuracy("Agent with no filing", finre.blind, true),
    accuracy("Agent, whole filing in the prompt", finre.full, false),
    accuracy("Agent, searching the filing with tools", finre.search, false),
  ];
  const ruleWins = finreRows.slice(1).every((row) => row.value <= finreRows[0].value);
  return [
    { title: "FinRE: name the error that links two elements of a filing", unit: `${int(finre.full.summary.cases)} cases · accuracy`, rows: finreRows,
      reading: [ruleWins ? "In this release the filing is not needed. A three-line rule on the two concept names scores at least as high as every model run." : "A rule on the two concept names alone is shown for comparison with the model runs."] },
    { title: "FinSM: list the concepts in a filing that break an audit rule", unit: `${int(finsm.full.summary.cases)} cases · macro-F1, mean over the top 1, 5, 10 and 20`,
      rows: [
        // Fitted on the reference answers, so an upper bound for "no filing", not a fair method.
        { label: "One fixed list per question, fitted on the answers: no model", control: true, value: audit.finsm.fixedListPerQuestionFittedOnTheAnswers.macroF1AtAvg, detail: "fitted" },
        f1(finsm.blind.summary.emptyPredictions === finsm.blind.summary.cases ? "Agent with no filing: it gave an empty list every time" : "Agent with no filing", finsm.blind, true),
        f1("Agent, whole filing, the benchmark's task text", finsm.full, false),
        f1("Same, plus one line saying how to write a pair", finsm.told, false),
      ],
      reading: [
        `${int(audit.finsm.goldWrittenAsAxisEqualsMember)} of ${int(audit.finsm.cases)} gold answers are written axis=member, a form that appears nowhere in what the agent is shown.`,
        "The added line changed what the agent looked for, not only how it wrote the answer. It is our setting, not the benchmark's.",
        `${int(audit.finsm.casesInThoseGroups)} cases share a word-for-word identical prompt with a case that has a different answer.`,
      ] },
    { title: "FinMR: give the value a filing reports, and the value it should be", unit: `${int(finmr.full.summary.cases)} cases · both values right, by the judge's written rules applied in code`,
      rows: [
        { label: "Code that finds the fact and flips its sign: no model", control: true, value: audit.finmr.codeOnlyReaderThatFlipsTheSign.allCorrect / audit.finmr.cases, detail: `${int(audit.finmr.codeOnlyReaderThatFlipsTheSign.allCorrect)} of ${int(audit.finmr.cases)}` },
        accuracy(finmr.blind.summary.answeredZeroForBoth === finmr.blind.summary.cases ? "Agent with no filing: it answered zero every time" : "Agent with no filing", finmr.blind, true),
        accuracy("Agent, whole filing in the prompt", finmr.full, false),
      ],
      reading: [
        `In ${int(audit.finmr.noFactOfTheAskedItemCarriesTheReferenceReportedValue)} of ${int(audit.finmr.cases)} cases, no fact of the item asked about carries the reference reported value in what the agent is shown.`,
        // Said only while the receipt says so: every one of those cases answered zero, and none scored.
        ...(missing.agentAnsweredZeroForTheReportedValue === missing.cases && missing.allCorrect === 0
          ? [`In all ${int(missing.cases)} the agent answered zero, as the task tells it to when a value is not found, and was marked wrong.`] : []),
        "The benchmark scores this task with a judge model. None was called here: its three written rules were applied in code.",
      ] },
  ];
}

export function renderFinauditingControls(data, theme) {
  const t = THEMES[theme];
  const panels = finauditingPanels(data);
  const W = 1280, X = 56, BAR_X = 560, BAR_W = 440, VALUE_X = 1024, RIGHT = W - X;
  const HEAD = 176, PANEL_HEAD = 84, ROW = 44, PANEL_FOOT = 40, LINE = 24, FOOT = 92;
  const H = HEAD + panels.reduce((sum, panel) => sum + PANEL_HEAD + panel.rows.length * ROW + PANEL_FOOT + panel.reading.length * LINE, 0) + FOOT;
  const model = data.finre.full.model;
  const out = [];
  const summary = panels.map((panel) => `${panel.title} (${panel.unit}): ${panel.rows.map((row) => `${row.label}, ${pct(row.value)}`).join("; ")}. ${panel.reading.join(" ")}`).join(" ");
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="fa-t fa-d">`);
  out.push(`<title id="fa-t">FinAuditing with controls, unofficial</title><desc id="fa-d">${esc(summary)}</desc>`);
  out.push(`<rect width="${W}" height="${H}" rx="16" fill="${t.bg}"/><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="none" stroke="${t.line}"/>`);
  out.push(`<rect x="${X}" y="46" width="10" height="10" rx="2" fill="none" stroke="${t.accent}" stroke-width="2"/>`);
  out.push(`<text x="${X + 22}" y="56" font-family="${MONO}" font-size="15" letter-spacing="1.2" fill="${t.accentInk}">EXPLORATION LANE · UNOFFICIAL · RUN WITH CONTROLS</text>`);
  out.push(`<text x="${X}" y="104" font-family="${SANS}" font-size="36" font-weight="700" fill="${t.ink}">FinAuditing: what each score does and does not show</text>`);
  out.push(`<text x="${X}" y="138" font-family="${SANS}" font-size="19" fill="${t.muted}">Three public audit tasks over company XBRL filings. Grey rows are controls: runs with no filing, or with no model at all.</text>`);
  let y = HEAD;
  for (const panel of panels) {
    out.push(`<line x1="${X}" y1="${y}" x2="${RIGHT}" y2="${y}" stroke="${t.line}"/>`);
    out.push(`<text x="${X}" y="${y + 38}" font-family="${SANS}" font-size="22" font-weight="600" fill="${t.ink}">${esc(panel.title)}</text>`);
    out.push(`<text x="${X}" y="${y + 62}" font-family="${SANS}" font-size="15" fill="${t.faint}">${esc(panel.unit)}</text>`);
    panel.rows.forEach((row, i) => {
      const ry = y + PANEL_HEAD + i * ROW;
      out.push(`<text x="${X}" y="${ry + 19}" font-family="${SANS}" font-size="17" fill="${row.control ? t.muted : t.ink}">${esc(row.label)}</text>`);
      out.push(`<rect x="${BAR_X}" y="${ry + 6}" width="${BAR_W}" height="16" rx="4" fill="${t.line}"/>`);
      out.push(`<rect x="${BAR_X}" y="${ry + 6}" width="${Math.max(3, Math.round(row.value * BAR_W))}" height="16" rx="4" fill="${row.control ? t.wire : t.accent}"/>`);
      out.push(`<text x="${VALUE_X}" y="${ry + 20}" font-family="${SANS}" font-size="19" font-weight="700" fill="${t.ink}">${esc(pct(row.value))}</text>`);
      out.push(`<text x="${RIGHT}" y="${ry + 20}" text-anchor="end" font-family="${SANS}" font-size="15" fill="${t.muted}">${esc(row.detail)}${row.control ? " · control" : ""}</text>`);
    });
    const ny = y + PANEL_HEAD + panel.rows.length * ROW;
    panel.reading.forEach((line, i) => out.push(`<text x="${X}" y="${ny + 28 + i * LINE}" font-family="${SANS}" font-size="16" fill="${t.accentInk}">${esc(line)}</text>`));
    y = ny + PANEL_FOOT + panel.reading.length * LINE;
  }
  out.push(`<line x1="${X}" y1="${y}" x2="${RIGHT}" y2="${y}" stroke="${t.line}"/>`);
  out.push(`<text x="${X}" y="${y + 38}" font-family="${SANS}" font-size="16" fill="${t.muted}">The benchmark's own metric definitions, ported; one run each; ${esc(model.name)} · ${esc(model.effort)}, ${model.apiCostUsd === 0 ? "no API charge" : esc(usd(model.apiCostUsd))}. FinMR: our port of the judge's rules, no judge model.</text>`);
  out.push(`<text x="${X}" y="${y + 64}" font-family="${MONO}" font-size="14" fill="${t.faint}">source: ${esc(data.dir)}/*.json</text>`);
  out.push(`</svg>`);
  return `${out.join("\n")}\n`;
}

/** Every generated image and its fresh content. The writer, `--check` and the test all use this one list. */
export function boardOutputs(release, lanes = readPublicLanes(), finauditing = readFinauditing()) {
  return Object.keys(THEMES).flatMap((theme) => [
    ...(finauditing ? [[`docs/release/media/finauditing-controls-${theme}.svg`, renderFinauditingControls(finauditing, theme)]] : []),
    [`docs/release/media/proof-board-${theme}.svg`, renderProofBoard(release, theme)],
    [`docs/release/media/public-lanes-${theme}.svg`, renderPublicLanes(lanes, theme)],
    // A lane that keeps verdicts only (gallery: false) has nothing to show in a gallery.
    ...lanes.filter((lane) => lane.gallery !== false).map((lane) => [`docs/release/media/case-gallery-${lane.path.split("/").pop().replace(/\.json$/, "")}-${theme}.svg`, renderCaseGallery(lane, theme)]),
  ]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const release = JSON.parse(readFileSync(resolve(RELEASE), "utf8"));
  const check = process.argv.includes("--check");
  let stale = 0;
  for (const [relative, fresh] of boardOutputs(release)) {
    const path = resolve(relative);
    if (check) {
      let onDisk = "";
      try { onDisk = readFileSync(path, "utf8"); } catch { /* missing counts as stale */ }
      if (onDisk !== fresh) { stale += 1; console.error(`stale: ${path}`); }
    } else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, fresh);
      console.log(`wrote ${path}`);
    }
  }
  if (check) { console.log(stale ? `proof board: ${stale} file(s) stale; run node scripts/proof-board.mjs` : "proof board: up to date"); process.exitCode = stale ? 1 : 0; }
}
