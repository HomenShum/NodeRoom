// Renders the README results board from the machine-readable proof release.
//   node scripts/proof-board.mjs           write docs/release/media/proof-board-{light,dark}.svg
//   node scripts/proof-board.mjs --check   fail if the files on disk differ from a fresh render
//
// Every number on the board is read from docs/release/noderoom-proof-release.json at render time.
// A bar is drawn only where the scale is definitional (a pass count out of a task count, or an F1
// between 0 and 1). A score whose scale the release does not state is printed as a number with no
// bar, so the picture never implies "x out of y" that the receipt does not say.
// No motion: this is a surface where a reader decides whether to believe a result.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RELEASE = "docs/release/noderoom-proof-release.json";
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

/** One row per lane. `fraction` is set only when the scale is definitional. */
export function boardRows(release) {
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
    return {
      id: lane.id,
      title: lane.title,
      ran: `${int(lane.completed)} of ${int(lane.expected)} ${lane.unit} ran`,
      basis: "official scorer",
      official: true,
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
  const HEAD = 196, ROW = 84, FOOT = 104;
  const H = HEAD + rows.length * ROW + FOOT;
  const month = release.generatedAt.slice(0, 7);
  const summary = "Public benchmark lanes, run end to end. " + rows.map((row) => `${row.title}: ${row.value} (${row.detail}, ${row.basis})`).join(". ") + ".";

  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="pb-t pb-d">`);
  out.push(`<title id="pb-t">NodeRoom public benchmark board, ${esc(month)}</title><desc id="pb-d">${esc(summary)}</desc>`);
  out.push(`<rect width="${W}" height="${H}" rx="16" fill="${t.bg}"/><rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="16" fill="none" stroke="${t.line}"/>`);

  // Header
  out.push(`<rect x="${X}" y="46" width="10" height="10" rx="2" fill="${t.accent}"/>`);
  out.push(`<text x="${X + 22}" y="56" font-family="${MONO}" font-size="15" letter-spacing="1.2" fill="${t.faint}">PROOF RELEASE · ${esc(month)}</text>`);
  out.push(`<text x="${X}" y="104" font-family="${SANS}" font-size="36" font-weight="700" fill="${t.ink}">Public benchmark lanes, run end to end</text>`);
  out.push(`<text x="${X}" y="138" font-family="${SANS}" font-size="19" fill="${t.muted}">Every task was run and scored. The bars show how many passed; coverage and quality are separate.</text>`);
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
  out.push(`<text x="${X}" y="${fy + 40}" font-family="${SANS}" font-size="16" fill="${t.muted}">Coverage is not quality. A finished run proves the agent produced an answer and reached the scorer, not that the answer passed.</text>`);
  out.push(`<text x="${X}" y="${fy + 68}" font-family="${MONO}" font-size="14" fill="${t.faint}">source: ${esc(RELEASE)} · ${esc(release.releaseId)} · generated ${esc(release.generatedAt.slice(0, 10))}</text>`);
  out.push(`</svg>`);
  return `${out.join("\n")}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const release = JSON.parse(readFileSync(resolve(RELEASE), "utf8"));
  const check = process.argv.includes("--check");
  let stale = 0;
  for (const theme of Object.keys(THEMES)) {
    const path = resolve(`docs/release/media/proof-board-${theme}.svg`);
    const fresh = renderProofBoard(release, theme);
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
