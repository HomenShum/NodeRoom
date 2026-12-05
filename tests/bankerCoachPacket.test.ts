import { describe, expect, it } from "vitest";
import { parseDelimited, spreadsheetArtifactFromRows } from "../src/app/spreadsheetParser";
import { buildDemoRoom } from "../src/engine/demoRoom";
import { RoomEngine } from "../src/engine/roomEngine";
import type { CellPayload } from "../src/engine/types";
import { computeRunway } from "../src/nodeagent/skills/finance/runwayForecaster";
import { InMemoryRoomTools } from "../src/nodeagent/skills/integration/noderoomAdapter";
import { PRODUCTION_ROOM_TOOLS } from "../src/nodeagent/skills/spreadsheet/cellMutator";
import { buildBankerCoachPacket } from "../src/ui/bankerCoachPacket";

// The demo diligence room, with cell writes going through the same managed write tools the
// room agent uses in production, so cells hold exactly the shapes those tools store.
function coachRoom() {
  const engine = new RoomEngine();
  const demo = buildDemoRoom(engine);
  const runwayId = engine.listArtifacts(demo.roomId).find((artifact) => artifact.title === "Runway / milestones")!.id;
  const rt = new InMemoryRoomTools(engine, demo.roomId, demo.researchId, demo.agents.room, demo.sessions.room);
  const write = async (toolName: string, args: Record<string, unknown>) => {
    const tool = PRODUCTION_ROOM_TOOLS.find((candidate) => candidate.name === toolName)!;
    expect(await tool.execute(tool.schema.parse(args), rt)).toMatchObject({ ok: true });
  };
  const packet = () => buildBankerCoachPacket({
    roomTitle: "JPM Startup Diligence",
    artifacts: engine.listArtifacts(demo.roomId),
    traces: engine.listTraces(demo.roomId),
  });
  return { engine, demo, runwayId, write, packet };
}

// A stored cell that leaked into display text appears as escaped JSON once serialized. Checked on
// the text this packet derives from cells; the review update's "Material changes" copies trace
// summaries, which the in-memory engine (unlike Convex) still writes as cell JSON.
const LEAKED_CELL_JSON = /\\"value\\"\s*:/;
const cellDerivedText = (packet: ReturnType<typeof buildBankerCoachPacket>) => JSON.stringify({
  company: packet.company,
  claim: packet.claim,
  cues: packet.cues,
  runwayMilestones: packet.runwayMilestones,
  subject: packet.reviewUpdate.subject,
});
const searchNote = (snippet: string) => [{ kind: "manual", label: "Searched the company site and deck", snippet }];

