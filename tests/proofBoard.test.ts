import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script with no type declarations
import { boardRows, renderProofBoard } from "../scripts/proof-board.mjs";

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
    }
  });
});
