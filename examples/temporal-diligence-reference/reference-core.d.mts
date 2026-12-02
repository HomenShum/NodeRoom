// Types for reference-core.mjs. The core stays plain JavaScript so it runs with
// `node --test` and no install; this file is what lets NodeRoom's strict
// typecheck accept the import (without it: TS7016).
export interface EvidenceRow {
  id: string;
  topic: string;
  type: "decision" | "policy";
  visibility: "room" | "public" | "other-room";
  date: string;
  version: string;
  ref: string;
  text: string;
  requirement: string;
}
export interface ReferenceScope { scope: "room" | "public" }
export type ReferencePlan =
  | { route: "domain"; topic: string; prior: string; asOf: string; tools: readonly string[] }
  | { route: "out_of_scope"; tools: readonly string[] };
export type ReadFailure = "not_found" | "permission_denied" | "conflicting" | "bad_request";
export type ReadResult = { status: "found"; evidence: EvidenceRow } | { status: ReadFailure };
export type ReferenceReceipt =
  | { status: "verified"; citations: EvidenceRow[]; finding: { before: string; now: string } }
  | { status: "out_of_scope" | "incomplete" | "mismatch" | ReadFailure; citations: EvidenceRow[] };

export const DEMO_TOPIC: string;
export const PRIOR: string;
export const AS_OF: string;
export const REQUEST: string;
export const toolNames: readonly string[];
export const evidenceFixtures: readonly EvidenceRow[];
export function planReference(request: string): ReferencePlan;
export function readReference(type: EvidenceRow["type"], plan: ReferencePlan, context: ReferenceScope, rows?: readonly EvidenceRow[]): ReadResult;
/** `transcript` is what the harness observed (AgentTraceEvent[]), never what was planned. */
export function verifyReference(plan: ReferencePlan, context: ReferenceScope, transcript: readonly { tool: string; result?: unknown }[], rows?: readonly EvidenceRow[]): ReferenceReceipt;
export function renderReference(receipt: ReferenceReceipt): string;
