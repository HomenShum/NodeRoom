import type { TraceEvent } from "../engine/types";

export const SIGNAL_TAPE_MAX = 60;

export interface StatusLine {
  kind: "ok" | "warn" | "err";
  text: string;
}

export function selectPublicSignalTraces(traces: TraceEvent[], max = SIGNAL_TAPE_MAX, ties: "id" | "insertion" = "id"): TraceEvent[] {
  return traces
    .filter((trace) => trace.actor.scope !== "private")
    .sort((a, b) => a.ts - b.ts || (ties === "insertion" ? 0 : a.id.localeCompare(b.id)))
    .slice(-max);
}

export function selectStatusTrace(traces: TraceEvent[], q3MemoryDemo: boolean): TraceEvent | undefined {
  // The demo engine appends events in order. Stable sort preserves that order when
  // multiple events share a millisecond (tr_7 otherwise sorts after tr_49).
  const recent = selectPublicSignalTraces(traces, SIGNAL_TAPE_MAX, q3MemoryDemo ? "insertion" : "id");
  const latest = recent.at(-1);
  // Only the final seed event points to the opening headline. Later public events stand alone.
  const headline = q3MemoryDemo ? latest?.refs?.demoStatusTraceId : undefined;
  return headline ? recent.find((trace) => trace.id === headline) ?? latest : latest;
}

export function statusText(latest: TraceEvent | undefined, pendingProposals: number, jobStatus?: string): StatusLine {
  if (pendingProposals > 0) return { kind: "warn", text: `${pendingProposals} agent proposal${pendingProposals === 1 ? "" : "s"} awaiting review` };
  if (jobStatus && !["completed", "cancelled"].includes(jobStatus)) return { kind: jobStatus === "failed" ? "err" : "warn", text: `Long-running job ${jobStatus}` };
  if (!latest) return { kind: "ok", text: "Room ready - no committed events yet" };
  if (/denied|conflict|blocked|failed/i.test(latest.type)) return { kind: "warn", text: latest.summary };
  return { kind: "ok", text: latest.summary };
}
