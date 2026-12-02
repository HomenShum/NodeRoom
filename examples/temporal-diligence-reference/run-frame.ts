import { z } from "zod";
import { RoomEngine } from "../../src/engine/roomEngine";
import { buildDemoRoom } from "../../src/engine/demoRoom";
import { runReasoningFrame, type ReasoningFrameRunReceipt } from "../../src/nodeagent/core/frameRunner";
import { classifyIntakeMessage, type IntakeDecision } from "../../src/nodeagent/core/intakePreflight";
import type { ReasoningFrame } from "../../src/nodeagent/core/reasoningFrames";
import type { AgentModel, AgentTool, AgentTraceEvent, RoomTools } from "../../src/nodeagent/core/types";
import { scriptedModel } from "../../src/nodeagent/models/scripted";
import { InMemoryRoomTools } from "../../src/nodeagent/skills/integration/noderoomAdapter";
import {
  REQUEST, evidenceFixtures, planReference, readReference, renderReference, verifyReference,
  type EvidenceRow, type ReadResult, type ReferencePlan, type ReferenceReceipt, type ReferenceScope,
} from "./reference-core.mjs";

export const L1_FRAME_ID = "fixture-temporal-diligence";
const EVIDENCE_TYPES = ["decision", "policy"] as const;

export type ReadEvidence = (type: EvidenceRow["type"], plan: ReferencePlan, scope: ReferenceScope) => ReadResult;

export interface TemporalDiligenceOptions {
  request?: string;
  /** Trusted caller scope. Never inferred from chat text. */
  scope?: ReferenceScope;
  /** Source of record the verifier re-reads. */
  rows?: readonly EvidenceRow[];
  /** What the tools return. Defaults to the source of record; tests swap it to prove a wrong citation fails. */
  read?: ReadEvidence;
  /** "direct": one L1 frame holds both tools. "workers": L1 hands each read to its own isolated L2 frame. */
  mode?: "direct" | "workers";
}

export interface FrameSummary {
  frameId: string;
  parentFrameId?: string;
  status: string;
  allowedToolNames: string[];
  toolCalls: string[];
  modelCalls: number;
}

export interface TemporalDiligenceRun {
  intake: IntakeDecision;
  plan: ReferencePlan;
  mode: "direct" | "workers";
  frames: FrameSummary[];
  receipt: ReferenceReceipt;
  markdown: string;
}

export function referenceFrame(frameId: string, goal: string, toolAllowlist: string[], parentFrameId?: string): ReasoningFrame {
  return {
    frameId,
    parentFrameId,
    goal,
    phase: "execute",
    status: "pending",
    contextPack: {
      globalGoal: goal,
      currentArtifactDigest: "Synthetic example, no customer or production data",
      relevantCacheKeys: [],
      relevantOkfConceptIds: [],
      openQuestions: [],
      constraints: ["Read only; evidence can be used only from the observed scoped tool outputs."],
      expectedOutputSchema: "noderoom.temporal_diligence_reference.v1",
    },
    toolAllowlist,
    evidenceState: { required: ["prior decision", "current policy"], availableRefs: [], missingRefs: [], staleRefs: [] },
  };
}

export function referenceTools(plan: ReferencePlan, scope: ReferenceScope, read: ReadEvidence): AgentTool[] {
  return EVIDENCE_TYPES.map((type, i) => ({
    name: plan.tools[i],
    description: type === "decision" ? "Read the authorized historical decision." : "Read the latest applicable public policy fixture.",
    schema: z.object({}).strict(),
    async execute() { return read(type, plan, scope); },
  }));
}

/**
 * Scripted stand-in for the model: call each named tool that has no result yet, then stop.
 * It decides from the message history, not a private counter, so a resumed run that replays
 * journaled steps does not ask for the same read twice. No provider request.
 */
