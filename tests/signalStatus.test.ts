import { describe, expect, it } from "vitest";
import { buildDemoRoom, playCollab } from "../src/engine/demoRoom";
import { RoomEngine } from "../src/engine/roomEngine";
import type { TraceEvent } from "../src/engine/types";
import { selectPublicSignalTraces, selectStatusTrace, SIGNAL_TAPE_MAX, statusText } from "../src/ui/signalStatus";

function trace(id: string, ts: number, scope?: "public" | "private"): TraceEvent {
  return {
    id,
    roomId: "room",
    ts,
    actor: { kind: "agent", id: `agent-${id}`, name: `Agent ${id}`, scope },
    type: "agent_status",
    summary: `${id} summary`,
  };
}

describe("signal status selectors", () => {
  it("filters private agent traces before building the public strip", () => {
    const traces = [trace("public", 1, "public"), trace("private", 2, "private")];

    expect(selectPublicSignalTraces(traces).map((t) => t.id)).toEqual(["public"]);
  });

  it("caps signal traces and keeps deterministic newest-first membership", () => {
    const traces = Array.from({ length: SIGNAL_TAPE_MAX + 5 }, (_, i) => trace(`t${i}`, i, "public"));

    const selected = selectPublicSignalTraces(traces);

    expect(selected).toHaveLength(SIGNAL_TAPE_MAX);
    expect(selected[0].id).toBe("t5");
    expect(selected.at(-1)?.id).toBe(`t${SIGNAL_TAPE_MAX + 4}`);
  });

  it("opens the Q3 headline and then the latest public cell when every timestamp ties", async () => {
    const engine = new RoomEngine({ now: () => 1_700_000_000_000 });
    const demo = buildDemoRoom(engine);
    const current = () => selectStatusTrace(engine.listTraces(demo.roomId), true);
    expect(current()?.summary).toContain("reconciled Q3 variance");
    expect(current()?.refs?.artifactId).toBe(demo.sheetId);

    await playCollab(engine, demo, { reduced: true, conflict: false });
    expect(current()).toMatchObject({
      type: "lock_released",
      refs: { artifactId: demo.sheetId, cell: "r_rev__variance" },
    });
  });

  it("keeps ordinary rooms on their existing tie order and never follows a private seed target", () => {
    const earlier = trace("tr_7", 1, "public");
    const later = { ...trace("tr_49", 1, "public"), refs: { demoStatusTraceId: "secret" } };
    const events = [earlier, later, trace("secret", 1, "private")];
    expect(selectStatusTrace(events, false)).toBe(earlier);
    expect(selectStatusTrace(events, true)).toBe(later);
  });

  it("does not invent a green success when no trace exists", () => {
    expect(statusText(undefined, 0)).toEqual({ kind: "ok", text: "Room ready - no committed events yet" });
  });
});
