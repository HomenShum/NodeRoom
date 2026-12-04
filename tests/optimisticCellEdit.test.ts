import { describe, expect, it } from "vitest";
import { applyCellToElements } from "../src/app/store";

// The live store paints an edit before the server answers (the optimistic layer), using a copy of
// the server's apply step. The server never lets a create replace an existing element, so the copy
// must not either: otherwise Maya's note visibly turns into someone else's text until the server's
// refusal arrives and the paint is rolled back.
describe("optimistic cell edit mirrors the server's create rule", () => {
  const maya = { kind: "user" as const, id: "maya", name: "Maya" };
  const agent = { kind: "agent" as const, id: "agent_room", name: "Room NodeAgent", scope: "public" as const };
  const existing = { s_idea1: { id: "s_idea1", value: { text: "Maya's note" }, version: 1, updatedAt: 1, updatedBy: maya } };

  it("leaves an existing note untouched when a create for its id is painted", () => {
    const out = applyCellToElements(existing as never, ["s_idea1"], "s_idea1", "create", { text: "agent text" }, agent);
    expect(out.elements.s_idea1).toEqual(existing.s_idea1);
    expect(out.order).toEqual(["s_idea1"]);
  });

  it("still paints a create for a new id at version 1 and appends it once", () => {
    const out = applyCellToElements(existing as never, ["s_idea1"], "s_idea2", "create", { text: "new" }, maya);
    expect(out.elements.s_idea2).toMatchObject({ id: "s_idea2", value: { text: "new" }, version: 1, updatedBy: maya });
    expect(out.elements.s_idea1).toEqual(existing.s_idea1);
    expect(out.order).toEqual(["s_idea1", "s_idea2"]);
  });

  it("still paints a set on an existing note at the next version", () => {
    const out = applyCellToElements(existing as never, ["s_idea1"], "s_idea1", "set", { text: "edited" }, maya);
    expect(out.elements.s_idea1).toMatchObject({ value: { text: "edited" }, version: 2 });
  });
});
