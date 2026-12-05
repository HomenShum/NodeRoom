// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import { hashToken } from "../convex/lib";

const modules = import.meta.glob("../convex/**/*.ts");
delete (modules as Record<string, unknown>)["../convex/agent.ts"];
delete (modules as Record<string, unknown>)["../convex/agentJobRunner.ts"];
delete (modules as Record<string, unknown>)["../convex/agentWorkflows.ts"];
delete (modules as Record<string, unknown>)["../convex/embeddingRunner.ts"];

const CELL = "r_ni__variance";
const HOST_TOKEN = "host-token-semantic-rebase-0123456789";
const MEMBER_TOKEN = "member-token-semantic-rebase-0123456789";
const AGENT = { kind: "agent" as const, id: "agent_room", name: "Room NodeAgent", scope: "public" as const };

describe("Convex semantic rebase write path", () => {
  it("keeps a stale approved proposal pending when final CAS rejects it", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t, { autoAllow: false });

    const proposed = await t.mutation(internal.artifacts.applyAgentCellEdit, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: CELL,
      value: "+22.4%",
      baseVersion: 1,
      actor: AGENT,
    });
    expect(proposed).toMatchObject({ ok: false, reason: "pending_approval" });
    if (proposed.ok || proposed.reason !== "pending_approval" || !proposed.proposalId) throw new Error("expected pending proposal");

    const human = await t.mutation(api.artifacts.applyCellEdit, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: CELL,
      value: "+19.0%",
      baseVersion: 1,
      proof: s.hostProof,
    });
    expect(human).toMatchObject({ ok: true, version: 2 });

    const approved = await t.mutation(api.artifacts.resolveProposal, {
      proposalId: proposed.proposalId,
      approve: true,
      requester: s.hostProof,
    });
    expect(approved).toMatchObject({ ok: false, reason: "conflict", expected: 1, actual: 2 });

    const pending = await t.query(api.artifacts.listProposals, { roomId: s.roomId, requester: s.hostProof });
    expect(pending.map((proposal) => proposal.id)).toContain(String(proposed.proposalId));
    const el = await readElement(t, s.artifactId);
    expect(el?.value).toBe("+19.0%");
  });

  it("blocks an agent formula-to-scalar overwrite before proposal creation", async () => {
    const formulaValue = { value: 42, formula: "=SUM(D2:D4)", status: "complete" };
    const t = convexTest(schema, modules);
    const s = await seedRoom(t, { seedValue: formulaValue });

    const scalar = await t.mutation(internal.artifacts.applyAgentCellEdit, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: CELL,
      value: 99,
      baseVersion: 1,
      actor: AGENT,
    });
    expect(scalar).toMatchObject({ ok: false, reason: "formula_protected" });
    const el = await readElement(t, s.artifactId);
    expect(el?.value).toEqual(formulaValue);
  });

  it("turns a public draft conflict into a semantic review proposal on the current version", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);

    const lock = await t.mutation(internal.locks.proposeLock, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementIds: [CELL],
      holder: s.hostActor,
      sessionId: "host-session",
      reason: "human review",
    });
    expect(lock.ok).toBe(true);
    if (!lock.ok) throw new Error("expected lock");

    await t.mutation(internal.drafts.createDraft, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      author: AGENT,
      blockedByLockId: String(lock.lockId),
      note: "agent blocked draft",
      ops: [{ opId: "agent-draft", artifactId: String(s.artifactId), elementId: CELL, kind: "set", value: "+22.4%", baseVersion: 1 }],
    });
    const human = await t.mutation(api.artifacts.applyCellEdit, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: CELL,
      value: "+19.0%",
      baseVersion: 1,
      proof: s.hostProof,
    });
    expect(human).toMatchObject({ ok: true, version: 2 });

    const released = await t.mutation(internal.locks.releaseLock, { lockId: lock.lockId, actor: s.hostActor });
    expect(released.ok).toBe(true);
    expect(released.merged[0]).toMatchObject({ verdict: "needs_review", conflicts: 1 });

    const [proposal] = await t.query(api.artifacts.listProposals, { roomId: s.roomId, requester: s.hostProof });
    expect(proposal.review).toMatchObject({ kind: "semantic_rebase", status: "needs_review" });
    expect(proposal.op).toMatchObject({ elementId: CELL, value: "+22.4%", baseVersion: 2 });
    const el = await readElement(t, s.artifactId);
    expect(el?.value).toBe("+19.0%");
  });

  it("runs the host-only live semantic conflict drill and approves the rebase proposal", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);

    const drilled = await t.mutation(api.drafts.runSemanticConflictDrill, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      requester: s.hostProof,
      elementId: CELL,
      currentValue: "+24%",
      proposedValue: "+19%",
    });
    expect(drilled.ok).toBe(true);
    if (!drilled.ok) throw new Error("expected drill to create semantic review proposal");
    expect(drilled.merged[0]).toMatchObject({ verdict: "needs_review", applied: 0, conflicts: 1 });
    expect(drilled.proposalIds).toHaveLength(1);

    const [proposal] = await t.query(api.artifacts.listProposals, { roomId: s.roomId, requester: s.hostProof });
    expect(proposal.review).toMatchObject({ kind: "semantic_rebase", status: "needs_review", currentVersion: 2 });
    expect(proposal.op).toMatchObject({ elementId: CELL, value: "+19%", baseVersion: 2 });
    expect((await readElement(t, s.artifactId))?.value).toBe("+24%");

    const approved = await t.mutation(api.artifacts.resolveProposal, {
      proposalId: proposal.id as never,
      approve: true,
      requester: s.hostProof,
    });
    expect(approved).toMatchObject({ ok: true });
    expect((await readElement(t, s.artifactId))?.value).toBe("+19%");
    const pending = await t.query(api.artifacts.listProposals, { roomId: s.roomId, requester: s.hostProof });
    expect(pending).toHaveLength(0);
  });

  it("launches server-owned agent intent, then routes the stale final patch to review", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t, { autoAllow: false });

    const launched = await t.mutation(api.artifacts.startAgentIntentConflictProof, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      requester: s.hostProof,
      elementId: CELL,
      proposedValue: "+19% agent",
    });
    expect(launched).toMatchObject({ ok: true, elementId: CELL, baseVersion: 1 });

    const presence = await t.query(api.presence.listForArtifact, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      requester: s.hostProof,
    });
    expect(presence).toContainEqual(expect.objectContaining({
      targetKind: "cell",
      targetId: CELL,
      mode: "agent_intent",
      label: "NodeAgent planning",
    }));

    const human = await t.mutation(api.artifacts.applyCellEdit, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: CELL,
      value: "+24% human",
      baseVersion: 1,
      proof: s.hostProof,
    });
    expect(human).toMatchObject({ ok: true, version: 2 });

    const committed = await t.mutation(internal.artifacts.commitAgentIntentConflictProof, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: CELL,
      value: "+19% agent",
      baseVersion: launched.baseVersion,
      actor: AGENT,
    });
    expect(committed).toMatchObject({ ok: false, reason: "conflict", expected: 1, actual: 2 });

    const retried = await t.mutation(internal.artifacts.commitAgentIntentConflictProof, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: CELL,
      value: "+19% agent",
      baseVersion: launched.baseVersion,
      actor: AGENT,
    });
    expect(retried).toMatchObject({ ok: false, reason: "conflict", expected: 1, actual: 2 });

    const proposals = await t.query(api.artifacts.listProposals, { roomId: s.roomId, requester: s.hostProof });
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      review: expect.objectContaining({ kind: "semantic_rebase", currentVersion: 2 }),
      op: expect.objectContaining({ elementId: CELL, value: "+19% agent", baseVersion: 2 }),
    });
    expect((await readElement(t, s.artifactId))?.value).toBe("+24% human");

    const afterPresence = await t.query(api.presence.listForArtifact, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      requester: s.hostProof,
    });
    expect(afterPresence).toContainEqual(expect.objectContaining({
      targetKind: "cell",
      targetId: CELL,
      mode: "commit_lease",
      label: "NodeAgent checking CAS",
    }));
  });

  it("rejects non-host callers for the live semantic conflict drill", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const memberProof = await addMember(t, s.roomId);

    await expect(t.mutation(api.drafts.runSemanticConflictDrill, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      requester: memberProof,
      elementId: CELL,
      currentValue: "+24%",
      proposedValue: "+19%",
    })).rejects.toThrow("host_required");

    expect((await t.query(api.artifacts.listProposals, { roomId: s.roomId, requester: s.hostProof }))).toHaveLength(0);
    expect((await readElement(t, s.artifactId))?.value).toBe("base");
  });

  it("rejects non-host callers for the server-owned agent intent proof", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const memberProof = await addMember(t, s.roomId);

    await expect(t.mutation(api.artifacts.startAgentIntentConflictProof, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      requester: memberProof,
      elementId: CELL,
      proposedValue: "+19%",
    })).rejects.toThrow("host_required");

    const presence = await t.query(api.presence.listForArtifact, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      requester: s.hostProof,
    });
    expect(presence).toHaveLength(0);
  });

  it("applies approved create and delete proposals with artifact order intact", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t, { autoAllow: false });
    const createdId = "r_new__variance";

    const createProposal = await t.mutation(internal.artifacts.applyAgentCellEdit, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: createdId,
      kind: "create",
      value: "+5.0%",
      baseVersion: 0,
      actor: AGENT,
    });
    expect(createProposal).toMatchObject({ ok: false, reason: "pending_approval" });
    if (createProposal.ok || createProposal.reason !== "pending_approval" || !createProposal.proposalId) throw new Error("expected create proposal");

    const approvedCreate = await t.mutation(api.artifacts.resolveProposal, {
      proposalId: createProposal.proposalId,
      approve: true,
      requester: s.hostProof,
    });
    expect(approvedCreate).toMatchObject({ ok: true, version: 1 });
    expect((await readArtifact(t, s.artifactId))?.order).toContain(createdId);
    expect((await readElement(t, s.artifactId, createdId))?.value).toBe("+5.0%");

    const deleteProposal = await t.mutation(internal.artifacts.applyAgentCellEdit, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementId: CELL,
      kind: "delete",
      value: null,
      baseVersion: 1,
      actor: AGENT,
    });
    expect(deleteProposal).toMatchObject({ ok: false, reason: "pending_approval" });
    if (deleteProposal.ok || deleteProposal.reason !== "pending_approval" || !deleteProposal.proposalId) throw new Error("expected delete proposal");

    const approvedDelete = await t.mutation(api.artifacts.resolveProposal, {
      proposalId: deleteProposal.proposalId,
      approve: true,
      requester: s.hostProof,
    });
    expect(approvedDelete).toMatchObject({ ok: true, version: 1 });
    expect(await readElement(t, s.artifactId)).toBeNull();
    expect((await readArtifact(t, s.artifactId))?.order).not.toContain(CELL);
  });

  it("clean-merges draft create and delete ops with artifact order intact", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const createdId = "r_new__variance";

    const lock = await t.mutation(internal.locks.proposeLock, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementIds: [CELL, createdId],
      holder: s.hostActor,
      sessionId: "host-session",
      reason: "draft clean merge",
    });
    expect(lock.ok).toBe(true);
    if (!lock.ok) throw new Error("expected lock");

    await t.mutation(internal.drafts.createDraft, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      author: AGENT,
      blockedByLockId: String(lock.lockId),
      note: "clean create/delete draft",
      ops: [
        { opId: "draft-create", artifactId: String(s.artifactId), elementId: createdId, kind: "create", value: "+5.0%", baseVersion: 0 },
        { opId: "draft-delete", artifactId: String(s.artifactId), elementId: CELL, kind: "delete", value: null, baseVersion: 1 },
      ],
    });

    const released = await t.mutation(internal.locks.releaseLock, { lockId: lock.lockId, actor: s.hostActor });
    expect(released.ok).toBe(true);
    expect(released.merged[0]).toMatchObject({ verdict: "clean", applied: 2, conflicts: 0 });
    expect(await readElement(t, s.artifactId)).toBeNull();
    expect((await readElement(t, s.artifactId, createdId))?.value).toBe("+5.0%");
    expect((await readArtifact(t, s.artifactId))?.order).toEqual([createdId]);
  });
});