export function readThenStop(toolNames: readonly string[]): AgentModel {
  return scriptedModel(({ messages }) => {
    const answered = new Set(messages.map((message) => (message.role === "tool" ? message.toolName : undefined)));
    const missing = toolNames.filter((tool) => !answered.has(tool));
    return missing.length
      ? { toolCalls: missing.map((tool) => ({ tool, args: {} })) }
      : { say: "Fixture reads returned; check the tool receipts before rendering.", done: true };
  }, "scripted-reference");
}

export function inMemoryRoomTools(): RoomTools {
  const engine = new RoomEngine();
  const room = buildDemoRoom(engine);
  return new InMemoryRoomTools(engine, room.roomId, room.sheetId, room.agents.room, room.sessions.room);
}

function summarize(receipt: ReasoningFrameRunReceipt): FrameSummary {
  return {
    frameId: receipt.frameId,
    parentFrameId: receipt.updatedFrame.parentFrameId,
    status: receipt.status,
    allowedToolNames: receipt.allowedToolNames,
    toolCalls: receipt.agentResult.trace.map((event) => event.tool),
    modelCalls: receipt.agentResult.usage.modelCalls,
  };
}

export async function runTemporalDiligenceReference(opts: TemporalDiligenceOptions = {}): Promise<TemporalDiligenceRun> {
  const request = opts.request ?? REQUEST;
  const scope = opts.scope ?? { scope: "room" };
  const rows = opts.rows ?? evidenceFixtures;
  const read = opts.read ?? ((type, plan, readScope) => readReference(type, plan, readScope, rows));
  const mode = opts.mode ?? "direct";

  // L0: classify the message with the room's existing intake seam, then plan. No frame runs for an
  // unsupported request, so "I can't answer that" costs zero tool and model calls.
  const intake = classifyIntakeMessage(request);
  // This reference only reads. Anything the room's intake classifies as changing something (a
  // command, a steer, a cancel) is refused before planning, even when its wording fits the plan.
  const plan = planReference(intake.mutating ? "" : request);
  const frames: FrameSummary[] = [];
  const observed: AgentTraceEvent[] = [];

  if (plan.route === "domain") {
    const rt = inMemoryRoomTools();
    const tools = referenceTools(plan, scope, read);
    // L1 is this function: it owns the outcome. In "direct" mode it runs one frame that holds both
    // tools. In "workers" mode it runs no frame of its own; it starts one L2 frame per read, each
    // allowlisted to exactly one tool, and `parentFrameId` is only the label that ties them to this run.
    const frameSpecs = mode === "direct"
      ? [{ frame: referenceFrame(L1_FRAME_ID, request, [...plan.tools]), calls: plan.tools }]
      : plan.tools.map((tool) => ({ frame: referenceFrame(`${L1_FRAME_ID}/${tool}`, request, [tool], L1_FRAME_ID), calls: [tool] }));
    const receipts = await Promise.all(frameSpecs.map(({ frame, calls }) =>
      runReasoningFrame({ rt, frame, tools, maxSteps: 4, includeRoomContext: false, model: readThenStop(calls) })));
    for (const receipt of receipts) {
      frames.push(summarize(receipt));
      observed.push(...receipt.agentResult.trace);
    }
  }

  // Verification re-reads the source of record and compares it with what the tools were observed to
  // return. A frame saying "completed" is not evidence; only this receipt is.
  const receipt = verifyReference(plan, scope, observed, rows);
  return { intake, plan, mode, frames, receipt, markdown: renderReference(receipt) };
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("examples/temporal-diligence-reference/run-frame.ts")) {
  const mode = process.argv.includes("--workers") ? "workers" : "direct";
  const run = await runTemporalDiligenceReference({ mode });
  console.log(run.markdown);
  console.log(JSON.stringify({
    schema: "noderoom.temporal_diligence_reference.v1",
    fixture: true,
    liveProviderCalls: 0,
    intake: run.intake.kind,
    mode: run.mode,
    frames: run.frames,
    ...run.receipt,
  }, null, 2));
  if (run.receipt.status !== "verified" || run.frames.some((frame) => frame.status !== "completed")) process.exitCode = 1;
}
