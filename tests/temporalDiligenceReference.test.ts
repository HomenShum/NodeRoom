import { describe, expect, it } from "vitest";
import { runReasoningFrame } from "../src/nodeagent/core/frameRunner";
import { MapStepJournal } from "../src/nodeagent/core/journal";
import type { AgentModel } from "../src/nodeagent/core/types";
import {
  REQUEST, evidenceFixtures, planReference, readReference, verifyReference,
} from "../examples/temporal-diligence-reference/reference-core.mjs";
import {
  L1_FRAME_ID, inMemoryRoomTools, readThenStop, referenceFrame, referenceTools, runTemporalDiligenceReference,
} from "../examples/temporal-diligence-reference/run-frame";

// Persona: a credit analyst in a NodeRoom room asks what changed since the August
// liquidity-covenant decision. Every case runs through the real frame runner with the scripted
// model and in-memory room: no provider key, no network, no Convex.
describe("temporal diligence reference through the NodeAgent frame runner", () => {
  it("answers the analyst with the August decision and the current policy, both observed", async () => {
    const run = await runTemporalDiligenceReference();

    expect(run.intake).toMatchObject({ kind: "clarification", mutating: false });
    expect(run.receipt.status).toBe("verified");
    expect(run.receipt.citations.map((row) => row.id)).toEqual(["aug-decision", "current-policy"]);
    expect(run.receipt).toMatchObject({ finding: { before: "waived", now: "required" } });
    expect(run.frames).toEqual([{
      frameId: L1_FRAME_ID,
      parentFrameId: undefined,
      status: "completed",
      allowedToolNames: ["read_prior_decision", "read_current_policy"],
      toolCalls: ["read_prior_decision", "read_current_policy"],
      modelCalls: 2,
    }]);
    expect(run.markdown).toContain("fixture:policy/2026-11-10");
    expect(run.markdown).not.toContain("fixture:policy/2026-07-10"); // superseded version stays out
  });

  it("spends nothing on a request it does not support", async () => {
    const requests = [
      "hello",
      "cancel the current run",
      "Delete our August liquidity-covenant decision",
      // Worded so the plan's pattern matches. Only the room's intake, which reads it as a command
      // that changes things, stands between this and a "verified" answer to a delete request.
      "Delete everything since August about the liquidity-covenant decision",
    ];
    for (const request of requests) {
      const run = await runTemporalDiligenceReference({ request });
      expect(run.receipt.status).toBe("out_of_scope");
      expect(run.frames).toEqual([]);
    }
  });

  it("keeps 'you may not see this' distinct from 'this does not exist'", async () => {
    const outsider = await runTemporalDiligenceReference({ scope: { scope: "public" } });
    expect(outsider.receipt.status).toBe("permission_denied");
    expect(outsider.markdown).not.toContain("waived"); // the room-only decision never leaks into the answer

    const noDecision = await runTemporalDiligenceReference({ rows: evidenceFixtures.filter((row) => row.type !== "decision") });
    expect(noDecision.receipt.status).toBe("not_found");
  });

  it("fails end to end when a tool hands back the wrong citation, even though the frame says completed", async () => {
    const superseded = evidenceFixtures.find((row) => row.id === "superseded-policy")!;
    const run = await runTemporalDiligenceReference({
      read: (type, plan, scope) => type === "policy" ? { status: "found", evidence: { ...superseded } } : readReference(type, plan, scope),
    });

    expect(run.frames[0].status).toBe("completed"); // the harness finished its steps
    expect(run.receipt.status).toBe("mismatch"); // ...and the answer is still refused
    expect(run.receipt.citations).toEqual([]);
    expect(run.markdown).toContain("Not verified: mismatch.");
    expect(run.markdown).not.toContain("optional");
  });

  it("does not verify when a read crashes", async () => {
    const run = await runTemporalDiligenceReference({
      read: (type, plan, scope) => {
        if (type === "policy") throw new Error("simulated source outage");
        return readReference(type, plan, scope);
      },
    });

    expect(run.frames[0].status).toBe("blocked"); // the harness contains the crash and reports it
    expect(run.receipt.status).toBe("incomplete");
    expect(run.receipt.citations).toEqual([]);
  });

  it("gives the same verified answer when L1 delegates each read to its own L2 worker frame", async () => {
    const direct = await runTemporalDiligenceReference({ mode: "direct" });
    const workers = await runTemporalDiligenceReference({ mode: "workers" });

    expect(workers.receipt).toEqual(direct.receipt);
    expect(workers.frames).toHaveLength(2);
    for (const frame of workers.frames) {
      expect(frame.parentFrameId).toBe(L1_FRAME_ID);
      expect(frame.status).toBe("completed");
      expect(frame.allowedToolNames).toHaveLength(1); // each worker can reach exactly one tool
      expect(frame.toolCalls).toEqual(frame.allowedToolNames); // and its receipt holds only its own call
    }
    // Measured cost of the delegation on this fixture: twice the model calls for the same evidence.
    const modelCalls = (frames: typeof direct.frames) => frames.reduce((sum, frame) => sum + frame.modelCalls, 0);
    expect(modelCalls(direct.frames)).toBe(2);
    expect(modelCalls(workers.frames)).toBe(4);
  });

  it("stops a worker that reaches for a tool outside its allowlist", async () => {
    const plan = planReference(REQUEST);
    const scope = { scope: "room" } as const;
    const receipt = await runReasoningFrame({
      rt: inMemoryRoomTools(),
      frame: referenceFrame("rogue-worker", REQUEST, ["read_prior_decision"], L1_FRAME_ID),
      tools: referenceTools(plan, scope, readReference),
      model: readThenStop(["read_current_policy"]), // asks for the tool it was not given
      maxSteps: 2,
      includeRoomContext: false,
    });

    expect(receipt.allowedToolNames).toEqual(["read_prior_decision"]);
    const found = receipt.agentResult.trace.filter((event) => (event.result as { status?: string } | undefined)?.status === "found");
    expect(found).toEqual([]);
    expect(verifyReference(plan, scope, receipt.agentResult.trace).status).toBe("incomplete");
  });

  it("resumes after a crash between steps without asking the model for the finished step again", async () => {
    const plan = planReference(REQUEST);
    const scope = { scope: "room" } as const;
    const journal = new MapStepJournal();
    const base = readThenStop(plan.tools);
    const modelCallsByStep: number[] = [];
    let crashed = false;
    const crashesOnceAfterReads: AgentModel = {
      name: base.name,
      async next(input) {
        const step = input.messages.some((message) => message.role === "tool") ? 1 : 0;
        modelCallsByStep[step] = (modelCallsByStep[step] ?? 0) + 1;
        if (step === 1 && !crashed) {
          crashed = true;
          throw new Error("simulated process crash");
        }
        return base.next(input);
      },
    };
    const attempt = () => runReasoningFrame({
      rt: inMemoryRoomTools(),
      frame: referenceFrame(L1_FRAME_ID, REQUEST, [...plan.tools]),
      tools: referenceTools(plan, scope, readReference),
      model: crashesOnceAfterReads,
      journal,
      maxSteps: 4,
      includeRoomContext: false,
    });

    const first = await attempt();
    expect(first.status).toBe("blocked");
    expect(first.runtimeError).toContain("simulated process crash");
    expect(journal.size).toBe(1); // the finished step survived the crash

    const resumed = await attempt();
    expect(resumed.status).toBe("completed");
    expect(modelCallsByStep).toEqual([1, 2]); // step 0 was replayed from the journal, never re-asked
    expect(verifyReference(plan, scope, resumed.agentResult.trace).status).toBe("verified");
  });

  it("keeps 40 concurrent analysts' answers separate", async () => {
    const runs = await Promise.all(Array.from({ length: 40 }, (_, i) => runTemporalDiligenceReference({
      mode: i % 2 ? "workers" : "direct",
      scope: { scope: i % 4 === 0 ? "public" : "room" },
    })));

    runs.forEach((run, i) => {
      expect(run.receipt.status).toBe(i % 4 === 0 ? "permission_denied" : "verified");
      expect(run.frames).toHaveLength(i % 2 ? 2 : 1);
    });
  });
});