// A "create" is for an id nobody has used. The in-memory engine refuses one for an existing id
// ("duplicate", src/engine/roomEngine.ts). The live engine used to accept it whenever the op's
// baseVersion matched, and replaced the existing value: a person's note could be overwritten by
// someone else's create, an agent's retry, or the approval of a rebased agent proposal.
describe("Convex create never overwrites an existing element", () => {
  async function snapshot(t: ReturnType<typeof convexTest>, artifactId: Awaited<ReturnType<typeof seedRoom>>["artifactId"]) {
    return t.run(async (ctx) => {
      const artifact = await ctx.db.get(artifactId);
      const el = (await ctx.db.query("elements").collect()).find((row) => String(row.artifactId) === String(artifactId) && row.elementId === CELL);
      const versions = (await ctx.db.query("elementVersions").collect()).filter((row) => String(row.artifactId) === String(artifactId));
      return {
        artifactVersion: artifact?.version,
        order: artifact?.order,
        element: el ? { value: el.value, version: el.version, updatedBy: el.updatedBy?.id } : null,
        versionRows: versions.length,
        proposals: (await ctx.db.query("proposals").collect()).length,
        semanticConflicts: (await ctx.db.query("semanticConflicts").collect()).length,
      };
    });
  }

  // Persona: Homen wrote a cell; Dev, another member, sends a create for the same id (a stale
  // client, or two people picking the same id). Homen's value must survive whatever base Dev sends.
  it("refuses another member's create on a person's existing cell at any base version", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const devProof = await addMember(t, s.roomId);
    const before = await snapshot(t, s.artifactId);

    for (const baseVersion of [1, 0]) {
      const created = await t.mutation(api.artifacts.applyCellEdit, {
        roomId: s.roomId,
        artifactId: s.artifactId,
        elementId: CELL,
        kind: "create",
        value: `Dev at base ${baseVersion}`,
        baseVersion,
        proof: devProof,
      });
      expect(created).toEqual({ ok: false, reason: "duplicate" });
    }

    const after = await snapshot(t, s.artifactId);
    expect(after).toEqual(before);
    expect(after.element).toEqual({ value: "base", version: 1, updatedBy: s.hostActor.id });
    expect(after.order).toEqual([CELL]);
  });

  // Persona: a NodeAgent writes with a stale snapshot, gets a conflict, and follows the edit_cell
  // tool's advice to retry at the current version. Neither attempt may replace the human's cell,
  // directly or through a proposal the host might approve without noticing it is a replacement.
  it.each([true, false])("refuses an agent's create and its retry at the current version (autoAllow=%s)", async (autoAllow) => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t, { autoAllow });
    const before = await snapshot(t, s.artifactId);

    for (const baseVersion of [0, 1]) {
      const result = await t.mutation(internal.artifacts.applyAgentCellEdit, {
        roomId: s.roomId,
        artifactId: s.artifactId,
        elementId: CELL,
        kind: "create",
        value: `+5.0% agent at base ${baseVersion}`,
        baseVersion,
        actor: AGENT,
      });
      expect(result).toEqual({ ok: false, reason: "duplicate" });
    }

    const after = await snapshot(t, s.artifactId);
    expect(after).toEqual(before);
    expect(after.proposals).toBe(0);
    expect(after.semanticConflicts).toBe(0);
  });

  // Persona: the host opens the review queue and approves a "create" proposal that was filed
  // before this fix, when a stale agent create was rebased onto the cell's current version.
  // Approving it must not replace the cell; the proposal stays pending so the host can reject it.
  it("refuses to approve a stored create proposal whose element already exists", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t, { autoAllow: false });
    const proposalId = await t.run((ctx) => ctx.db.insert("proposals", {
      roomId: s.roomId,
      artifactId: s.artifactId,
      op: { opId: "legacy-rebased-create", artifactId: String(s.artifactId), elementId: CELL, kind: "create", value: "+5.0% agent", baseVersion: 1 },
      author: AGENT,
      review: { kind: "semantic_rebase", conflictId: "legacy", status: "needs_review", reason: "Stale agent patch rebased to review after committed work changed.", currentVersion: 1, tier: "human_review" },
      status: "pending" as const,
      createdAt: Date.now(),
    }));
    const before = await snapshot(t, s.artifactId);

    const approved = await t.mutation(api.artifacts.resolveProposal, { proposalId, approve: true, requester: s.hostProof });
    expect(approved).toMatchObject({ ok: false, reason: "duplicate" });

    const after = await snapshot(t, s.artifactId);
    expect(after).toEqual(before);
    const pending = await t.query(api.artifacts.listProposals, { roomId: s.roomId, requester: s.hostProof });
    expect(pending.map((proposal) => proposal.id)).toContain(String(proposalId));
    const traces = await t.run((ctx) => ctx.db.query("traces").collect());
    expect(traces.some((trace) => trace.type === "proposal_resolve_failed" && (trace.detail ?? "").includes("duplicate"))).toBe(true);

    const rejected = await t.mutation(api.artifacts.resolveProposal, { proposalId, approve: false, requester: s.hostProof });
    expect(rejected).toMatchObject({ ok: true });
  });

  // Persona: a NodeAgent is blocked by Homen's lock and queues a draft that creates a cell, picking an
  // id Homen already uses. When the lock lifts, the merge must neither replace Homen's cell nor file a
  // proposal whose approval would replace it. A create whose value is already there counts as merged.
  it("refuses a blocked draft's creates on an existing cell when the lock lifts, and files no proposal", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const lock = await t.mutation(internal.locks.proposeLock, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      elementIds: [CELL],
      holder: s.hostActor,
      sessionId: "host-session",
      reason: "human review",
    });
    if (!lock.ok) throw new Error("expected lock");
    await t.mutation(internal.drafts.createDraft, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      author: AGENT,
      blockedByLockId: String(lock.lockId),
      note: "agent blocked draft",
      ops: [
        { opId: "create-at-current", artifactId: String(s.artifactId), elementId: CELL, kind: "create", value: "+5.0% agent", baseVersion: 1 },
        { opId: "create-at-zero", artifactId: String(s.artifactId), elementId: CELL, kind: "create", value: "+6.0% agent", baseVersion: 0 },
        { opId: "create-same-value", artifactId: String(s.artifactId), elementId: CELL, kind: "create", value: "base", baseVersion: 0 },
      ],
    });
    const before = await snapshot(t, s.artifactId);

    const released = await t.mutation(internal.locks.releaseLock, { lockId: lock.lockId, actor: s.hostActor });
    expect(released.ok).toBe(true);
    // Nothing went to review, so the verdict must not send the host to the review queue.
    expect(released.merged[0]).toMatchObject({ verdict: "refused", applied: 1, conflicts: 2, proposalIds: [] });

    const after = await snapshot(t, s.artifactId);
    expect(after.element).toEqual({ value: "base", version: 1, updatedBy: s.hostActor.id });
    expect(after.order).toEqual(before.order);
    expect(after.proposals).toBe(0);
    // The one "applied" op was a value already there: nothing was written, so the artifact did not change.
    expect(after.artifactVersion).toBe(before.artifactVersion);
    const merge = (await t.run((ctx) => ctx.db.query("traces").collect())).find((trace) => trace.type === "draft_conflict");
    expect(merge?.summary).toMatch(/^Smart-merge \(refused, 2 already existed\): 1 applied, 2 flagged — /);
    expect(merge?.detail).toBe("smart_merge · 1 applied, 2 flagged, 2 already existed, not replaced → refused");
  });

  // Persona: the agent's blocked draft both edits a cell Homen changed meanwhile and creates one that
  // exists. The edit is a real conflict for Homen to review; the create is refused and files nothing.
  it("still sends a draft to review when a real conflict sits beside a refused create", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const lock = await t.mutation(internal.locks.proposeLock, { roomId: s.roomId, artifactId: s.artifactId, elementIds: [CELL], holder: s.hostActor, sessionId: "host-session", reason: "human review" });
    if (!lock.ok) throw new Error("expected lock");
    await t.mutation(internal.drafts.createDraft, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      author: AGENT,
      blockedByLockId: String(lock.lockId),
      note: "agent blocked draft",
      ops: [
        { opId: "stale-set", artifactId: String(s.artifactId), elementId: CELL, kind: "set", value: "+7.0% agent", baseVersion: 0 },
        { opId: "create-existing", artifactId: String(s.artifactId), elementId: CELL, kind: "create", value: "+8.0% agent", baseVersion: 0 },
      ],
    });

    const released = await t.mutation(internal.locks.releaseLock, { lockId: lock.lockId, actor: s.hostActor });
    expect(released.merged[0]).toMatchObject({ verdict: "needs_review", applied: 0, conflicts: 2 });
    expect(released.merged[0].proposalIds).toHaveLength(1);
    const merge = (await t.run((ctx) => ctx.db.query("traces").collect())).find((trace) => trace.type === "draft_conflict");
    expect(merge?.summary).toMatch(/^Smart-merge \(needs_review, 1 already existed\): 0 applied, 2 flagged — /);
  });

  // Persona: Homen reads the room activity panel after a large blocked draft merges: a dozen new cells,
  // ten edits to a cell Homen changed meanwhile, and eleven creates of ids that exist. No live room
  // drafts a create today (ConvexRoomTools.createDraft sends "set"), but the draft validator accepts
  // one. The panel cuts a summary longer than 72 characters to its first 69 (compactTraceSummary in
  // src/ui/panels/Artifact.tsx), so the refusal must fit there when every count has two digits.
  it("keeps the refusal readable in the activity panel when a large draft's counts have two digits", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const lock = await t.mutation(internal.locks.proposeLock, { roomId: s.roomId, artifactId: s.artifactId, elementIds: [CELL], holder: s.hostActor, sessionId: "host-session", reason: "human review" });
    if (!lock.ok) throw new Error("expected lock");
    const op = (opId: string, elementId: string, kind: "create" | "set", value: string, baseVersion: number) => ({ opId, artifactId: String(s.artifactId), elementId, kind, value, baseVersion });
    await t.mutation(internal.drafts.createDraft, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      author: AGENT,
      blockedByLockId: String(lock.lockId),
      note: "agent blocked draft",
      ops: [
        ...Array.from({ length: 12 }, (_, i) => op(`new-${i}`, `r_new${i}__note`, "create", `new ${i}`, 0)),
        ...Array.from({ length: 10 }, (_, i) => op(`stale-${i}`, CELL, "set", `+${i}.0% agent`, 0)),
        ...Array.from({ length: 11 }, (_, i) => op(`dup-${i}`, CELL, "create", `dup ${i}`, 0)),
      ],
    });

    const released = await t.mutation(internal.locks.releaseLock, { lockId: lock.lockId, actor: s.hostActor });
    expect(released.merged[0]).toMatchObject({ verdict: "needs_review", applied: 12, conflicts: 21 });
    expect(released.merged[0].proposalIds).toHaveLength(10); // the edits only; refused creates file nothing
    const merge = (await t.run((ctx) => ctx.db.query("traces").collect())).find((trace) => trace.type === "draft_conflict");
    expect(merge?.summary).toMatch(/^Smart-merge \(needs_review, 11 already existed\): 12 applied, 21 flagged — /);
    expect(merge!.summary.indexOf("already existed)") + "already existed)".length).toBeLessThanOrEqual(69);
  });

  // Persona: the agent drafts a value for a cell while Homen's lock blocks it, and Homen types the same
  // value meanwhile. The draft's edit is already there, so the merge writes nothing and must not change
  // the artifact version (a version-checked write such as setting columns would see a phantom change).
  it("leaves the artifact version alone when a blocked draft's edit matches what the lock holder wrote", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const lock = await t.mutation(internal.locks.proposeLock, { roomId: s.roomId, artifactId: s.artifactId, elementIds: [CELL], holder: s.hostActor, sessionId: "host-session", reason: "human review" });
    if (!lock.ok) throw new Error("expected lock");
    await t.mutation(internal.drafts.createDraft, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      author: AGENT,
      blockedByLockId: String(lock.lockId),
      note: "agent blocked draft",
      ops: [{ opId: "same-as-host", artifactId: String(s.artifactId), elementId: CELL, kind: "set", value: "+5.0% agent", baseVersion: 1 }],
    });
    const hostWrite = await t.mutation(api.artifacts.applyCellEdit, { roomId: s.roomId, artifactId: s.artifactId, elementId: CELL, kind: "set", value: "+5.0% agent", baseVersion: 1, proof: s.hostProof });
    expect(hostWrite).toMatchObject({ ok: true });
    const before = await snapshot(t, s.artifactId);
    expect(before.element).toMatchObject({ value: "+5.0% agent", version: 2 });

    const released = await t.mutation(internal.locks.releaseLock, { lockId: lock.lockId, actor: s.hostActor });
    expect(released.merged[0]).toMatchObject({ verdict: "clean", applied: 1, conflicts: 0 });

    const after = await snapshot(t, s.artifactId);
    expect(after.element).toEqual(before.element);
    expect(after.artifactVersion).toBe(before.artifactVersion);
  });

  // Persona: Dev holds a lock on a cell while the agent's blocked draft "creates" it with the value it
  // already has. That writes nothing, so it must not change the artifact under Dev's lock either.
  it("leaves the artifact untouched when a blocked draft re-creates a locked cell with its current value", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const dev = await addMember(t, s.roomId);
    const hostLock = await t.mutation(internal.locks.proposeLock, { roomId: s.roomId, artifactId: s.artifactId, elementIds: ["r_other__note"], holder: s.hostActor, sessionId: "host-session", reason: "editing" });
    const devLock = await t.mutation(internal.locks.proposeLock, { roomId: s.roomId, artifactId: s.artifactId, elementIds: [CELL], holder: dev.actor, sessionId: "dev-session", reason: "editing" });
    if (!hostLock.ok || !devLock.ok) throw new Error("expected locks");
    await t.mutation(internal.drafts.createDraft, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      author: AGENT,
      blockedByLockId: String(hostLock.lockId),
      note: "agent blocked draft",
      ops: [{ opId: "create-same-under-dev-lock", artifactId: String(s.artifactId), elementId: CELL, kind: "create", value: "base", baseVersion: 0 }],
    });
    const before = await snapshot(t, s.artifactId);

    const released = await t.mutation(internal.locks.releaseLock, { lockId: hostLock.lockId, actor: s.hostActor });
    expect(released.merged[0]).toMatchObject({ verdict: "clean", applied: 1, conflicts: 0 });

    const after = await snapshot(t, s.artifactId);
    expect(after.element).toEqual({ value: "base", version: 1, updatedBy: s.hostActor.id });
    expect(after.artifactVersion).toBe(before.artifactVersion);
  });

  // Persona: the agent's draft is blocked by Homen's lock on another cell. When that lock lifts, Dev
  // is holding a lock on the cell the draft creates. The lock branch ran first and filed the create as
  // a proposal nobody could approve; and the draft said "needs review" with nothing to review.
  it("files no proposal for a draft's create on an existing cell that another member has locked, and says why", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const dev = await addMember(t, s.roomId);
    const lockOn = async (elementId: string, holder: typeof dev.actor, sessionId: string) => {
      const lock = await t.mutation(internal.locks.proposeLock, { roomId: s.roomId, artifactId: s.artifactId, elementIds: [elementId], holder, sessionId, reason: "editing" });
      if (!lock.ok) throw new Error(`expected lock on ${elementId}`);
      return lock.lockId;
    };
    const hostLock = await lockOn("r_other__note", s.hostActor, "host-session");
    await lockOn(CELL, dev.actor, "dev-session");
    await t.mutation(internal.drafts.createDraft, {
      roomId: s.roomId,
      artifactId: s.artifactId,
      author: AGENT,
      blockedByLockId: String(hostLock),
      note: "agent blocked draft",
      ops: [{ opId: "create-under-dev-lock", artifactId: String(s.artifactId), elementId: CELL, kind: "create", value: "+5.0% agent", baseVersion: 0 }],
    });

    const released = await t.mutation(internal.locks.releaseLock, { lockId: hostLock, actor: s.hostActor });
    expect(released.merged[0]).toMatchObject({ verdict: "refused", applied: 0, conflicts: 1, proposalIds: [] });

    const after = await snapshot(t, s.artifactId);
    expect(after.element).toEqual({ value: "base", version: 1, updatedBy: s.hostActor.id });
    expect(after.proposals).toBe(0);
    const traces = await t.run((ctx) => ctx.db.query("traces").collect());
    const merge = traces.find((trace) => trace.type === "draft_conflict");
    expect(merge?.summary).toMatch(/^Smart-merge \(refused, 1 already existed\): 0 applied, 1 flagged — /);
    expect(merge?.detail).toBe("smart_merge · 0 applied, 1 flagged, 1 already existed, not replaced → refused");
  });

  // Persona: two agents are blocked by the same lock and each drafts a create for the same new id.
  // The first create lands when the lock lifts; the second must neither replace it nor file a proposal.
  it("lands only the first of two blocked drafts that create the same new id", async () => {
    const t = convexTest(schema, modules);
    const s = await seedRoom(t);
    const SECOND = { kind: "agent" as const, id: "agent_b", name: "Second agent", scope: "public" as const };
    await t.run((ctx) => ctx.db.insert("agentSessions", { roomId: s.roomId, agentId: SECOND.id, agentName: SECOND.name, scope: "public" as const, status: "working" as const, lastAction: "seeded", updatedAt: Date.now() }));
    const lock = await t.mutation(internal.locks.proposeLock, { roomId: s.roomId, artifactId: s.artifactId, elementIds: [CELL], holder: s.hostActor, sessionId: "host-session", reason: "human review" });
    if (!lock.ok) throw new Error("expected lock");
    for (const [author, value] of [[AGENT, "note from A"], [SECOND, "note from B"]] as const) {
      await t.mutation(internal.drafts.createDraft, {
        roomId: s.roomId,
        artifactId: s.artifactId,
        author,
        blockedByLockId: String(lock.lockId),
        note: `${author.name} draft`,
        ops: [{ opId: `create-${author.id}`, artifactId: String(s.artifactId), elementId: "r_new__note", kind: "create", value, baseVersion: 0 }],
      });
    }

    await t.mutation(internal.locks.releaseLock, { lockId: lock.lockId, actor: s.hostActor });

    const rows = await t.run(async (ctx) => (await ctx.db.query("elements").collect()).filter((row) => row.elementId === "r_new__note"));
    expect(rows.map((row) => ({ value: row.value, version: row.version }))).toEqual([{ value: "note from A", version: 1 }]);
    const after = await snapshot(t, s.artifactId);
    expect(after.order?.filter((id: string) => id === "r_new__note")).toHaveLength(1);
    expect(after.proposals).toBe(0);
  });
});