describe("banker coach artifact packet", () => {
  it("derives reviewable coach artifacts from live room state", () => {
    const engine = new RoomEngine();
    const demo = buildDemoRoom(engine);
    const research = engine.getArtifact(demo.researchId)!;
    const elementId = "rc_cardionova__summary";
    const payload: CellPayload = {
      value: "CardioNova automates hospital intake triage; deployment references still need review.",
      status: "needs_review",
      confidence: 0.76,
      evidence: [
        {
          id: "cardionova-source",
          kind: "source",
          label: "CardioNova product page",
          url: "https://cardionova.example/product",
          snippet: "AI triage workflow for hospital intake.",
          confidence: 0.76,
        },
        {
          id: "cardionova-upload",
          kind: "upload",
          label: "CardioNova deck p.12",
          sourceArtifactId: demo.noteId,
          snippet: "Cash $1.5M; burn $125k/month.",
          confidence: 0.84,
        },
      ],
    };

    engine.applyEdit({
      roomId: demo.roomId,
      actor: demo.agents.room,
      op: {
        opId: "coach-evidence",
        artifactId: demo.researchId,
        elementId,
        kind: "set",
        value: payload,
        baseVersion: research.elements[elementId].version,
      },
    });

    const packet = buildBankerCoachPacket({
      roomTitle: "JPM Startup Diligence",
      artifacts: engine.listArtifacts(demo.roomId),
      traces: engine.listTraces(demo.roomId),
    });

    expect(packet.company).toBe("CardioNova");
    expect(packet.evidenceCards[0]).toMatchObject({
      label: "CardioNova product page",
      status: "needs_review",
      targetArtifactId: demo.researchId,
      targetElementId: elementId,
    });
    expect(packet.evidenceCards.find((card) => card.label === "CardioNova deck p.12")).toMatchObject({
      sourceArtifactId: demo.noteId,
      targetArtifactId: demo.researchId,
      targetElementId: elementId,
    });
    expect(packet.cues.map((cue) => cue.id)).toContain("cue_verify_sources");
    expect(packet.runwayMilestones.map((row) => row.company)).toContain("CardioNova");
    expect(packet.reviewUpdate.subject).toContain("CardioNova");
    expect(packet.downstreamDrafts.map((draft) => draft.target)).toEqual([
      "gmail",
      "notion",
      "slack",
      "linear",
      "linkedin",
      "crm",
    ]);
  });

  it("shows runway cells the agent formatted or could not source as figures and gaps, not as cell JSON", async () => {
    const { engine, runwayId, write, packet } = coachRoom();
    // A banker preparing CardioNova's review has the agent fill the runway sheet from the deck.
    // The deck states cash of $1.5M, so the agent records it and formats it as currency.
    await write("write_locked_cell", {
      elementId: "rw_cardionova__cash", artifactId: runwayId, value: 1500000, numFmt: "$#,##0", reason: "cash from deck p.12",
    });
    // The deck gives no monthly burn, so the agent reports a gap rather than inventing a figure.
    await write("write_locked_cell_result", {
      elementId: "rw_cardionova__burn", artifactId: runwayId, value: null, status: "gap",
      error: "Deck p.12 states cash but no monthly burn.", evidence: searchNote("No burn figure stated."), reason: "burn not sourced",
    });
    // The banker asks for CardioNova's milestones to be highlighted for the review.
    await write("write_locked_cell", {
      elementId: "rw_cardionova__milestones", artifactId: runwayId, fontColor: "C00000", reason: "highlight for review",
    });

    const cells = engine.getArtifact(runwayId)!.elements;
    expect(cells["rw_cardionova__cash"].value).toEqual({ value: 1500000, numFmt: "$#,##0" });
    expect(cells["rw_cardionova__burn"].value).toMatchObject({ value: null, status: "gap" });
    expect(cells["rw_cardionova__milestones"].value).toMatchObject({
      value: "HIPAA/security review; hospital reference checks; pricing proof",
      fontColor: expect.stringMatching(/C00000$/i),
    });

    const coach = packet();
    const cardionova = coach.runwayMilestones.find((row) => row.id === "rw_cardionova");
    // Cash shows as the bare number, as the sheet grid shows it (number formats apply on Excel export).
    // Burn shows "Unknown"; the gap's reason is not shown (a known limitation listed in the CHANGELOG).
    // The row is a gap because its seeded runway text says so ("Gap: needs sourced cash and burn").
    expect(cardionova).toMatchObject({ company: "CardioNova", cash: "1500000", burn: "Unknown", status: "gap" });
    expect(cardionova?.milestones).toEqual(["HIPAA/security review", "hospital reference checks", "pricing proof"]);
    expect(cellDerivedText(coach)).not.toMatch(LEAKED_CELL_JSON);
  });

  it("keeps a runway row off verified, with its follow-up question, when the agent reported its runway or status as not complete", async () => {
    const { engine, demo, runwayId, write, packet } = coachRoom();
    const RUNWAY_QUESTION = "Which companies have sourced cash balance, burn, and milestone timing?";
    const row = (id: string) => packet().runwayMilestones.find((candidate) => candidate.id === id);
    const asked = () => packet().reviewUpdate.openQuestions.includes(RUNWAY_QUESTION);
    const stored = (elementId: string) => engine.getArtifact(runwayId)!.elements[elementId].value;
    let edits = 0;
    const setCell = (actor: typeof demo.me, elementId: string, value: CellPayload | string) => engine.applyEdit({
      roomId: demo.roomId, actor,
      op: { opId: `runway-edit-${++edits}`, artifactId: runwayId, elementId, kind: "set", value, baseVersion: engine.getArtifact(runwayId)!.elements[elementId].version },
    });
    // The banker types a confirmed figure into the grid: a plain edit, with no reported status.
    const bankerTypes = (elementId: string, value: string) => setCell(demo.me, elementId, value);
    // The agent reports a cell through the result write tool: `note` is what it searched, and
    // `error`, when given, is why it has no value (the tool's field for that).
    const report = (elementId: string, value: string | null, status: string, note: string, error?: string) => write("write_locked_cell_result", {
      elementId, artifactId: runwayId, value, status, ...(error ? { error } : {}), evidence: searchNote(note), reason: `${elementId} ${status}`,
    });

    // CardioNova's seeded runway reads "Gap: needs sourced cash and burn"; an agent check starting
    // on the status cell does not hide that gap.
    await report("rw_cardionova__status", null, "running", "Checking the deck.");
    expect(row("rw_cardionova")).toMatchObject({ status: "gap" });

    // The banker types both runways and marks both rows on track: nothing is open.
    bankerTypes("rw_pulley__runway", "12.0 months");
    bankerTypes("rw_pulley__status", "on track");
    bankerTypes("rw_cardionova__runway", "14.0 months");
    bankerTypes("rw_cardionova__status", "on track");
    expect(stored("rw_pulley__status")).toBe("on track");
    expect(row("rw_pulley")).toMatchObject({ runway: "12.0 months", status: "verified" });
    expect(row("rw_cardionova")).toMatchObject({ runway: "14.0 months", status: "verified" });
    expect(asked()).toBe(false);

    // The agent re-checks Pulley's status and cannot produce it, saying why: the row is a gap,
    // whichever status the report carries.
    for (const [status, error] of [
      ["gap", "Cash figure has no source."],
      ["failed", "Filing search timed out."],
      ["empty", "Burn is not stated anywhere."],
      ["needs_review", "Only an old deck states cash."],
    ]) {
      await report("rw_pulley__status", null, status, "Searched filings and the deck.", error);
      expect(stored("rw_pulley__status")).toMatchObject({ value: null, status, error });
      expect(row("rw_pulley"), status).toMatchObject({ runway: "12.0 months", status: "gap" });
      expect(asked(), status).toBe(true);
    }
    // A gap report that keeps a value is still a gap, and so is a check that failed without saying why.
    await report("rw_pulley__status", "on track", "gap", "Searched filings.", "The cash figure is from 2024.");
    expect(row("rw_pulley")).toMatchObject({ status: "gap" });
    await report("rw_pulley__status", null, "failed", "Filing search timed out.");
    expect(row("rw_pulley")).toMatchObject({ status: "gap" });
    // A reason with a blank value is a gap, and so is a plain cell write that stores only the
    // missing value and why (no status).
    await report("rw_pulley__status", "", "empty", "Searched filings.", "Burn is not stated anywhere.");
    expect(row("rw_pulley")).toMatchObject({ status: "gap" });
    await write("write_locked_cell", {
      elementId: "rw_pulley__status", artifactId: runwayId, value: { value: null, error: "Cash not sourced." }, reason: "status unsourced",
    });
    expect(stored("rw_pulley__status")).toEqual({ value: null, error: "Cash not sourced." });
    expect(row("rw_pulley")).toMatchObject({ status: "gap" });
    expect(asked()).toBe(true);
    // The check is still running, produced no status (with no reason given), or produced one that
    // needs review, or keeps a value with a caveat: not verified, and still asked about. (The
    // previous code read some of these as gaps only because their notes happened to say "needs" or
    // "unknown".)
    for (const [value, status, note, error] of [
      [null, "running", "Filing search in progress.", undefined],
      [null, "needs_review", "Cash taken from an old deck.", undefined],
      [null, "empty", "Burn unknown; needs a filing.", undefined],
      ["running", "running", "Filing search in progress.", undefined],
      ["on track", "needs_review", "Searched the deck.", "Cash taken from an old deck."],
    ] as const) {
      await report("rw_pulley__status", value, status, note, error);
      expect(row("rw_pulley"), `${value} ${status}`).toMatchObject({ runway: "12.0 months", status: "needs_review" });
      expect(asked(), `${value} ${status}`).toBe(true);
    }
    await write("write_locked_cell", {
      elementId: "rw_pulley__status", artifactId: runwayId, value: { value: "on track", error: "Partner sign-off pending." }, reason: "status caveat",
    });
    expect(row("rw_pulley")).toMatchObject({ status: "needs_review" });
    expect(asked()).toBe(true);
    // An empty error string gives no reason: a running check with no value still needs review.
    await write("write_locked_cell", {
      elementId: "rw_pulley__status", artifactId: runwayId, value: { value: null, status: "running", error: "" }, reason: "status running",
    });
    expect(row("rw_pulley")).toMatchObject({ status: "needs_review" });
    expect(asked()).toBe(true);
    // Reported complete with only the agent's notes, the status is stored as the word needs_review,
    // which reads as a gap from its text ("needs"), as the same word typed by hand does.
    await report("rw_pulley__status", "complete", "complete", "Checked the deck.");
    expect(stored("rw_pulley__status")).toMatchObject({ value: "needs_review", status: "needs_review" });
    expect(row("rw_pulley")).toMatchObject({ status: "gap" });
    expect(asked()).toBe(true);

    // A status the banker types is read from its text, as before (so "Reviewed" reads needs review, a
    // known limitation listed in the CHANGELOG), and does not raise the sourcing question, which
    // follows gaps and figures the agent could not confirm.
    bankerTypes("rw_pulley__status", "Reviewed by partner");
    expect(row("rw_pulley")).toMatchObject({ status: "needs_review" });
    expect(asked()).toBe(false);
    bankerTypes("rw_pulley__status", "on track");
    expect(row("rw_pulley")).toMatchObject({ status: "verified" });

    // An empty report whose value is an empty string reads like a blank cell, as an uploaded blank
    // cell does and as before: with a clean runway, verified. Only a report with no value at all
    // needs review. An empty error string gives no reason.
    await report("rw_pulley__status", "", "empty", "Checked the deck.");
    expect(row("rw_pulley")).toMatchObject({ status: "verified" });
    expect(asked()).toBe(false);
    await write("write_locked_cell", {
      elementId: "rw_pulley__status", artifactId: runwayId, value: { value: "on track", error: "" }, reason: "status",
    });
    expect(row("rw_pulley")).toMatchObject({ status: "verified" });
    expect(asked()).toBe(false);

    // A gap reported on the cash cell shows as unknown cash. As before, cash and burn do not change
    // the row status or raise the question (a known limitation listed in the CHANGELOG).
    await report("rw_pulley__cash", null, "gap", "Searched filings.", "No cash figure in filings.");
    expect(row("rw_pulley")).toMatchObject({ cash: "Unknown", status: "verified" });
    expect(asked()).toBe(false);

    // The banker clears Pulley's runway and the agent highlights the empty cell (a style-only write):
    // no figure, so a gap, where the previous code read the cell's JSON as a verified runway.
    bankerTypes("rw_pulley__runway", "");
    await write("write_locked_cell", { elementId: "rw_pulley__runway", artifactId: runwayId, fontColor: "C00000", reason: "missing runway" });
    expect(stored("rw_pulley__runway")).toMatchObject({ value: "", fontColor: "FFC00000" });
    expect(row("rw_pulley")).toMatchObject({ runway: "Gap: runway not computed", status: "gap" });
    expect(asked()).toBe(true);

    // The agent writes Pulley's runway as a gap reason with no source; the tool records it as
    // needs_review, and the gap in its text still shows.
    await write("write_locked_cell_result", {
      elementId: "rw_pulley__runway", artifactId: runwayId, value: "Gap: burn not stated in deck",
      evidence: searchNote("Deck states cash only."), reason: "runway gap",
    });
    expect(stored("rw_pulley__runway")).toMatchObject({ value: "Gap: burn not stated in deck", status: "needs_review" });
    expect(row("rw_pulley")).toMatchObject({ status: "gap" });
    bankerTypes("rw_pulley__runway", "12.0 months");
    expect(row("rw_pulley")).toMatchObject({ status: "verified" });
    expect(asked()).toBe(false);

    // The agent reports CardioNova on track, complete, with only its own notes as evidence; the
    // write tool keeps the value but records the status as needs_review.
    await report("rw_cardionova__status", "on track", "complete", "Checked the deck.");
    expect(stored("rw_cardionova__status")).toMatchObject({ value: "on track", status: "needs_review" });
    expect(row("rw_cardionova")).toMatchObject({ runway: "14.0 months", status: "needs_review" });
    expect(asked()).toBe(true);
    // Convex drops undefined fields, so the same report stored there has no error key; it reads the same.
    const convexShape = JSON.parse(JSON.stringify(stored("rw_cardionova__status")));
    expect("error" in convexShape).toBe(false);
    setCell(demo.agents.room, "rw_cardionova__status", convexShape);
    expect(row("rw_cardionova")).toMatchObject({ status: "needs_review" });
    expect(asked()).toBe(true);

    // The banker confirms the status (the grid saves an edit only when the text changes); the agent
    // then recomputes the runway itself. While that runs the runway cell holds no figure (a gap),
    // and with only cash and burn behind it (no verified source) the tool records the new figure as
    // needs_review.
    bankerTypes("rw_cardionova__status", "on track (banker confirmed)");
    expect(row("rw_cardionova")).toMatchObject({ status: "verified" });
    await report("rw_cardionova__runway", null, "running", "Recomputing from cash and burn.");
    expect(row("rw_cardionova")).toMatchObject({ runway: "Gap: runway not computed", status: "gap" });
    expect(asked()).toBe(true);
    await write("write_locked_cell_result", {
      elementId: "rw_cardionova__runway", artifactId: runwayId, value: "14.0 months", status: "complete",
      evidence: [{ kind: "computed", label: "Cash / monthly burn", snippet: "1.5M / 107k" }], reason: "runway",
    });
    expect(stored("rw_cardionova__runway")).toMatchObject({ value: "14.0 months", status: "needs_review" });
    expect(row("rw_cardionova")).toMatchObject({ runway: "14.0 months", status: "needs_review" });
    expect(asked()).toBe(true);

    // Stored complete with upload evidence: a stand-in for a write whose source the tool verified
    // (the in-memory tools have no receipt to verify against). A figure reads verified, but a
    // complete report whose text admits a gap is still a gap.
    const deck = [{ id: "deck-p12", kind: "upload" as const, label: "CardioNova deck p.12", snippet: "Cash $1.5M; no burn stated." }];
    setCell(demo.agents.room, "rw_cardionova__runway", { value: "Unknown - deck states cash but no burn", status: "complete", evidence: deck });
    expect(row("rw_cardionova")).toMatchObject({ status: "gap" });
    expect(asked()).toBe(true);
    setCell(demo.agents.room, "rw_cardionova__runway", { value: "14.0 months", status: "complete", evidence: deck });
    expect(row("rw_cardionova")).toMatchObject({ runway: "14.0 months", status: "verified" });
    expect(asked()).toBe(false);

    // The agent flags the runway figure itself and keeps it: gap or failed on the runway cell makes
    // the row a gap.
    for (const status of ["gap", "failed"]) {
      await report("rw_cardionova__runway", "14.0 months", status, "Rechecked the deck.", "Burn taken from a 2024 deck.");
      expect(row("rw_cardionova"), status).toMatchObject({ runway: "14.0 months", status: "gap" });
      expect(asked(), status).toBe(true);
    }

    // "review" in the runway text is not a status: only the status cell's text is read for it.
    bankerTypes("rw_cardionova__runway", "14.0 months (partner reviewed)");
    expect(row("rw_cardionova")).toMatchObject({ status: "verified" });
    expect(asked()).toBe(false);
  });

  it("reads an uploaded runway sheet from its text, as before", () => {
    // A banker uploads a runway CSV. The parser stamps every parsed cell complete and every blank
    // cell empty, which says nothing about whether a figure is sourced.
    const engine = new RoomEngine();
    const { room, host } = engine.createRoom({ title: "Portfolio runway", hostName: "Banker" });
    const upload = spreadsheetArtifactFromRows({
      fileName: "portfolio-runway.csv", mimeType: "text/csv", size: 96,
      rows: [["company", "runway", "status"], ["CardioNova", "Unknown", "needs source"], ["Pulley", "16 months", "on track"], ["FluxNova", "20 months", ""]],
    });
    engine.createArtifact({ roomId: room.id, kind: upload.kind, title: upload.title, by: { kind: "user", id: host.id, name: "Banker" }, seed: upload.seed });
    expect(upload.seed.find((cell) => cell.id === "u1__status")?.value).toMatchObject({ value: "needs source", status: "complete" });
    expect(upload.seed.find((cell) => cell.id === "u3__status")?.value).toMatchObject({ status: "empty" });

    const coach = buildBankerCoachPacket({ roomTitle: "Portfolio runway", artifacts: engine.listArtifacts(room.id) });
    expect(coach.runwayMilestones.map((row) => `${row.company} ${row.runway} ${row.status}`))
      .toEqual(["CardioNova Unknown gap", "Pulley 16 months verified", "FluxNova 20 months verified"]);
    expect(coach.reviewUpdate.openQuestions).toContain("Which companies have sourced cash balance, burn, and milestone timing?");
  });

  it("quotes runway months only from the packet company's own row, and not when its runway cell marks the figure as a gap", async () => {
    const runwayCue = (coach: ReturnType<typeof buildBankerCoachPacket>) =>
      coach.cues.find((cue) => cue.id === "cue_runway_risk" || cue.id === "cue_runway_watch")?.body;
    const banker = { kind: "user" as const, id: "banker", name: "Banker" };

    // The demo room's packet is about CardioNova, whose runway is still a gap. The agent sources
    // Pulley's runway first, and the banker marks Pulley on track: CardioNova's cue must not say
    // "CardioNova has 7.5 months of runway".
    const { engine, demo, runwayId, write, packet } = coachRoom();
    let edits = 0;
    const bankerTypes = (elementId: string, value: string) => engine.applyEdit({
      roomId: demo.roomId, actor: demo.me,
      op: { opId: `cue-edit-${++edits}`, artifactId: runwayId, elementId, kind: "set", value, baseVersion: engine.getArtifact(runwayId)!.elements[elementId].version },
    });
    const row = (id: string) => packet().runwayMilestones.find((candidate) => candidate.id === id);
    expect(packet().company).toBe("CardioNova");
    bankerTypes("rw_pulley__status", "on track");
    await write("write_locked_cell_result", {
      elementId: "rw_pulley__runway", artifactId: runwayId, value: "7.5 months", status: "complete",
      evidence: searchNote("Pulley deck: cash $900k, burn $120k/month."), reason: "Pulley runway",
    });
    expect(row("rw_pulley")).toMatchObject({ runway: "7.5 months", status: "needs_review" });
    expect(runwayCue(packet())).toBeUndefined();

    // The agent writes the deck's claim into CardioNova's runway without a sourced burn. The runway
    // text itself admits a gap ("Unknown"), so the cue does not state the deck's figure as
    // CardioNova's runway.
    await write("write_locked_cell_result", {
      elementId: "rw_cardionova__runway", artifactId: runwayId, value: "Unknown - deck claims 14 months, burn not sourced", status: "complete",
      evidence: searchNote("CardioNova deck p.12: cash $1.5M, no burn."), reason: "CardioNova runway",
    });
    expect(row("rw_cardionova")).toMatchObject({ status: "gap" });
    expect(runwayCue(packet())).toBeUndefined();
    // The same placeholder in any capitalisation, with a colon, an en or em dash, or a hyphen after spaces.
    for (const value of ["GAP – deck claims 14 months", "unknown: deck claims 14 months", "Gap — deck claims 14 months", "Unknown  -deck claims 14 months"]) {
      await write("write_locked_cell_result", {
        elementId: "rw_cardionova__runway", artifactId: runwayId, value, status: "complete",
        evidence: searchNote("CardioNova deck p.12: cash $1.5M, no burn."), reason: "CardioNova runway",
      });
      expect(runwayCue(packet()), value).toBeUndefined();
    }

    // The agent computes CardioNova's runway from the deck and leaves the seeded status
    // ("needs_evidence") alone. The chart shows the row as a gap because of that status, but the
    // runway figure itself is not marked as a gap, so the cue quotes it, as before (under 9 months
    // it asks for current cash and burn), and the review update asks the sourcing question.
    await write("write_locked_cell_result", {
      elementId: "rw_cardionova__runway", artifactId: runwayId, value: "8.0 months", status: "complete",
      evidence: searchNote("CardioNova deck p.12 and the CFO's burn figure."), reason: "CardioNova runway",
    });
    expect(row("rw_cardionova")).toMatchObject({ runway: "8.0 months", status: "gap" });
    expect(runwayCue(packet())).toMatch(/^CardioNova has 8\.0 months of runway\. Ask for current cash/);
    expect(packet().reviewUpdate.openQuestions).toContain("Which companies have sourced cash balance, burn, and milestone timing?");

    // The agent reports the status complete with only its search notes behind it; the write tool
    // stores the word "needs_review", still a gap on the chart. The banker then marks it on track,
    // and the row needs review (the runway was not source-verified). The cue quotes the figure
    // throughout.
    await write("write_locked_cell_result", {
      elementId: "rw_cardionova__status", artifactId: runwayId, value: "complete", status: "complete",
      evidence: searchNote("Checked the deck."), reason: "CardioNova status",
    });
    expect(engine.getArtifact(runwayId)!.elements.rw_cardionova__status.value).toMatchObject({ value: "needs_review", status: "needs_review" });
    expect(row("rw_cardionova")).toMatchObject({ status: "gap" });
    expect(runwayCue(packet())).toMatch(/^CardioNova has 8\.0 months of runway\./);
    bankerTypes("rw_cardionova__status", "on track (banker)");
    expect(row("rw_cardionova")).toMatchObject({ status: "needs_review" });
    expect(runwayCue(packet())).toMatch(/^CardioNova has 8\.0 months of runway\./);
    // A gap the agent reports on the status cell is a gap row too, but says nothing about the figure.
    await write("write_locked_cell_result", {
      elementId: "rw_cardionova__status", artifactId: runwayId, value: null, status: "gap", error: "No signed pipeline found.",
      evidence: searchNote("Searched the CRM export."), reason: "CardioNova status gap",
    });
    expect(row("rw_cardionova")).toMatchObject({ status: "gap" });
    expect(runwayCue(packet())).toMatch(/^CardioNova has 8\.0 months of runway\./);

    // The agent rechecks and reports the runway figure itself as a gap, or as failed, keeping the
    // number: the cue no longer states it.
    for (const status of ["gap", "failed"]) {
      await write("write_locked_cell_result", {
        elementId: "rw_cardionova__runway", artifactId: runwayId, value: "8.0 months", status, error: "Burn taken from a 2024 deck.",
        evidence: searchNote("Rechecked the deck."), reason: `CardioNova runway ${status}`,
      });
      expect(row("rw_cardionova"), status).toMatchObject({ runway: "8.0 months", status: "gap" });
      expect(runwayCue(packet()), status).toBeUndefined();
    }

    // A figure followed by notes about the financing need is an established figure: words later in
    // the text ("needs", "gap:", "unknown -") do not silence the financing risk, as before.
    await write("write_locked_cell_result", {
      elementId: "rw_cardionova__runway", artifactId: runwayId, value: "5.0 months at current burn; needs a bridge round, funding gap: $2M, pipeline unknown - CRM export pending", status: "complete",
      evidence: searchNote("CFO call: cash $600k, burn $120k/month."), reason: "CardioNova runway",
    });
    expect(runwayCue(packet())).toMatch(/^CardioNova has 5\.0 months of runway\. Ask for current cash/);

    // A banker uploads a portfolio runway CSV: CardioNova unknown, Pulley 16 months. The packet is
    // about CardioNova (the first company), so it quotes no runway rather than Pulley's.
    const csvRoom = engine.createRoom({ title: "Portfolio runway", hostName: "Banker" });
    const portfolio = spreadsheetArtifactFromRows({
      fileName: "portfolio-runway.csv", mimeType: "text/csv", size: 80,
      rows: [["company", "runway", "status"], ["CardioNova", "Unknown", "needs source"], ["Pulley", "16 months", "on track"]],
    });
    engine.createArtifact({ roomId: csvRoom.room.id, kind: portfolio.kind, title: portfolio.title, by: banker, seed: portfolio.seed });
    const fromCsv = buildBankerCoachPacket({ roomTitle: "Portfolio runway", artifacts: engine.listArtifacts(csvRoom.room.id) });
    expect(fromCsv.company).toBe("CardioNova");
    expect(runwayCue(fromCsv)).toBeUndefined();

    // A research sheet names CardioNova; the uploaded runway export uses a "Company Name" header and
    // lists FluxNova and CardioNova Europe first. The chart names each row's company, and the cue
    // quotes CardioNova's own row.
    const researchSheet = (roomId: string, company = "CardioNova") => engine.createArtifact({
      roomId, kind: "sheet", title: "Company research", by: banker,
      seed: [{ id: "rc1__company", value: company }, { id: "rc1__summary", value: `${company} signed a second hospital system.` }],
    });
    const exportRoom = engine.createRoom({ title: "Runway export", hostName: "Banker" });
    researchSheet(exportRoom.room.id);
    const runwayExport = parseDelimited("Company Name, Runway, Status\nFluxNova, 7 months, on track\nCardioNova Europe, 5 months, on track\nCardioNova, 15 months, on track", ",");
    const exported = spreadsheetArtifactFromRows({ fileName: "runway-export.csv", mimeType: "text/csv", size: 90, rows: runwayExport });
    engine.createArtifact({ roomId: exportRoom.room.id, kind: exported.kind, title: exported.title, by: banker, seed: exported.seed });
    const fromExport = buildBankerCoachPacket({ roomTitle: "Runway export", artifacts: engine.listArtifacts(exportRoom.room.id) });
    expect(fromExport.runwayMilestones.map((milestone) => `${milestone.company} ${milestone.runway}`)).toEqual(["FluxNova 7 months", "CardioNova Europe 5 months", "CardioNova 15 months"]);
    expect(runwayCue(fromExport)).toMatch(/^CardioNova has 15\.0 months of runway\./);

    // The same research sheet beside a runway upload with no company column: its rows cannot be tied
    // to CardioNova (as for the claim), so the cue quotes none of them, where it quoted 12 months before.
    const ownSheetRoom = engine.createRoom({ title: "CardioNova runway", hostName: "Banker" });
    researchSheet(ownSheetRoom.room.id);
    const ownSheet = spreadsheetArtifactFromRows({
      fileName: "cardionova-runway.csv", mimeType: "text/csv", size: 60,
      rows: [["cash", "burn", "runway", "status"], ["$1.5M", "$125k", "12 months", "on track"]],
    });
    engine.createArtifact({ roomId: ownSheetRoom.room.id, kind: ownSheet.kind, title: ownSheet.title, by: banker, seed: ownSheet.seed });
    const fromOwnSheet = buildBankerCoachPacket({ roomTitle: "CardioNova runway", artifacts: engine.listArtifacts(ownSheetRoom.room.id) });
    expect(fromOwnSheet.runwayMilestones.map((milestone) => `${milestone.company} ${milestone.runway} ${milestone.status}`)).toEqual(["u1 12 months verified"]);
    expect(runwayCue(fromOwnSheet)).toBeUndefined();

    // With no `company` column anywhere (the export's only company column is "Company Name"), the
    // packet names no company and quotes the first figure, as before: here FluxNova's, under
    // "Selected company". Reading "Company Name" for the packet's company is a separate change.
    const unnamedRoom = engine.createRoom({ title: "Runway only", hostName: "Banker" });
    engine.createArtifact({ roomId: unnamedRoom.room.id, kind: exported.kind, title: exported.title, by: banker, seed: exported.seed });
    const unnamed = buildBankerCoachPacket({ roomTitle: "Runway only", artifacts: engine.listArtifacts(unnamedRoom.room.id) });
    expect(unnamed.company).toBe("Selected company");
    expect(runwayCue(unnamed)).toMatch(/^Selected company has 7\.0 months of runway\./);

    // There too, a first figure whose text opens with "Gap:" is not quoted (it was before), and
    // neither is a later row's figure, which may belong to another scenario.
    const scenarioRoom = engine.createRoom({ title: "Runway scenarios", hostName: "Banker" });
    const scenarios = spreadsheetArtifactFromRows({
      fileName: "runway-scenarios.csv", mimeType: "text/csv", size: 70,
      rows: [["runway", "status"], ["Gap: 6 months claimed, burn unknown", "needs source"], ["9 months, needs CFO sign-off", "on track"], ["11 months", "on track"]],
    });
    engine.createArtifact({ roomId: scenarioRoom.room.id, kind: scenarios.kind, title: scenarios.title, by: banker, seed: scenarios.seed });
    const fromScenarios = buildBankerCoachPacket({ roomTitle: "Runway scenarios", artifacts: engine.listArtifacts(scenarioRoom.room.id) });
    expect(fromScenarios.runwayMilestones.map((milestone) => milestone.status)).toEqual(["gap", "gap", "verified"]);
    expect(runwayCue(fromScenarios)).toBeUndefined();

    // The agent's computed headline starts with the company's name, which may contain "gap" or
    // "unknown"; the cue quotes it, as before.
    for (const company of ["Agape Health", "Singapore MedTech", "Gap Inc.", "Gap-Bridge Bio", "Unknown Worlds"]) {
      const headlineRoom = engine.createRoom({ title: `${company} runway`, hostName: "Banker" });
      researchSheet(headlineRoom.room.id, company);
      const { headline } = computeRunway({ company, cashUsd: 1_500_000, monthlyBurnUsd: 240_000 });
      engine.createArtifact({
        roomId: headlineRoom.room.id, kind: "sheet", title: "Runway / milestones", by: banker,
        seed: [{ id: "r1__company", value: company }, { id: "r1__runway", value: headline }],
      });
      const fromHeadline = buildBankerCoachPacket({ roomTitle: `${company} runway`, artifacts: engine.listArtifacts(headlineRoom.room.id) });
      expect(runwayCue(fromHeadline), headline).toBe(`${company} has 6.3 months of runway. Ask for current cash, burn, signed pipeline, and financing timing before advancing.`);
    }
  });

  it("keeps the claim on the packet's company when the agent reports its findings as gaps", async () => {
    const { demo, write, packet } = coachRoom();
    // On a refresh the agent finds a new signal for CardioNova but can no longer support the
    // summary (the product page moved), so it reports the summary as a gap, as its prompt says to.
    await write("write_locked_cell_result", {
      elementId: "rc_cardionova__recent_signal", artifactId: demo.researchId,
      value: "Second hospital pilot announced in November.", status: "complete",
      evidence: [{ kind: "source", label: "CardioNova newsroom", url: "https://cardionova.com/news/pilot", snippet: "Second hospital pilot." }],
      reason: "refresh recent signal",
    });
    // While the summary stands, it is the claim (summary, then recent signal, then milestones).
    expect(packet().claim).toMatch(/^CardioNova has sourced product/);
    await write("write_locked_cell_result", {
      elementId: "rc_cardionova__summary", artifactId: demo.researchId, value: null, status: "gap",
      error: "Product page moved; no current source.", evidence: searchNote("Product page returns 404."), reason: "summary unsupported",
    });

    let coach = packet();
    expect(coach.company).toBe("CardioNova");
    // Not the gap cell as JSON, and not FluxNova's summary (the next row that has one).
    expect(coach.claim).toBe("Second hospital pilot announced in November.");
    expect(coach.cues.find((cue) => cue.id === "cue_talk_track")?.body)
      .toContain("CardioNova: Second hospital pilot announced in November.");

    // The signal is withdrawn too: the claim falls back to CardioNova's own runway milestones.
    await write("write_locked_cell_result", {
      elementId: "rc_cardionova__recent_signal", artifactId: demo.researchId, value: null, status: "gap",
      error: "Newsroom post was retracted.", evidence: searchNote("Pilot post removed."), reason: "signal withdrawn",
    });
    coach = packet();
    expect(coach.company).toBe("CardioNova");
    expect(coach.claim).toBe("HIPAA/security review; hospital reference checks; pricing proof");
    expect(cellDerivedText(coach)).not.toMatch(LEAKED_CELL_JSON);
  });

  it("does not take a named company's claim from free-text notes or from rows that name no company", () => {
    // A banker's room: a call note on FluxNova, a market-notes sheet with no company column, and a
    // research sheet where the agent reported CardioNova's summary as a gap (stored as the result
    // write tool stores it).
    const engine = new RoomEngine();
    const { room, host } = engine.createRoom({ title: "Pipeline review", hostName: "Banker" });
    const by = { kind: "user" as const, id: host.id, name: "Banker" };
    engine.createArtifact({ roomId: room.id, kind: "note", title: "FluxNova call", by, seed: [
      { id: "doc", value: "<p>FluxNova call: closed a $20M Series B; burn is $1.1M per month.</p>" },
    ] });
    engine.createArtifact({ roomId: room.id, kind: "sheet", title: "Market notes", by, seed: [
      { id: "m1__summary", value: "FluxNova closed a $20M Series B; burn is $1.1M per month." },
    ] });
    engine.createArtifact({ roomId: room.id, kind: "sheet", title: "Company research", by, seed: [
      { id: "r1__company", value: "CardioNova" },
      { id: "r1__summary", value: { value: null, status: "gap", error: "Product page moved.", evidence: [{ id: "n1", kind: "manual", label: "Searched the site" }] } },
      { id: "r2__company", value: "FluxNova" },
      { id: "r2__summary", value: "FluxNova automates startup treasury." },
    ] });
    const coach = () => buildBankerCoachPacket({ roomTitle: "Pipeline review", artifacts: engine.listArtifacts(room.id) });
    const PLACEHOLDER = "Diligence packet pending source verification, runway assumptions, and review handoff.";

    // No CardioNova finding: the placeholder, not FluxNova's call note or market-notes row.
    expect(coach()).toMatchObject({ company: "CardioNova", claim: PLACEHOLDER });

    // A note that names CardioNova still is not its claim: a note can name several companies, or
    // one in passing, so nothing ties its text to this company.
    engine.createArtifact({ roomId: room.id, kind: "note", title: "Portfolio sync", by, seed: [
      { id: "doc", value: "<p>Portfolio sync: FluxNova is raising again; CardioNova and Pulley owe updates by Friday.</p>" },
    ] });
    expect(coach().claim).toBe(PLACEHOLDER);

    // The same holds when the company appears only in a runway sheet with no findings at all.
    const runwayOnly = engine.createRoom({ title: "Runway check", hostName: "Banker" });
    const runwayBy = { kind: "user" as const, id: runwayOnly.host.id, name: "Banker" };
    engine.createArtifact({ roomId: runwayOnly.room.id, kind: "sheet", title: "Runway / milestones", by: runwayBy, seed: [
      { id: "rw1__company", value: "CardioNova" },
      { id: "rw1__runway", value: "14.0 months" },
    ] });
    engine.createArtifact({ roomId: runwayOnly.room.id, kind: "note", title: "FluxNova call", by: runwayBy, seed: [
      { id: "doc", value: "<p>FluxNova call: closed a $20M Series B; burn is $1.1M per month.</p>" },
    ] });
    expect(buildBankerCoachPacket({ roomTitle: "Runway check", artifacts: engine.listArtifacts(runwayOnly.room.id) }))
      .toMatchObject({ company: "CardioNova", claim: PLACEHOLDER });
  });

  it("finds the packet company's own rows wherever they sit in the room", () => {
    // A banker's room: a research sheet naming CardioNova (its company cell highlighted, stored as
    // { value, fontColor }) with its summary reported as a gap, and a runway sheet that lists
    // FluxNova, Nova and CardioNova Europe (names that contain, or sit inside, "CardioNova") before
    // CardioNova.
    const engine = new RoomEngine();
    const { room, host } = engine.createRoom({ title: "Pipeline review", hostName: "Banker" });
    const by = { kind: "user" as const, id: host.id, name: "Banker" };
    engine.createArtifact({ roomId: room.id, kind: "sheet", title: "Company research", by, seed: [
      // The first row's name could not be read, and the agent reported it as a gap: it names no company.
      { id: "r0__company", value: { value: null, status: "gap", error: "Name unreadable in the scan.", evidence: [{ id: "n0", kind: "manual", label: "Read the scan" }] } },
      { id: "r1__company", value: { value: "CardioNova", fontColor: "FFC00000" } },
      { id: "r1__summary", value: { value: null, status: "gap", error: "Product page moved.", evidence: [{ id: "n1", kind: "manual", label: "Searched the site" }] } },
    ] });
    engine.createArtifact({ roomId: room.id, kind: "sheet", title: "Runway / milestones", by, seed: [
      { id: "rw1__company", value: "FluxNova" },
      { id: "rw1__milestones", value: "Series C close; treasury launch" },
      { id: "rw3__company", value: "Nova" },
      { id: "rw3__milestones", value: "Seed close; first pilot" },
      { id: "rw4__company", value: "CardioNova Europe" },
      { id: "rw4__milestones", value: "CE marking; first EU hospital" },
      { id: "rw2__company", value: "CardioNova" },
      { id: "rw2__milestones", value: "HIPAA/security review; hospital reference checks" },
    ] });
    const coach = () => buildBankerCoachPacket({ roomTitle: "Pipeline review", artifacts: engine.listArtifacts(room.id) });
    expect(coach()).toMatchObject({ company: "CardioNova", claim: "HIPAA/security review; hospital reference checks" });

    // The banker uploads a research export whose header reads "Company Name", written with a space
    // after each comma (the parser keeps it; names are compared after trimming).
    const csv = "Summary, Company Name\nFluxNova closed a $20M Series B., FluxNova\nCardioNova signed a second hospital system., CardioNova";
    const upload = spreadsheetArtifactFromRows({ fileName: "research-export.csv", mimeType: "text/csv", size: csv.length, rows: parseDelimited(csv, ",") });
    expect(upload.seed.map((cell) => cell.id)).toContain("u2__company_name");
    engine.createArtifact({ roomId: room.id, kind: upload.kind, title: upload.title, by, seed: upload.seed });
    expect(coach()).toMatchObject({ company: "CardioNova", claim: "CardioNova signed a second hospital system." });

    // In a room holding only such an export with a "Company" column, the packet's company is that
    // column's first name, trimmed, and its claim is found.
    const spaced = engine.createRoom({ title: "Upload review", hostName: "Banker" });
    const companyCsv = "Summary, Company\nCardioNova signed a second hospital system., CardioNova\nFluxNova closed a $20M Series B., FluxNova";
    const companyUpload = spreadsheetArtifactFromRows({ fileName: "companies.csv", mimeType: "text/csv", size: companyCsv.length, rows: parseDelimited(companyCsv, ",") });
    engine.createArtifact({
      roomId: spaced.room.id, kind: companyUpload.kind, title: companyUpload.title, by: { kind: "user", id: spaced.host.id, name: "Banker" }, seed: companyUpload.seed,
    });
    expect(buildBankerCoachPacket({ roomTitle: "Upload review", artifacts: engine.listArtifacts(spaced.room.id) }))
      .toMatchObject({ company: "CardioNova", claim: "CardioNova signed a second hospital system." });
  });

  it("still leads with the room's first finding when no sheet names a company", () => {
    // An analyst's own room holds only a findings sheet with no company column (its summary cell
    // highlighted).
    const engine = new RoomEngine();
    const { room, host } = engine.createRoom({ title: "Sector scan", hostName: "Analyst" });
    engine.createArtifact({
      roomId: room.id, kind: "sheet", title: "Findings", by: { kind: "user", id: host.id, name: "Analyst" },
      seed: [
        { id: "f1__summary", value: { value: "Hospital AI budgets moved from pilots to line items in 2026.", fontColor: "FFC00000" } },
        { id: "f1__source", value: "Analyst survey" },
      ],
    });

    const coach = buildBankerCoachPacket({ roomTitle: "Sector scan", artifacts: engine.listArtifacts(room.id) });
    expect(coach.company).toBe("Selected company");
    expect(coach.claim).toBe("Hospital AI budgets moved from pilots to line items in 2026.");

    // A room holding only a call note leads with the note.
    const notes = engine.createRoom({ title: "Call notes", hostName: "Analyst" });
    engine.createArtifact({
      roomId: notes.room.id, kind: "note", title: "Call", by: { kind: "user", id: notes.host.id, name: "Analyst" },
      seed: [{ id: "doc", value: "<p>Two hospital CIOs said AI intake budgets are now recurring.</p>" }],
    });
    expect(buildBankerCoachPacket({ roomTitle: "Call notes", artifacts: engine.listArtifacts(notes.room.id) }).claim)
      .toBe("Two hospital CIOs said AI intake budgets are now recurring.");

    // A room holding only an uploaded export with a "Company Name" header names no packet company
    // (only a `company` column does) and leads with its first finding.
    const exportRoom = engine.createRoom({ title: "Export", hostName: "Analyst" });
    const upload = spreadsheetArtifactFromRows({
      fileName: "research-export.csv", mimeType: "text/csv", size: 120,
      rows: [["Company Name", "Summary"], ["FluxNova", "FluxNova closed a $20M Series B."], ["CardioNova", "CardioNova signed a second hospital system."]],
    });
    engine.createArtifact({
      roomId: exportRoom.room.id, kind: upload.kind, title: upload.title, by: { kind: "user", id: exportRoom.host.id, name: "Analyst" }, seed: upload.seed,
    });
    expect(buildBankerCoachPacket({ roomTitle: "Export", artifacts: engine.listArtifacts(exportRoom.room.id) }))
      .toMatchObject({ company: "Selected company", claim: "FluxNova closed a $20M Series B." });
  });

  it("judges the packet company's readiness on its own evidence, setting aside other companies' verified sources", () => {
    // A banker preparing CardioNova's review works in a portfolio room where the agent researches one
    // company at a time. FluxNova's row is done, with a source behind each finding; CardioNova's is not.
    const engine = new RoomEngine();
    const { room, host } = engine.createRoom({ title: "Portfolio diligence", hostName: "Banker" });
    const banker = { kind: "user" as const, id: host.id, name: "Banker" };
    const sourced = (value: string, label: string, url: string, status: CellPayload["status"] = "complete"): CellPayload => ({
      value, status, confidence: 0.87,
      evidence: [{ id: label, kind: "source", label, url, snippet: value, confidence: 0.88 }],
    });
    const researchId = engine.createArtifact({
      roomId: room.id, kind: "sheet", title: "Company research", by: banker,
      seed: [
        { id: "rc_cardionova__company", value: "CardioNova" },
        { id: "rc_cardionova__summary", value: "CardioNova signed a second hospital system." },
        { id: "rc_fluxnova__company", value: "FluxNova" },
        // Was "running" (a refresh in progress) when a confident source read verified whatever the cell's
        // status; a running cell now reads as needing review, which the next test covers.
        { id: "rc_fluxnova__summary", value: sourced("FluxNova automates startup treasury.", "FluxNova product page", "https://fluxnova.example/product") },
        { id: "rc_fluxnova__funding", value: sourced("Series A, $12M.", "FluxNova funding announcement", "https://fluxnova.example/news") },
        { id: "rc_fluxnova__cash", value: "" },
        { id: "rc_fluxnova__runway", value: "" },
      ],
    }).id;
    let edits = 0;
    const setCell = (elementId: string, value: CellPayload) => engine.applyEdit({
      roomId: room.id, actor: banker,
      op: { opId: `evidence-${++edits}`, artifactId: researchId, elementId, kind: "set", value, baseVersion: engine.getArtifact(researchId)!.elements[elementId].version },
    });
    const packet = () => buildBankerCoachPacket({ roomTitle: "Portfolio diligence", artifacts: engine.listArtifacts(room.id) });
    type Packet = ReturnType<typeof buildBankerCoachPacket>;
    const weakCue = (coach: Packet) => coach.cues.find((cue) => cue.id === "cue_verify_sources")?.body;
    const cueCards = (coach: Packet, cueId: string) => coach.cues.find((cue) => cue.id === cueId)?.evidenceIds
      .map((id) => coach.evidenceCards.find((card) => card.id === id)?.targetElementId ?? coach.evidenceCards.find((card) => card.id === id)?.label);
    const KEEP_REVIEW_ONLY = "Keep the claim review-only until a public source, upload row, or source page backs it.";
    const WEAK_QUESTION = "Which weak evidence cards can be tied to a source artifact, upload row, or public source?";

    // FluxNova's verified sources stay in the room's evidence list, where the trace lens finds the proof
    // behind a FluxNova cell, but they say nothing about CardioNova: its packet is not client-ready (it
    // read verified before), and a manual card says CardioNova has no source-backed evidence on its rows.
    // That card opens the sheet holding CardioNova's row, where a source has to go ("Request source
    // backup"); it names no cell, so the trace lens never shows it as the proof behind a cell. It comes
    // first, so the trace lens, which lists a sheet's first four cards, shows it when opened on it.
    let coach = packet();
    expect(coach.company).toBe("CardioNova");
    expect(coach.evidenceCards.map((card) => `${card.targetElementId ?? card.label} ${card.status}`))
      .toEqual(["CardioNova evidence manual", "rc_fluxnova__summary verified", "rc_fluxnova__funding verified"]);
    expect(coach.evidenceCards[0]).toMatchObject({
      targetArtifactId: researchId,
      kind: "manual",
      confidence: 0.2,
      quote: "No source-backed evidence on CardioNova's rows yet. Other companies' verified sources do not count for it.",
    });
    expect(coach.readiness).toEqual({ verified: 0, needsReview: 0, manual: 1, estimated: 0, readyForClientUse: false });
    expect(weakCue(coach)).toBe(`CardioNova has 1 weak evidence item(s). ${KEEP_REVIEW_ONLY}`);
    expect(cueCards(coach, "cue_verify_sources")).toEqual(["CardioNova evidence"]);
    expect(coach.reviewUpdate.bullets).toContain("CardioNova has 1 evidence card(s): 0 verified, 1 requiring review.");
    expect(coach.reviewUpdate.openQuestions).toContain(WEAK_QUESTION);
    expect(coach.reviewUpdate.sourceRefs).toEqual(["manual-room-claim"]);

    // The agent researches CardioNova and a press release backs its summary: the packet is
    // client-ready on that source, which the review update lists alone and the talk track opens.
    setCell("rc_cardionova__summary", sourced("CardioNova signed a second hospital system.", "CardioNova press release", "https://cardionova.example/press"));
    coach = packet();
    expect(coach.evidenceCards.map((card) => card.targetElementId)).toEqual(["rc_cardionova__summary", "rc_fluxnova__summary", "rc_fluxnova__funding"]);
    expect(coach.readiness).toEqual({ verified: 1, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true });
    expect(coach.cues.map((cue) => cue.id)).toEqual(["cue_talk_track"]);
    expect(cueCards(coach, "cue_talk_track")).toEqual(["rc_cardionova__summary"]);
    expect(coach.reviewUpdate.bullets).toContain("CardioNova has 1 evidence card(s): 1 verified, 0 requiring review.");
    expect(coach.reviewUpdate.openQuestions).not.toContain(WEAK_QUESTION);
    expect(coach.reviewUpdate.sourceRefs).toEqual(["https://cardionova.example/press"]);

    // Only another company's verified card is set aside, one source at a time. FluxNova's cash figure has
    // a verified statement and the agent's search notes: the statement is set aside, the notes are a
    // manual item, and like a card that needs review that counts wherever it sits, as before: a row
    // naming the company differently ("CardioNova Inc.") may be this company, and setting its
    // unconfirmed figure aside would turn the packet client-ready.
    setCell("rc_fluxnova__cash", {
      value: "$9M cash", status: "complete", confidence: 0.87,
      evidence: [
        { id: "flux-cash-statement", kind: "source", label: "FluxNova statement", url: "https://fluxnova.example/statement", confidence: 0.88 },
        { id: "flux-cash-note", kind: "manual", label: "Searched the company site and deck", snippet: "Deck says $9M cash; no statement found." },
      ],
    });
    coach = packet();
    expect(coach.readiness).toEqual({ verified: 1, needsReview: 0, manual: 1, estimated: 0, readyForClientUse: false });
    expect(coach.reviewUpdate.bullets).toContain("CardioNova has 2 evidence card(s): 1 verified, 1 requiring review.");
    expect(coach.cues.find((cue) => cue.id === "cue_verify_sources")?.evidenceIds
      .map((id) => coach.evidenceCards.find((card) => card.id === id)?.label)).toEqual(["Searched the company site and deck"]);

    // A recheck flags FluxNova's funding source for review: it counts too.
    setCell("rc_fluxnova__funding", sourced("Series A, $12M.", "FluxNova funding announcement", "https://fluxnova.example/news", "needs_review"));
    coach = packet();
    expect(coach.readiness).toEqual({ verified: 1, needsReview: 1, manual: 1, estimated: 0, readyForClientUse: false });
    expect(weakCue(coach)).toBe(`CardioNova has 2 weak evidence item(s). ${KEEP_REVIEW_ONLY}`);
    expect(coach.cues.find((cue) => cue.id === "cue_verify_sources")?.evidenceIds
      .map((id) => coach.evidenceCards.find((card) => card.id === id)?.label))
      .toEqual(["FluxNova funding announcement", "Searched the company site and deck"]);

    // So does a FluxNova figure the agent reported as failed, even with a confident source.
    setCell("rc_fluxnova__runway", sourced("7 months", "FluxNova runway model", "https://fluxnova.example/runway", "failed"));
    coach = packet();
    expect(coach.readiness).toEqual({ verified: 1, needsReview: 2, manual: 1, estimated: 0, readyForClientUse: false });

    // Evidence that names no company is the room's and counts, as before, verified or not: a market-notes
    // sheet with no company column, and a research row whose company cell is still blank.
    const marketRoom = engine.createRoom({ title: "Hospital AI", hostName: "Banker" });
    const marketBy = { kind: "user" as const, id: marketRoom.host.id, name: "Banker" };
    engine.createArtifact({ roomId: marketRoom.room.id, kind: "sheet", title: "Market notes", by: marketBy, seed: [
      { id: "m1__summary", value: sourced("Hospital AI budgets moved to line items.", "Analyst survey", "https://survey.example/2026") },
    ] });
    engine.createArtifact({ roomId: marketRoom.room.id, kind: "sheet", title: "Company research", by: marketBy, seed: [
      { id: "rc_unnamed__company", value: "" },
      { id: "rc_unnamed__summary", value: sourced("A hospital intake vendor raised a seed round.", "Trade press", "https://trade.example/seed", "needs_review") },
      { id: "rc_cardionova__company", value: "CardioNova" },
      { id: "rc_cardionova__summary", value: sourced("CardioNova signed a second hospital system.", "CardioNova press release", "https://cardionova.example/press") },
    ] });
    const market = buildBankerCoachPacket({ roomTitle: "Hospital AI", artifacts: engine.listArtifacts(marketRoom.room.id) });
    expect(market.company).toBe("CardioNova");
    expect(market.readiness).toEqual({ verified: 2, needsReview: 1, manual: 0, estimated: 0, readyForClientUse: false });
    expect(weakCue(market)).toBe(`CardioNova has 1 weak evidence item(s). ${KEEP_REVIEW_ONLY}`);

    // The cards that count are read first, in room order. A lender file names the company differently
    // ("CardioNova Inc.") and its cash figure needs review (its one source is less sure than the cell);
    // a peer's verified source follows; then a filings sheet holds eleven sources on CardioNova's own
    // row, more than the limit of ten cards, the ninth figure with two of them. The lender's figure was
    // among the room's first ten cards and still counts, so the packet stays in review; the peer's
    // source, which says nothing about CardioNova, gives way to CardioNova's own, and the list stops at
    // ten cards inside the two-source cell. Reading CardioNova's own cells first would have pushed the
    // lender's figure out and made the packet client-ready.
    const lenderRoom = engine.createRoom({ title: "Credit file", hostName: "Banker" });
    const lenderBy = { kind: "user" as const, id: lenderRoom.host.id, name: "Banker" };
    engine.createArtifact({ roomId: lenderRoom.room.id, kind: "sheet", title: "Company research", by: lenderBy, seed: [
      { id: "rc_cardionova__company", value: "CardioNova" },
      { id: "rc_cardionova__summary", value: "CardioNova signed a second hospital system." },
    ] });
    engine.createArtifact({ roomId: lenderRoom.room.id, kind: "sheet", title: "Lender file", by: lenderBy, seed: [
      { id: "l1__company", value: "CardioNova Inc." },
      { id: "l1__cash", value: { value: "$1.5M cash", status: "complete", confidence: 0.87, evidence: [{ id: "lender", kind: "source", label: "Lender statement", url: "https://lender.example/statement", confidence: 0.6 }] } },
      { id: "p1__company", value: "FluxNova" },
      { id: "p1__cash", value: sourced("$9M cash", "FluxNova statement", "https://fluxnova.example/statement") },
    ] });
    const filings = Array.from({ length: 10 }, (_, i) => `f1__item_${i + 1}`);
    const filed = (i: number): CellPayload => {
      const cell = sourced(`Filed figure ${i + 1}`, `CardioNova filing ${i + 1}`, `https://cardionova.example/filing-${i + 1}`);
      return i !== 8 ? cell : { ...cell, evidence: [...cell.evidence!, { id: "registry", kind: "source", label: "Registry copy", url: "https://registry.example/cardionova", confidence: 0.88 }] };
    };
    engine.createArtifact({ roomId: lenderRoom.room.id, kind: "sheet", title: "Filings", by: lenderBy, seed: [
      { id: "f1__company", value: "CardioNova" },
      ...filings.map((id, i) => ({ id, value: filed(i) })),
    ] });
    const lender = buildBankerCoachPacket({ roomTitle: "Credit file", artifacts: engine.listArtifacts(lenderRoom.room.id) });
    expect(lender.evidenceCards.map((card) => card.targetElementId)).toEqual(["l1__cash", ...filings.slice(0, 9)]);
    expect(lender.readiness).toEqual({ verified: 9, needsReview: 1, manual: 0, estimated: 0, readyForClientUse: false });
    expect(weakCue(lender)).toBe(`CardioNova has 1 weak evidence item(s). ${KEEP_REVIEW_ONLY}`);
    expect(cueCards(lender, "cue_verify_sources")).toEqual(["l1__cash"]);

    // A runway export uploaded beside a research sheet naming CardioNova lists FluxNova, CardioNova
    // Europe, Nova and Pulley before CardioNova, under a "Company Name" header that is not the first
    // column (so each name is stored with the leading space the CSV has). Every uploaded cell carries its
    // file row as evidence: fifteen cells against a limit of ten cards, which other companies' rows
    // filled before, leaving CardioNova's out. Its own three cells count and are read first; other
    // companies' verified cells fill what is left. Names are compared exactly after trimming, so
    // CardioNova Europe and Nova are other companies.
    const exportRoom = engine.createRoom({ title: "Runway export", hostName: "Banker" });
    const exportBy = { kind: "user" as const, id: exportRoom.host.id, name: "Banker" };
    engine.createArtifact({ roomId: exportRoom.room.id, kind: "sheet", title: "Company research", by: exportBy, seed: [
      { id: "rc_cardionova__company", value: "CardioNova" },
      { id: "rc_cardionova__summary", value: "CardioNova signed a second hospital system." },
    ] });
    const runwayExport = parseDelimited("Runway, Company Name, Status\n7 months, FluxNova, on track\n5 months, CardioNova Europe, on track\n9 months, Nova, on track\n16 months, Pulley, on track\n15 months, CardioNova, on track", ",");
    const exported = spreadsheetArtifactFromRows({ fileName: "runway-export.csv", mimeType: "text/csv", size: 140, rows: runwayExport });
    expect(exported.seed.find((cell) => cell.id === "u5__company_name")?.value).toMatchObject({ value: " CardioNova" });
    engine.createArtifact({ roomId: exportRoom.room.id, kind: exported.kind, title: exported.title, by: exportBy, seed: exported.seed });
    const fromExport = buildBankerCoachPacket({ roomTitle: "Runway export", artifacts: engine.listArtifacts(exportRoom.room.id) });
    expect(fromExport.evidenceCards.map((card) => card.targetElementId)).toEqual([
      "u1__runway", "u1__company_name", "u1__status", "u2__runway", "u2__company_name", "u2__status", "u3__runway",
      "u5__runway", "u5__company_name", "u5__status",
    ]);
    expect(fromExport.readiness).toEqual({ verified: 3, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true });
    expect(fromExport.reviewUpdate.bullets).toContain("CardioNova has 3 evidence card(s): 3 verified, 0 requiring review.");
    expect(fromExport.reviewUpdate.sourceRefs).toEqual(["runway-export.csv", "runway-export.csv", "runway-export.csv"]);

    // With no `company` column anywhere the packet names no company: the first ten cards count, as before.
    const unnamedRoom = engine.createRoom({ title: "Runway only", hostName: "Banker" });
    engine.createArtifact({ roomId: unnamedRoom.room.id, kind: exported.kind, title: exported.title, by: { kind: "user", id: unnamedRoom.host.id, name: "Banker" }, seed: exported.seed });
    const unnamed = buildBankerCoachPacket({ roomTitle: "Runway only", artifacts: engine.listArtifacts(unnamedRoom.room.id) });
    expect(unnamed.company).toBe("Selected company");
    expect(unnamed.evidenceCards.map((card) => card.targetElementId).at(-1)).toBe("u4__runway");
    expect(unnamed.readiness).toEqual({ verified: 10, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true });

    // In a room with the Agent wiki, the wiki card names no company and counts, as a manual item to
    // review, as before; so when every sourced card is another company's, no stand-in card is added.
    // Here FluxNova's profile cell carries nine verified sources.
    const wikiRoom = engine.createRoom({ title: "Wiki room", hostName: "Banker" });
    const wikiBy = { kind: "user" as const, id: wikiRoom.host.id, name: "Banker" };
    const wikiNote = (roomId: string, by: typeof wikiBy) => engine.createArtifact({ roomId, kind: "note", title: "Agent wiki", by, seed: [{ id: "doc", value: "Portfolio notes kept by the agent." }] }).id;
    const wikiId = wikiNote(wikiRoom.room.id, wikiBy);
    const fluxFacts = Array.from({ length: 9 }, (_, i) => `FluxNova source ${i + 1}`);
    const cites = (value: string, label: string, sourceArtifactId: string): CellPayload => ({
      value, status: "complete", confidence: 0.87, evidence: [{ id: label, kind: "source", label, sourceArtifactId, confidence: 0.88 }],
    });
    engine.createArtifact({ roomId: wikiRoom.room.id, kind: "sheet", title: "Company research", by: wikiBy, seed: [
      { id: "rc_cardionova__company", value: "CardioNova" },
      { id: "rc_fluxnova__company", value: "FluxNova" },
      { id: "rc_fluxnova__profile", value: { value: "FluxNova automates startup treasury.", status: "complete", confidence: 0.87, evidence: fluxFacts.map((label, i) => ({ id: label, kind: "source", label, url: `https://fluxnova.example/${i + 1}`, confidence: 0.88 })) } },
    ] });
    const wikiPacket = () => buildBankerCoachPacket({ roomTitle: "Wiki room", artifacts: engine.listArtifacts(wikiRoom.room.id) });
    let wiki = wikiPacket();
    expect(wiki.evidenceCards.map((card) => `${card.label} ${card.status}`)).toEqual([...fluxFacts.map((label) => `${label} verified`), "Agent wiki manual"]);
    expect(wiki.readiness).toEqual({ verified: 0, needsReview: 0, manual: 1, estimated: 0, readyForClientUse: false });

    // A CardioNova finding further down the room cites the wiki: it is the room's tenth source, though in
    // only its second cell with sources. The wiki card was added because none of the room's first nine
    // sources cites the wiki, and it still is: a citation read from further down must not take away the
    // manual item the packet had.
    engine.createArtifact({ roomId: wikiRoom.room.id, kind: "sheet", title: "Filings", by: wikiBy, seed: [
      { id: "f1__company", value: "CardioNova" },
      { id: "f1__summary", value: cites("CardioNova signed a second hospital system.", "Agent wiki note", wikiId) },
    ] });
    wiki = wikiPacket();
    expect(wiki.evidenceCards.map((card) => `${card.label} ${card.status}`))
      .toEqual([...fluxFacts.slice(0, 8).map((label) => `${label} verified`), "Agent wiki note verified", "Agent wiki manual"]);
    expect(wiki.readiness).toEqual({ verified: 1, needsReview: 0, manual: 1, estimated: 0, readyForClientUse: false });

    // When one of the room's first nine sources is CardioNova's own and cites the wiki, the wiki card is
    // left out, as before: here the ninth, the second source of the eighth fact. A stored figure with no
    // source, read before them, takes no place among the nine.
    const citedRoom = engine.createRoom({ title: "Cited wiki", hostName: "Banker" });
    const citedBy = { kind: "user" as const, id: citedRoom.host.id, name: "Banker" };
    const citedWikiId = wikiNote(citedRoom.room.id, citedBy);
    const cardioFacts = Array.from({ length: 8 }, (_, i) => `CardioNova source ${i + 1}`);
    const fact = (i: number): CellPayload => {
      const cell = sourced(`CardioNova fact ${i + 1}.`, cardioFacts[i], `https://cardionova.example/${i + 1}`);
      return i !== 7 ? cell : { ...cell, evidence: [...cell.evidence!, ...cites("", "Agent wiki note", citedWikiId).evidence!] };
    };
    engine.createArtifact({ roomId: citedRoom.room.id, kind: "sheet", title: "Company research", by: citedBy, seed: [
      { id: "rc_cardionova__company", value: "CardioNova" },
      { id: "rc_cardionova__stage", value: { value: "Series A", status: "complete", confidence: 0.9 } },
      ...cardioFacts.map((_, i) => ({ id: `rc_cardionova__fact_${i + 1}`, value: fact(i) })),
    ] });
    const cited = buildBankerCoachPacket({ roomTitle: "Cited wiki", artifacts: engine.listArtifacts(citedRoom.room.id) });
    expect(cited.evidenceCards.map((card) => `${card.label} ${card.status}`)).toEqual([...cardioFacts.map((label) => `${label} verified`), "Agent wiki note verified"]);
    expect(cited.readiness).toEqual({ verified: 9, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true });

    // Another company's verified source citing the wiki among the first nine is set aside, and no longer
    // takes the wiki card away from CardioNova (it did before, and the packet read client-ready): the
    // packet reads as it would without FluxNova's row. A source citing another note in the room, here
    // CardioNova's deal memo, is not a citation of the wiki. Once FluxNova's source is flagged for review it
    // counts, like any weak card, and takes the wiki card's place as before.
    const peerWiki = (fluxStatus: CellPayload["status"]) => {
      const peerRoom = engine.createRoom({ title: "Peer wiki", hostName: "Banker" });
      const peerBy = { kind: "user" as const, id: peerRoom.host.id, name: "Banker" };
      const peerWikiId = wikiNote(peerRoom.room.id, peerBy);
      const peerMemoId = engine.createArtifact({ roomId: peerRoom.room.id, kind: "note", title: "Deal memo", by: peerBy, seed: [{ id: "doc", value: "CardioNova first look." }] }).id;
      engine.createArtifact({ roomId: peerRoom.room.id, kind: "sheet", title: "Company research", by: peerBy, seed: [
        { id: "rc_cardionova__company", value: "CardioNova" },
        { id: "rc_cardionova__summary", value: cites("CardioNova signed a second hospital system.", "Deal memo excerpt", peerMemoId) },
        { id: "rc_fluxnova__company", value: "FluxNova" },
        { id: "rc_fluxnova__summary", value: { ...cites("FluxNova automates startup treasury.", "Agent wiki note on FluxNova", peerWikiId), status: fluxStatus } },
      ] });
      return buildBankerCoachPacket({ roomTitle: "Peer wiki", artifacts: engine.listArtifacts(peerRoom.room.id) });
    };
    let peer = peerWiki("complete");
    expect(peer.evidenceCards.map((card) => `${card.label} ${card.status}`))
      .toEqual(["Deal memo excerpt verified", "Agent wiki note on FluxNova verified", "Agent wiki manual"]);
    expect(peer.readiness).toEqual({ verified: 1, needsReview: 0, manual: 1, estimated: 0, readyForClientUse: false });
    peer = peerWiki("needs_review");
    expect(peer.evidenceCards.map((card) => `${card.label} ${card.status}`))
      .toEqual(["Deal memo excerpt verified", "Agent wiki note on FluxNova needs_review"]);
    expect(peer.readiness).toEqual({ verified: 1, needsReview: 1, manual: 0, estimated: 0, readyForClientUse: false });

    // A room with no evidence yet: its artifacts' manual cards stand in and count, as before, with no
    // "CardioNova evidence" card, since no other company is there. Once a peer's verified source lands
    // on another sheet, the stand-in appears and opens the sheet holding CardioNova's row, not the
    // pipeline sheet before it, whose company cell is still blank.
    const memoRoom = engine.createRoom({ title: "Deal memo", hostName: "Banker" });
    const memoBy = { kind: "user" as const, id: memoRoom.host.id, name: "Banker" };
    engine.createArtifact({ roomId: memoRoom.room.id, kind: "note", title: "Deal memo", by: memoBy, seed: [{ id: "doc", value: "CardioNova first look." }] });
    engine.createArtifact({ roomId: memoRoom.room.id, kind: "sheet", title: "Pipeline", by: memoBy, seed: [
      { id: "p1__company", value: "" },
      { id: "p1__stage", value: "Sourcing" },
    ] });
    const memoResearchId = engine.createArtifact({ roomId: memoRoom.room.id, kind: "sheet", title: "Company research", by: memoBy, seed: [
      { id: "rc_cardionova__company", value: "CardioNova" },
      { id: "rc_cardionova__summary", value: "CardioNova signed a second hospital system." },
    ] }).id;
    const memoPacket = () => buildBankerCoachPacket({ roomTitle: "Deal memo", artifacts: engine.listArtifacts(memoRoom.room.id) });
    let memo = memoPacket();
    expect(memo.evidenceCards.map((card) => `${card.label} ${card.status}`)).toEqual(["Deal memo manual", "Pipeline manual", "Company research manual"]);
    expect(memo.readiness).toEqual({ verified: 0, needsReview: 0, manual: 3, estimated: 0, readyForClientUse: false });
    expect(memo.reviewUpdate.bullets).toContain("CardioNova has 3 evidence card(s): 0 verified, 3 requiring review.");
    engine.createArtifact({ roomId: memoRoom.room.id, kind: "sheet", title: "Peer comps", by: memoBy, seed: [
      { id: "rc_fluxnova__company", value: "FluxNova" },
      { id: "rc_fluxnova__summary", value: sourced("FluxNova automates startup treasury.", "FluxNova product page", "https://fluxnova.example/product") },
    ] });
    memo = memoPacket();
    expect(memo.evidenceCards.map((card) => `${card.label} ${card.status}`)).toEqual(["CardioNova evidence manual", "FluxNova product page verified"]);
    expect(memo.evidenceCards[0]?.targetArtifactId).toBe(memoResearchId);

    // An empty room still reads one manual item to review.
    const empty = buildBankerCoachPacket({ roomTitle: "Empty", artifacts: [] });
    expect(empty.evidenceCards.map((card) => card.label)).toEqual(["Room evidence"]);
    expect(empty.readiness).toEqual({ verified: 0, needsReview: 0, manual: 1, estimated: 0, readyForClientUse: false });
    expect(empty.reviewUpdate.bullets).toContain("Selected company has 1 evidence card(s): 0 verified, 1 requiring review.");

    // The demo room reads as before: CardioNova's nine sources are its own, and the room's Agent wiki
    // card, which names no company, still counts as a manual item to review.
    const demo = coachRoom().packet();
    expect(demo.evidenceCards.at(-1)).toMatchObject({ label: "Agent wiki", status: "manual" });
    expect(demo.readiness).toEqual({ verified: 9, needsReview: 0, manual: 1, estimated: 0, readyForClientUse: false });
    expect(weakCue(demo)).toBe(`CardioNova has 1 weak evidence item(s). ${KEEP_REVIEW_ONLY}`);
  });

  it("reads a cell the agent is still refreshing, or one reporting an error, as needing review even with a confident source", async () => {
    // A banker preparing CardioNova's partner review asks the agent to refresh CardioNova's figures. The
    // agent marks a cell running while it works, keeping the figure it is replacing and its source, and a
    // refresh can end with an error. Until the cell settles, the packet must not read client-ready on it.
    const engine = new RoomEngine();
    const { room, host } = engine.createRoom({ title: "Partner review", hostName: "Banker" });
    const banker = { kind: "user" as const, id: host.id, name: "Banker" };
    const sourced = (value: string, label: string, url: string): CellPayload => ({
      value, status: "complete", confidence: 0.87,
      evidence: [{ id: label, kind: "source", label, url, snippet: value, confidence: 0.88 }],
    });
    const settled: Record<string, CellPayload> = {
      rc_cardionova__summary: sourced("CardioNova signed a second hospital system.", "CardioNova press release", "https://cardionova.example/press"),
      rc_cardionova__cash: sourced("$1.5M cash", "CardioNova deck p.12", "https://cardionova.example/deck"),
      rc_cardionova__funding: sourced("Seed, $4M.", "CardioNova funding announcement", "https://cardionova.example/news"),
      rc_fluxnova__summary: sourced("FluxNova automates startup treasury.", "FluxNova product page", "https://fluxnova.example/product"),
    };
    const researchId = engine.createArtifact({
      roomId: room.id, kind: "sheet", title: "Company research", by: banker,
      seed: [
        { id: "rc_cardionova__company", value: "CardioNova" },
        { id: "rc_cardionova__status", value: "" },
        { id: "rc_cardionova__summary", value: settled.rc_cardionova__summary },
        { id: "rc_cardionova__cash", value: settled.rc_cardionova__cash },
        { id: "rc_cardionova__funding", value: settled.rc_cardionova__funding },
        { id: "rc_fluxnova__company", value: "FluxNova" },
        { id: "rc_fluxnova__summary", value: settled.rc_fluxnova__summary },
        { id: "rc_fluxnova__cash", value: "" },
      ],
    }).id;
    let edits = 0;
    const setCell = (elementId: string, value: CellPayload) => engine.applyEdit({
      roomId: room.id, actor: banker,
      op: { opId: `refresh-${++edits}`, artifactId: researchId, elementId, kind: "set", value, baseVersion: engine.getArtifact(researchId)!.elements[elementId].version },
    });
    const packet = () => buildBankerCoachPacket({ roomTitle: "Partner review", artifacts: engine.listArtifacts(room.id) });
    const statusOf = (coach: ReturnType<typeof buildBankerCoachPacket>, elementId: string) =>
      coach.evidenceCards.find((card) => card.targetElementId === elementId)?.status;
    const READY = { verified: 3, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true };
    const CASH_UNSETTLED = { verified: 2, needsReview: 1, manual: 0, estimated: 0, readyForClientUse: false };
    const WEAK_QUESTION = "Which weak evidence cards can be tied to a source artifact, upload row, or public source?";

    // Before any refresh: client-ready on CardioNova's three sources (FluxNova's page is set aside).
    let coach = packet();
    expect(coach.readiness).toEqual(READY);

    // The agent starts refreshing the cash figure, keeping "$1.5M cash" and citing the deck. The card
    // asks for review, the packet is not client-ready, and the coach says to verify before partner use.
    setCell("rc_cardionova__cash", { ...settled.rc_cardionova__cash, status: "running" });
    coach = packet();
    expect(statusOf(coach, "rc_cardionova__cash")).toBe("needs_review");
    expect(coach.readiness).toEqual(CASH_UNSETTLED);
    expect(coach.cues.find((cue) => cue.id === "cue_verify_sources")?.evidenceIds
      .map((id) => coach.evidenceCards.find((card) => card.id === id)?.label)).toEqual(["CardioNova deck p.12"]);
    expect(coach.reviewUpdate.bullets).toContain("CardioNova has 3 evidence card(s): 2 verified, 1 requiring review.");
    expect(coach.reviewUpdate.openQuestions).toContain(WEAK_QUESTION);

    // Each way a refresh can stay unsettled (still running, or an error under any status) reads the same,
    // whatever evidence the cell cites.
    const unsettled: Array<[string, CellPayload]> = [
      ["timed out while running", { ...settled.rc_cardionova__cash, status: "running", error: "Refresh timed out." }],
      ["marked complete with an error", { ...settled.rc_cardionova__cash, error: "Deck page could not be re-read." }],
      ["an error with no status", { ...settled.rc_cardionova__cash, status: undefined, error: "Source fetch failed." }],
      ["stored empty with an error", { ...settled.rc_cardionova__cash, status: "empty", error: "Source fetch failed." }],
      ["running with no figure yet", { ...settled.rc_cardionova__cash, value: null, status: "running" }],
      ["running, a computed figure", {
        ...settled.rc_cardionova__cash, status: "running",
        evidence: [{ id: "cash-calc", kind: "computed", label: "Cash from the deck's ledger", confidence: 0.9 }],
      }],
      ["running, citing a source sealed with a fetch receipt", {
        ...settled.rc_cardionova__cash, status: "running",
        evidence: [{ ...settled.rc_cardionova__cash.evidence![0]!, verifiedAt: 1_765_000_000_000, contentDigest: "a".repeat(64) }],
      }],
      ["running, citing an uploaded deck", {
        ...settled.rc_cardionova__cash, status: "running",
        evidence: [{ id: "deck-row", kind: "upload", label: "CardioNova deck p.12", sheetName: "Deck", row: 12, column: "B", confidence: 1 }],
      }],
    ];
    for (const [how, payload] of unsettled) {
      setCell("rc_cardionova__cash", payload);
      expect(packet().readiness, how).toEqual(CASH_UNSETTLED);
    }

    // The refresh settles: client-ready again. An empty error field reports no error.
    setCell("rc_cardionova__cash", { ...settled.rc_cardionova__cash, error: "" });
    expect(packet().readiness).toEqual(READY);

    // Whichever of CardioNova's cells is being refreshed, the packet waits for it.
    for (const elementId of ["rc_cardionova__summary", "rc_cardionova__cash", "rc_cardionova__funding"]) {
      setCell(elementId, { ...settled[elementId], status: "running" });
      expect(packet().readiness, elementId).toEqual({ verified: 2, needsReview: 1, manual: 0, estimated: 0, readyForClientUse: false });
      setCell(elementId, settled[elementId]);
      expect(packet().readiness, elementId).toEqual(READY);
    }

    // The agent's marker on the row, written with its own note, stays a manual item to review; written
    // with a source, it needs review. Either way the packet is not client-ready while the row is refreshed.
    setCell("rc_cardionova__status", { value: "Refreshing", status: "running", evidence: searchNote("Agent started research.") as CellPayload["evidence"] });
    expect(packet().readiness).toEqual({ verified: 3, needsReview: 0, manual: 1, estimated: 0, readyForClientUse: false });
    setCell("rc_cardionova__status", { ...sourced("Refreshing", "CardioNova site", "https://cardionova.example"), status: "running" });
    expect(packet().readiness).toEqual({ verified: 3, needsReview: 1, manual: 0, estimated: 0, readyForClientUse: false });
    setCell("rc_cardionova__status", { ...sourced("Refreshed", "CardioNova site", "https://cardionova.example") });
    expect(packet().readiness).toEqual({ verified: 4, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true });

    // FluxNova's row being refreshed, or reporting an error, counts for CardioNova, like any FluxNova card
    // that needs review: a row naming the company differently may be this company. Once FluxNova's refresh
    // settles it is set aside.
    setCell("rc_fluxnova__summary", { ...settled.rc_fluxnova__summary, status: "running" });
    coach = packet();
    expect(statusOf(coach, "rc_fluxnova__summary")).toBe("needs_review");
    expect(coach.readiness).toEqual({ verified: 4, needsReview: 1, manual: 0, estimated: 0, readyForClientUse: false });
    setCell("rc_fluxnova__summary", { ...settled.rc_fluxnova__summary, error: "Product page could not be re-read." });
    expect(packet().readiness).toEqual({ verified: 4, needsReview: 1, manual: 0, estimated: 0, readyForClientUse: false });
    setCell("rc_fluxnova__summary", settled.rc_fluxnova__summary);
    expect(packet().readiness).toEqual({ verified: 4, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true });
    // A settled FluxNova cell is set aside whatever else its status says: here a blank cash cell from an
    // uploaded file, which the upload stores as "empty" with its file row as evidence.
    setCell("rc_fluxnova__cash", {
      value: "", status: "empty", confidence: 1,
      evidence: [{ id: "flux-cash-row", kind: "upload", label: "portfolio.csv", sheetName: "portfolio", row: 3, column: "C", confidence: 1 }],
    });
    coach = packet();
    expect(statusOf(coach, "rc_fluxnova__cash")).toBe("verified");
    expect(coach.readiness).toEqual({ verified: 4, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true });

    // A blank cell in an uploaded file is stored as "empty", not running: an upload with a blank cell is
    // still client-ready on its rows.
    const uploadRoom = engine.createRoom({ title: "Upload", hostName: "Banker" });
    const upload = spreadsheetArtifactFromRows({
      fileName: "cardionova-financials.csv", mimeType: "text/csv", size: 80,
      rows: [["Metric", "Value"], ["Cash", "$1.5M"], ["Burn", ""]],
    });
    engine.createArtifact({
      roomId: uploadRoom.room.id, kind: upload.kind, title: upload.title, by: { kind: "user", id: uploadRoom.host.id, name: "Banker" }, seed: upload.seed,
    });
    const uploaded = buildBankerCoachPacket({ roomTitle: "Upload", artifacts: engine.listArtifacts(uploadRoom.room.id) });
    expect(engine.getArtifact(uploaded.evidenceCards[3]!.targetArtifactId!)!.elements["u2__value"].value).toMatchObject({ status: "empty" });
    expect(statusOf(uploaded, "u2__value")).toBe("verified");
    expect(uploaded.readiness).toEqual({ verified: 4, needsReview: 0, manual: 0, estimated: 0, readyForClientUse: true });

    // Through the agent's own write tool, in the demo room: a refresh of CardioNova's summary that the
    // agent marks running, citing the product page with high confidence, is stored as running and its
    // card needs review.
    const { engine: demoEngine, demo, write, packet: demoPacket } = coachRoom();
    await write("write_locked_cell_result", {
      elementId: "rc_cardionova__summary", artifactId: demo.researchId,
      value: "CardioNova automates hospital intake triage.", status: "running",
      evidence: [{ kind: "source", label: "CardioNova product page", url: "https://cardionova.example/product", snippet: "AI triage for hospital intake.", confidence: 0.9 }],
      reason: "refresh summary",
    });
    expect(demoEngine.getArtifact(demo.researchId)!.elements["rc_cardionova__summary"].value).toMatchObject({ status: "running" });
    expect(statusOf(demoPacket(), "rc_cardionova__summary")).toBe("needs_review");
  });
});
