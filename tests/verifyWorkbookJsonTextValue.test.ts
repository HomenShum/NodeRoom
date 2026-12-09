import { describe, expect, it } from "vitest";
import { InMemoryRoomTools, PRODUCTION_ROOM_TOOLS } from "../src/nodeagent/index";
import { buildDemoRoom } from "../src/engine/demoRoom";
import { RoomEngine } from "../src/engine/roomEngine";
import { verifyWorkbookValues } from "../src/nodeagent/skills/spreadsheet/workbookTaskIntelligence";

/**
 * Post-write verification is handed each cell's stored payload unwrapped once. Whatever
 * object is still left there is what an xlsx export saves as JSON text, so it must fail
 * verification as that object instead of being unwrapped again to an inner value.
 */
describe("post-write verification of object cell values", () => {
  it("flags exactly the values ExcelJS would save as JSON text and reports them as-is", () => {
    const cases: Array<{ value: unknown; jsonText: boolean; actual?: unknown }> = [
      { value: { value: null, numFmt: "0.00" }, jsonText: true },
      { value: { value: 42 }, jsonText: true },
      { value: { amount: 42 }, jsonText: true },
      { value: { result: 42 }, jsonText: true },
      { value: [1, 2], jsonText: true },
      { value: { formula: "A1*2", result: 4 }, jsonText: false, actual: 4 },
      { value: { richText: [{ text: "Q3" }] }, jsonText: false },
      { value: { text: "deck", hyperlink: "https://example.com/deck" }, jsonText: false },
      { value: { error: "#N/A" }, jsonText: false },
      { value: new Date("2026-12-04T00:00:00Z"), jsonText: false },
      { value: 42, jsonText: false, actual: 42 },
      { value: "+24%", jsonText: false, actual: "+24%" },
    ];
    const verification = verifyWorkbookValues({
      cells: cases.map(({ value }, index) => ({ sheet: "Model", address: `A${index + 1}`, value })),
      checks: cases.map((_, index) => ({ sheet: "Model", elementId: `A${index + 1}`, allowBlank: true })),
    });

    verification.checks.forEach((check, index) => {
      const { value, jsonText, actual } = cases[index];
      expect(check.issues.includes("json_text_value"), JSON.stringify(value)).toBe(jsonText);
      if (jsonText) expect(check.actualValue).toBe(value);
      if (actual !== undefined) expect(check.actualValue).toEqual(actual);
    });
    expect(verification.status).toBe("needs_repair");
  });

  it("fails verify_workbook after write_locked_cell_result wraps a payload-shaped value a second time", async () => {
    const engine = new RoomEngine();
    const demo = buildDemoRoom(engine);
    const rt = new InMemoryRoomTools(engine, demo.roomId, demo.sheetId, demo.agents.room, demo.sessions.room);
    const writeResult = PRODUCTION_ROOM_TOOLS.find((tool) => tool.name === "write_locked_cell_result")!;
    const verifyWorkbook = PRODUCTION_ROOM_TOOLS.find((tool) => tool.name === "verify_workbook")!;

    // The analyst agent hands the result tool a payload instead of the plain value.
    const written = await writeResult.execute(writeResult.schema.parse({
      elementId: "r_rev__variance",
      value: { value: "+24%" },
      baseVersion: 1,
      status: "complete",
      evidence: [{ kind: "computed", label: "Q3 revenue over Q2 revenue" }],
    }), rt) as { ok?: boolean };
    expect(written.ok).toBe(true);
    const stored = engine.getArtifact(demo.sheetId)!.elements.r_rev__variance.value as { value?: unknown };
    expect(stored.value).toEqual({ value: "+24%" });

    const verification = await verifyWorkbook.execute({
      instruction: "Set the revenue variance to +24%.",
      operations: [{ elementId: "r_rev__variance", value: "+24%" }],
      afterWrite: true,
    }, rt) as {
      status: string;
      candidate: { status: string; checks: Array<{ ok: boolean; actualValue: unknown; issues: string[] }> };
    };
    expect(verification.status).toBe("needs_repair");
    expect(verification.candidate.status).toBe("needs_repair");
    expect(verification.candidate.checks[0]).toMatchObject({
      ok: false,
      actualValue: { value: "+24%" },
      issues: expect.arrayContaining(["value_mismatch", "json_text_value"]),
    });
  });
});