async function seedRoom(
  t: ReturnType<typeof convexTest>,
  options: { autoAllow?: boolean; seedValue?: unknown } = {},
) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const roomId = await ctx.db.insert("rooms", {
      code: `SR${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      title: "Semantic rebase",
      hostId: "pending",
      autoAllow: options.autoAllow ?? true,
      status: "live" as const,
      createdAt: now,
    });
    const hostMemberId = await ctx.db.insert("members", {
      roomId,
      name: "Homen",
      role: "host" as const,
      anon: false,
      color: "#111111",
      authTokenHash: await hashToken(HOST_TOKEN),
      lastSeenAt: now,
    });
    await ctx.db.patch(roomId, { hostId: String(hostMemberId) });
    const hostActor = { kind: "user" as const, id: String(hostMemberId), name: "Homen" };
    const artifactId = await ctx.db.insert("artifacts", {
      roomId,
      kind: "sheet" as const,
      title: "Model",
      version: 1,
      order: [CELL],
      updatedAt: now,
    });
    await ctx.db.insert("elements", {
      artifactId,
      elementId: CELL,
      value: options.seedValue ?? "base",
      version: 1,
      updatedAt: now,
      updatedBy: hostActor,
    });
    await ctx.db.insert("agentSessions", {
      roomId,
      agentId: AGENT.id,
      agentName: AGENT.name,
      scope: "public" as const,
      status: "working" as const,
      lastAction: "seeded",
      updatedAt: now,
    });
    return { roomId, artifactId, hostActor, hostProof: { actor: hostActor, token: HOST_TOKEN } };
  });
}

function addMember(t: ReturnType<typeof convexTest>, roomId: Awaited<ReturnType<typeof seedRoom>>["roomId"]) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const memberId = await ctx.db.insert("members", {
      roomId,
      name: "Dev",
      role: "member" as const,
      anon: false,
      color: "#666666",
      authTokenHash: await hashToken(MEMBER_TOKEN),
      lastSeenAt: now,
    });
    return { actor: { kind: "user" as const, id: String(memberId), name: "Dev" }, token: MEMBER_TOKEN };
  });
}

function readElement(t: ReturnType<typeof convexTest>, artifactId: Awaited<ReturnType<typeof seedRoom>>["artifactId"], elementId = CELL) {
  return t.run(async (ctx) => {
    const elements = await ctx.db.query("elements").collect();
    return elements.find((element) => String(element.artifactId) === String(artifactId) && element.elementId === elementId) ?? null;
  });
}

function readArtifact(t: ReturnType<typeof convexTest>, artifactId: Awaited<ReturnType<typeof seedRoom>>["artifactId"]) {
  return t.run((ctx) => {
    return ctx.db.get(artifactId);
  });
}
