/**
 * The agent's tools. Each is `{ name, description, schema (zod), execute }`.
 * `execute` does NOT touch the database directly — it calls a RoomTools method,
 * which in production is a Convex mutation/query. So the tool layer is pure +
 * portable; the backend is swappable. The descriptions encode the protocol
 * (claim → CAS → release / draft-when-locked) so the model uses them correctly.
 *
 * The critical contract: edit_cell returns a conflict as a normal result value,
 * which the runtime feeds back to the model as a tool message — turning a race
 * into a re-read-and-retry instead of a clobber.
 */

import { z } from "zod";
import type { AgentTool, EditOutcome, RoomTools } from "../../core/types";
import {
  MAX_CELL_EVIDENCE_ID_CHARS,
  MAX_CELL_EVIDENCE_ITEMS,
  MAX_CELL_EVIDENCE_LABEL_CHARS,
  MAX_CELL_EVIDENCE_SNIPPET_CHARS,
  MAX_CELL_EVIDENCE_SOURCE_CHARS,
  type CellEvidence,
  type CellPayload,
  type CellStatus,
} from "../../../engine/types";
import { normalizeSpreadsheetFontColor } from "../../../shared/spreadsheetFontColor";
import { runAlgorithmArtifactFromRoomTools, type AlgorithmArtifact } from "./algorithmArtifacts";
import { BANKER_COACH_TOOLS } from "../bankerCoach/tools";
import { OKF_RETRIEVAL_TOOLS } from "../../retrieval/tools";
import { retrieveUntilSufficient } from "../../retrieval/retrievalLoop";
import { NOTEBOOK_TOOLS } from "../notebook/notebookTools";
import { stableTraceHash } from "../../traces";
import {
  cellEvidenceVerificationStatus,
  sealCellEvidence,
  type TrustedCellEvidenceReceipt,
} from "../../core/evidenceReceipt";
import {
  buildWorkbookSuggestedPlan,
  checksForWorkbookOperations,
  inspectWorkbookTask,
  selectWorkbookTaskCells,
  verifyWorkbookPlan,
  verifyWorkbookValues,
  workbookCellKey,
  type WorkbookObservedCell,
  type WorkbookPlanOperation,
  type WorkbookSuggestedPlanOperation,
  type WorkbookTaskInspection,
} from "./workbookTaskIntelligence";

/**
 * Tolerant array for cheap/quantized models that emit a single object instead of a one-element
 * array, or a JSON-encoded string, when calling a batch tool. Coerces both to a proper array
 * before validation so a slightly-malformed batch call succeeds instead of looping. Batch stays
 * first-class and the single-cell tools are unaffected — this only widens what a batch call accepts.
 */
const MAX_MANAGED_BATCH_OPS = 2_048;
export const MAX_MANAGED_EVIDENCE_REVIEW_CONCURRENCY = 8;
const MAX_JSONISH_CHARS = 262_144;
const MAX_ENCODED_EVIDENCE_CHARS = 131_072;

function tolerantArray<T extends z.ZodTypeAny>(
  item: T,
  opts: {
    min?: number;
    max?: number;
    maxStringChars?: number;
    singleString?: boolean;
  } = {},
) {
  let base = z.array(item);
  if (opts.min != null) base = base.min(opts.min);
  if (opts.max != null) base = base.max(opts.max);
  return z.preprocess((v) => {
    if (typeof v === "string") {
      if (opts.maxStringChars != null && v.length > opts.maxStringChars) return undefined;
      try {
        v = JSON.parse(v);
      } catch {
        if (opts.singleString) return [v];
      }
    }
    if (v != null && !Array.isArray(v) && typeof v === "object") return [v];
    if (Array.isArray(v) && opts.max != null && v.length > opts.max) return undefined;
    return v;
  }, base);
}

function parseJsonish(value: unknown): unknown {
  if (typeof value !== "string") return value;
  if (value.length > MAX_JSONISH_CHARS) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function arrayish(value: unknown): unknown[] {
  const parsed = parseJsonish(value);
  if (Array.isArray(parsed)) return parsed;
  return parsed === undefined || parsed === null ? [] : [parsed];
}

function firstDefined(record: RawManagedOp, keys: string[]): unknown {
  for (const key of keys) if (record[key] !== undefined) return record[key];
  return undefined;
}

function firstString(record: RawManagedOp, keys: string[]): string | undefined {
  const value = firstDefined(record, keys);
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

type ParallelField = {
  opKey: string;
  inputKeys: string[];
};

type ScalarWriteKind = "set" | "create" | "delete";
type ResultWriteKind = "set" | "create";
type RawManagedOp = Record<string, unknown>;
type ManagedStylePatch = { numFmt?: string; fontColor?: string };
type ScalarManagedOp = {
  elementId: string;
  value: unknown;
  baseVersion?: number;
  kind?: ScalarWriteKind;
  fontColor?: string;
  stylePatch?: ManagedStylePatch;
  preserveFontColor?: boolean;
};
type ScalarManagedOpWithVersion = { elementId: string; value: unknown; baseVersion: number; kind?: ScalarWriteKind };
type ResultManagedOp = ScalarManagedOp & {
  status: CellStatus;
  confidence?: number;
  normalizedValue?: unknown;
  formula?: string;
  error?: string;
  evidence: CellEvidence[];
  kind?: ResultWriteKind;
};

function normalizeParallelBatchCall(value: unknown, fields: ParallelField[] = []) {
  const parsed = parseJsonish(value);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return parsed;
  const record = { ...(parsed as Record<string, unknown>) };
  if (record.ops !== undefined) return record;

  const elementIds = arrayish(record.elementIds ?? record.cellIds ?? record.ids ?? record.targets ?? record.targetCells ?? record.elementId ?? record.cellId ?? record.id ?? record.cell ?? record.targetCell ?? record.target);
  const values = arrayish(record.values ?? record.newValues ?? record.results ?? record.value ?? record.newValue ?? record.new_value ?? record.result ?? record.text ?? record.content ?? record.expectedValue);
  const baseVersions = arrayish(record.baseVersions ?? record.base_versions ?? record.baseVersion ?? record.base_version ?? record.currentVersions ?? record.currentVersion ?? record.versions ?? record.version);
  const hasStyleOnlyField = fields.some((field) =>
    (field.opKey === "fontColor" || field.opKey === "numFmt")
    && field.inputKeys.some((key) => record[key] !== undefined));
  if (!elementIds.length || (values.length === 0 ? !hasStyleOnlyField : values.length !== elementIds.length)) return record;
  if (elementIds.length > MAX_MANAGED_BATCH_OPS) return record;
  if (baseVersions.length && baseVersions.length !== 1 && baseVersions.length !== elementIds.length) return record;

  const kinds = arrayish(record.kinds ?? record.kind);
  record.ops = elementIds.map((elementId, idx) => {
    const op: Record<string, unknown> = { elementId };
    if (values.length) op.value = values[idx];
    if (baseVersions.length) op.baseVersion = baseVersions.length === 1 ? baseVersions[0] : baseVersions[idx];
    if (kinds.length === 1 || kinds.length === elementIds.length) op.kind = kinds.length === 1 ? kinds[0] : kinds[idx];
    for (const field of fields) {
      const raw = field.inputKeys.map((key) => record[key]).find((candidate) => candidate !== undefined);
      if (raw === undefined) continue;
      const entries = arrayish(raw);
      if (entries.length === 1) op[field.opKey] = entries[0];
      else if (entries.length === elementIds.length) op[field.opKey] = entries[idx];
      else op[field.opKey] = raw;
    }
    return op;
  });
  return record;
}

function numericVersion(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isInteger(n) ? n : undefined;
}

function normalizeRawOp(value: unknown): RawManagedOp {
  const parsed = parseJsonish(value);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? { ...(parsed as RawManagedOp) } : {};
}

function normalizeScalarOp(value: unknown, wrapWorkbookPayload = true): ScalarManagedOp {
  const op = normalizeRawOp(value);
  const elementId = firstString(op, ["elementId", "cellId", "id", "cell", "cellKey", "targetCell", "target", "targetId", "element_id", "cell_id"]);
  const nextValue = firstDefined(op, ["value", "newValue", "new_value", "result", "text", "content", "expectedValue", "expected_value"]);
  const formula = firstString(op, ["formula"]);
  const numFmt = firstString(op, ["numFmt", "num_fmt", "numberFormat", "number_format"]);
  const nested = cellPayloadRecord(nextValue);
  const fontColorField = normalizedFontColorField(op, nested);
  const fontColor = fontColorField.value;
  if (typeof elementId !== "string" || !elementId.trim()) throw new Error("managed_write_missing_elementId");
  const kind = op.kind === "create" || op.kind === "delete" || op.kind === "set" ? op.kind : undefined;
  if (nextValue === undefined && formula === undefined && numFmt === undefined && !fontColorField.specified && kind !== "delete") throw new Error("managed_write_missing_value");
  const stylePatch = wrapWorkbookPayload && nextValue === undefined && formula === undefined && (numFmt !== undefined || fontColorField.specified)
    ? {
        ...(numFmt === undefined ? {} : { numFmt }),
        ...(fontColor === undefined ? {} : { fontColor }),
      }
    : undefined;
  const workbookValue = wrapWorkbookPayload && !stylePatch && (formula !== undefined || numFmt !== undefined || fontColorField.specified)
    ? workbookCellPayload(op, nextValue, formula, numFmt, fontColor)
    : nextValue;
  return {
    ...op,
    elementId,
    value: workbookValue,
    baseVersion: numericVersion(firstDefined(op, ["baseVersion", "base_version", "currentVersion", "current_version", "version"])),
    kind,
    ...(fontColor === undefined ? {} : { fontColor }),
    ...(stylePatch ? { stylePatch } : {}),
    ...(!fontColorField.specified && kind !== "create" && kind !== "delete" ? { preserveFontColor: true } : {}),
  } as ScalarManagedOp;
}

function cellPayloadRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) && Object.prototype.hasOwnProperty.call(value, "value")
    ? value as Record<string, unknown>
    : undefined;
}

function normalizedFontColorField(
  operation: RawManagedOp,
  nested?: Record<string, unknown>,
): { specified: boolean; value?: string } {
  for (const record of [operation, nested]) {
    if (!record) continue;
    for (const key of ["fontColor", "font_color"]) {
      if (!Object.prototype.hasOwnProperty.call(record, key) || record[key] === undefined) continue;
      const normalized = normalizeSpreadsheetFontColor(record[key]);
      if (!normalized) throw new Error("managed_write_invalid_fontColor");
      return { specified: true, value: normalized };
    }
  }
  return { specified: false };
}

function workbookCellPayload(
  op: RawManagedOp,
  nextValue: unknown,
  formula: string | undefined,
  numFmt: string | undefined,
  fontColor: string | undefined,
): CellPayload {
  const nested = nextValue && typeof nextValue === "object" && !Array.isArray(nextValue) && "value" in nextValue
    ? nextValue as Record<string, unknown>
    : undefined;
  const nestedPayload = nested ? { ...nested } : {};
  delete nestedPayload.result;
  delete nestedPayload.font_color;
  const rawCachedValue = op.result !== undefined
    ? op.result
    : nested?.result ?? nested?.value ?? nextValue ?? "";
  const cachedValue = formula === undefined
    ? rawCachedValue
    : normalizeFormulaCachedValue(rawCachedValue);
  return {
    ...nestedPayload,
    value: cachedValue,
    ...(formula === undefined ? {} : { formula }),
    ...(numFmt === undefined ? {} : { numFmt }),
    ...(fontColor === undefined ? {} : { fontColor }),
  };
}

function normalizeFormulaCachedValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value instanceof Date) {
    return value;
  }
  if (depth >= 3 || typeof value !== "object" || Array.isArray(value)) return "";
  const record = value as Record<string, unknown>;
  for (const key of ["result", "value", "cachedValue", "cached_value"]) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      return normalizeFormulaCachedValue(record[key], depth + 1);
    }
  }
  if (typeof record.error === "string" && record.error.startsWith("#")) return { error: record.error };
  return "";
}

function addScalarOpIssues(value: unknown, ctx: z.RefinementCtx) {
  try {
    normalizeScalarOp(value);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: message.includes("fontColor") ? ["fontColor"] : message.includes("value") ? ["value"] : ["elementId"],
      message,
    });
  }
}

function normalizeBatchArgs(value: unknown, fields: ParallelField[] = [], wrapWorkbookPayload = true) {
  const parallel = normalizeParallelBatchCall(value, fields);
  const record = parallel && typeof parallel === "object" && !Array.isArray(parallel)
    ? parallel as Record<string, unknown>
    : {};
  const rawOps = record.ops ?? record.cells;
  const rawOpList = arrayish(rawOps);
  if (rawOpList.length > MAX_MANAGED_BATCH_OPS) {
    throw new Error("managed_write_batch_limit_exceeded");
  }
  return {
    reason: typeof record.reason === "string" ? record.reason : undefined,
    artifactId: typeof record.artifactId === "string" ? record.artifactId : undefined,
    ops: rawOpList.map((op) => normalizeScalarOp(op, wrapWorkbookPayload)),
  };
}

function hasNormalizableBatchOps(value: unknown, fields: ParallelField[] = []) {
  try {
    return normalizeBatchArgs(value, fields).ops.length > 0;
  } catch {
    return false;
  }
}

const opSchema = z.object({ elementId: z.string(), value: z.any(), baseVersion: z.coerce.number().int() });
const cellStatusSchema = z.enum(["empty", "running", "complete", "needs_review", "failed", "gap"]);
const fontColorSchema = z.string().refine(
  (value) => normalizeSpreadsheetFontColor(value) !== undefined,
  "fontColor must be RRGGBB, #RRGGBB, AARRGGBB, or #AARRGGBB",
);
const evidenceSchema = z.object({
  id: z.string().max(MAX_CELL_EVIDENCE_ID_CHARS).optional(),
  kind: z.enum(["upload", "source", "computed", "manual"]),
  label: z.string().min(1).max(MAX_CELL_EVIDENCE_LABEL_CHARS),
  source: z.string().max(MAX_CELL_EVIDENCE_SOURCE_CHARS).optional(),
  sourceStorageId: z.string().max(MAX_CELL_EVIDENCE_ID_CHARS).optional(),
  sourceArtifactId: z.string().max(MAX_CELL_EVIDENCE_ID_CHARS).optional(),
  providerFileId: z.string().max(MAX_CELL_EVIDENCE_ID_CHARS).optional(),
  sheetName: z.string().max(MAX_CELL_EVIDENCE_LABEL_CHARS).optional(),
  row: z.number().int().min(1).max(1_048_576).optional(),
  column: z.string().max(64).optional(),
  page: z.number().int().positive().max(1_000_000).optional(),
  bbox: z.object({
    x: z.number().finite().min(-1_000_000_000).max(1_000_000_000),
    y: z.number().finite().min(-1_000_000_000).max(1_000_000_000),
    width: z.number().finite().min(0).max(1_000_000_000),
    height: z.number().finite().min(0).max(1_000_000_000),
    unit: z.enum(["px", "pt", "normalized"]).optional(),
  }).optional(),
  url: z.string().max(MAX_CELL_EVIDENCE_SOURCE_CHARS).optional(),
  snippet: z.string().max(MAX_CELL_EVIDENCE_SNIPPET_CHARS).optional(),
  confidence: z.coerce.number().min(0).max(1).optional(),
});
const managedEvidenceArraySchema = tolerantArray(evidenceSchema, {
  min: 1,
  max: MAX_CELL_EVIDENCE_ITEMS,
  maxStringChars: MAX_ENCODED_EVIDENCE_CHARS,
});

function validatedManagedEvidence(value: unknown): CellEvidence[] {
  return managedEvidenceArraySchema.parse(value) as CellEvidence[];
}

export async function mapWithManagedReviewConcurrency<T, R>(
  items: T[],
  mapper: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({
    length: Math.min(MAX_MANAGED_EVIDENCE_REVIEW_CONCURRENCY, items.length),
  }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function cellPayload(args: {
  elementId: string;
  value: unknown;
  status: CellStatus;
  evidence: CellEvidence[];
  confidence?: number;
  error?: string;
  normalizedValue?: unknown;
  formula?: string;
  fontColor?: string;
  review?: CellPayload["review"];
}, trustedReceiptFor?: (evidence: CellEvidence) => TrustedCellEvidenceReceipt | undefined): CellPayload {
  const evidence = validatedManagedEvidence(args.evidence).map((item, idx) => {
    const normalized = {
      ...item,
      id: item.id || `${item.kind}:${args.elementId}:${idx + 1}`,
    };
    return sealCellEvidence(normalized, trustedReceiptFor?.(normalized));
  });
  const sourceEvidence = evidence.filter(
    (item) => item.kind === "source" || item.kind === "upload",
  );
  const allSourceEvidenceVerified = sourceEvidence.length > 0 && sourceEvidence.every(
    (item) => cellEvidenceVerificationStatus(item) === "verified",
  );
  const status = args.status === "complete" && !allSourceEvidenceVerified
    ? "needs_review"
    : args.status;
  const statusCellValue = args.elementId.endsWith("__status")
    && typeof args.value === "string"
    && ["empty", "running", "complete", "needs_review", "failed", "gap"].includes(args.value)
    ? status
    : args.value;
  return {
    value: statusCellValue,
    status,
    confidence: args.confidence,
    error: args.error,
    normalizedValue: args.normalizedValue,
    formula: args.formula,
    fontColor: args.fontColor,
    review: args.review,
    evidence,
  };
}

function compactClaimValue(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.slice(0, 500);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value).slice(0, 500);
  } catch {
    return String(value).slice(0, 500);
  }
}

function shouldCheckOkfEvidence(args: { status: CellStatus; evidence: CellEvidence[] }): boolean {
  if (args.status !== "complete") return false;
  return args.evidence.some((e) => e.kind === "source" || e.kind === "upload");
}

async function reviewedCellPayload(args: {
  elementId: string;
  value: unknown;
  status: CellStatus;
  evidence: CellEvidence[];
  confidence?: number;
  error?: string;
  normalizedValue?: unknown;
  formula?: string;
  fontColor?: string;
}, rt: RoomTools): Promise<CellPayload> {
  const boundedEvidence = validatedManagedEvidence(args.evidence);
  const boundedArgs = { ...args, evidence: boundedEvidence };
  const trustedReceiptFor = (evidence: CellEvidence) =>
    rt.resolveTrustedCellEvidenceReceipt?.(evidence);
  if (!rt.okf || !shouldCheckOkfEvidence(boundedArgs)) return cellPayload(boundedArgs, trustedReceiptFor);
  const claim = `${boundedArgs.elementId}: ${compactClaimValue(boundedArgs.value)}`;
  const query = [
    boundedArgs.elementId,
    compactClaimValue(boundedArgs.value),
    ...boundedEvidence.flatMap((e) => [e.label, e.source, e.url, e.sourceArtifactId, e.snippet]).filter((v): v is string => !!v),
  ].join(" ").slice(0, 900);
  try {
    const packet = await retrieveUntilSufficient({
      retrieval: rt.okf,
      claim,
      query: query || claim,
      clientReadyRequired: true,
    });
    const memo = packet.evidenceMemos[0];
    const status = memo?.recommendedAction === "answer" ? args.status : "needs_review";
    return cellPayload({
      ...boundedArgs,
      status,
      review: {
        evidenceMemo: memo,
        caveat: packet.caveat,
        source: "okf_evidence_memo",
      },
    }, trustedReceiptFor);
  } catch (error) {
    return cellPayload({
      ...boundedArgs,
      status: "needs_review",
      review: {
        caveat: `OKF evidence check unavailable: ${error instanceof Error ? error.message : String(error)}`,
        source: "okf_evidence_memo",
      },
    }, trustedReceiptFor);
  }
}

type SkippedEditOutcome = { ok: true; skipped: true; reason: "unchanged"; version: number };
type ManagedSingleWriteOutcome =
  | (EditOutcome & { coordination: Record<string, unknown>; drafted?: boolean; draftId?: string })
  | (SkippedEditOutcome & { coordination: Record<string, unknown> });

function stablePayloadKey(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stablePayloadKey).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().filter((key) => record[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stablePayloadKey(record[key])}`).join(",")}}`;
}

function payloadsEquivalent(current: unknown, proposed: unknown): boolean {
  return stablePayloadKey(current) === stablePayloadKey(proposed);
}

async function unchangedSetOps(args: {
  ops: ScalarManagedOpWithVersion[];
  artifactId?: string;
}, rt: RoomTools): Promise<{
  activeOps: ScalarManagedOpWithVersion[];
  skipped: Array<SkippedEditOutcome & { elementId: string; baseVersion: number }>;
}> {
  if (typeof rt.readRange !== "function") return { activeOps: args.ops, skipped: [] };
  const comparable = args.ops.filter((op) => (op.kind ?? "set") === "set");
  if (!comparable.length) return { activeOps: args.ops, skipped: [] };
  const cells = await rt.readRange(comparable.map((op) => op.elementId), args.artifactId);
  const byId = new Map(cells.map((cell) => [cell.id, cell]));
  const skipped: Array<SkippedEditOutcome & { elementId: string; baseVersion: number }> = [];
  const activeOps = args.ops.filter((op) => {
    if ((op.kind ?? "set") !== "set") return true;
    const current = byId.get(op.elementId);
    if (!current || !payloadsEquivalent(current.value, op.value)) return true;
    skipped.push({ ok: true, skipped: true, reason: "unchanged", version: current.version, elementId: op.elementId, baseVersion: op.baseVersion });
    return false;
  });
  return { activeOps, skipped };
}

async function withBaseVersions(ops: ScalarManagedOp[], rt: RoomTools, artifactId?: string): Promise<ScalarManagedOpWithVersion[]> {
  const missing = ops.filter((op) => op.baseVersion === undefined && (op.kind ?? "set") !== "create");
  const current = missing.length && typeof rt.readRange === "function"
    ? await rt.readRange(missing.map((op) => op.elementId), artifactId)
    : [];
  const byId = new Map(current.map((cell) => [cell.id, cell.version]));
  return ops.map((op) => ({
    ...op,
    baseVersion: op.baseVersion ?? ((op.kind ?? "set") === "create" ? 0 : byId.get(op.elementId) ?? 0),
  }));
}

async function prepareManagedOps(
  ops: ScalarManagedOp[],
  rt: RoomTools,
  artifactId?: string,
): Promise<ScalarManagedOp[]> {
  const needCurrent = ops.filter((op) =>
    (op.kind ?? "set") !== "create"
    && (op.baseVersion === undefined || op.stylePatch !== undefined || op.preserveFontColor === true));
  const current = needCurrent.length && typeof rt.readRange === "function"
    ? await rt.readRange([...new Set(needCurrent.map((op) => op.elementId))], artifactId)
    : [];
  const byId = new Map(current.map((cell) => [cell.id, cell]));
  return ops.map((op) => {
    const cell = byId.get(op.elementId);
    const { stylePatch, preserveFontColor, ...prepared } = op;
    let value = op.value;
    if (stylePatch) {
      const existing = cellPayloadRecord(cell?.value);
      value = {
        ...(existing ?? {}),
        value: existing ? existing.value : cell?.value ?? null,
        ...stylePatch,
      } satisfies CellPayload;
    } else if (preserveFontColor) {
      const currentFontColor = normalizeSpreadsheetFontColor(cellPayloadRecord(cell?.value)?.fontColor);
      if (currentFontColor) {
        const proposed = cellPayloadRecord(value);
        value = proposed
          ? { ...proposed, fontColor: currentFontColor }
          : { value, fontColor: currentFontColor } satisfies CellPayload;
      }
    }
    return {
      ...prepared,
      value,
      ...(prepared.baseVersion === undefined && cell ? { baseVersion: cell.version } : {}),
    };
  });
}

async function writeWithManagedLock(args: {
  elementId: string;
  value: unknown;
  baseVersion?: number;
  reason?: string;
  kind?: "set" | "create" | "delete";
  artifactId?: string;
  fontColor?: string;
  stylePatch?: ManagedStylePatch;
  preserveFontColor?: boolean;
}, rt: RoomTools): Promise<ManagedSingleWriteOutcome> {
  const [prepared] = await prepareManagedOps([args], rt, args.artifactId);
  const [op] = await withBaseVersions([prepared], rt, args.artifactId);
  const reason = args.reason?.trim() || `write ${args.elementId}`;
  if ((op.kind ?? "set") === "set" && typeof rt.readRange === "function") {
    const [current] = await rt.readRange([args.elementId], args.artifactId);
    if (current && payloadsEquivalent(current.value, op.value)) {
      return {
        ok: true,
        skipped: true,
        reason: "unchanged",
        version: current.version,
        coordination: {
          mode: "managed_lock",
          targetIds: [args.elementId],
          acquired: false,
          skipped: true,
          baseVersion: op.baseVersion,
          currentVersion: current.version,
        },
      };
    }
  }
  const lock = await rt.proposeLock([args.elementId], reason, args.artifactId);
  if (!lock.ok) {
    if (op.kind !== "create" && op.kind !== "delete" && lock.lockId) {
      const draft = await rt.createDraft(
        [{ elementId: args.elementId, value: op.value, baseVersion: op.baseVersion }],
        lock.lockId,
        `Managed-lock draft: ${reason}`,
        args.artifactId,
      );
      return {
        ok: false,
        locked: true,
        holder: lock.reason,
        drafted: true,
        draftId: draft.draftId,
        coordination: {
          mode: "managed_lock",
          targetIds: [args.elementId],
          acquired: false,
          blockingLockId: lock.lockId,
          drafted: true,
        },
      };
    }
    return {
      ok: false,
      locked: true,
      holder: lock.reason,
      coordination: {
        mode: "managed_lock",
        targetIds: [args.elementId],
        acquired: false,
        blockingLockId: lock.lockId,
        drafted: false,
      },
    };
  }

  let edit: EditOutcome | undefined;
  let release: Awaited<ReturnType<RoomTools["releaseLock"]>> | undefined;
  try {
    edit = await rt.editCell(args.elementId, op.value, op.baseVersion, args.artifactId, op.kind);
  } finally {
    release = await rt.releaseLock(lock.lockId);
  }
  return {
    ...(edit ?? { ok: false as const, error: "managed write did not run" }),
    coordination: {
      mode: "managed_lock",
      targetIds: [args.elementId],
      acquired: true,
      lockId: lock.lockId,
      released: release?.ok !== false,
      mergedDrafts: release?.merged?.length ?? 0,
      releaseReason: release?.reason,
    },
  };
}

async function writeBatchWithManagedLock(args: {
  ops: ScalarManagedOp[];
  reason?: string;
  artifactId?: string;
}, rt: RoomTools): Promise<Record<string, unknown>> {
  const prepared = await prepareManagedOps(args.ops, rt, args.artifactId);
  const ops = await withBaseVersions(prepared, rt, args.artifactId);
  const preflight = await unchangedSetOps({ ...args, ops }, rt);
  if (!preflight.activeOps.length) {
    const targetIds = args.ops.map((op) => op.elementId);
    return {
      ok: true,
      skipped: true,
      reason: "unchanged",
      results: preflight.skipped,
      coordination: {
        mode: "managed_lock_batch",
        targetIds,
        acquired: false,
        skipped: true,
        skippedCount: preflight.skipped.length,
      },
    };
  }
  const elementIds = preflight.activeOps.map((op) => op.elementId);
  const reason = args.reason?.trim() || `write ${elementIds.length} cell(s)`;
  const lock = await rt.proposeLock(elementIds, reason, args.artifactId);
  if (!lock.ok) {
    const canDraft = preflight.activeOps.every((op) => op.kind !== "create" && op.kind !== "delete") && !!lock.lockId;
    if (canDraft && lock.lockId) {
      const draft = await rt.createDraft(
        preflight.activeOps.map((op) => ({ elementId: op.elementId, value: op.value, baseVersion: op.baseVersion })),
        lock.lockId,
        `Managed-lock batch draft: ${reason}`,
        args.artifactId,
      );
      return {
        ok: false,
        locked: true,
        holder: lock.reason,
        drafted: true,
        draftId: draft.draftId,
        results: [],
        coordination: {
          mode: "managed_lock_batch",
          targetIds: args.ops.map((op) => op.elementId),
          acquired: false,
          blockingLockId: lock.lockId,
          drafted: true,
          skippedCount: preflight.skipped.length,
        },
      };
    }
    return {
      ok: false,
      locked: true,
      holder: lock.reason,
      drafted: false,
      results: [],
      coordination: {
        mode: "managed_lock_batch",
        targetIds: args.ops.map((op) => op.elementId),
        acquired: false,
        blockingLockId: lock.lockId,
        drafted: false,
        skippedCount: preflight.skipped.length,
      },
    };
  }

  const results: Array<(EditOutcome | SkippedEditOutcome) & { elementId: string }> = [...preflight.skipped];
  let release: Awaited<ReturnType<RoomTools["releaseLock"]>> | undefined;
  let fencedConflicts = false;
  try {
    const lockedCells = await rt.readRange(elementIds, args.artifactId);
    const lockedById = new Map(lockedCells.map((cell) => [cell.id, cell]));
    const stale = preflight.activeOps.flatMap((op) => {
      const current = lockedById.get(op.elementId);
      const actual = current?.version ?? 0;
      return actual === op.baseVersion
        ? []
        : [{
            ok: false as const,
            conflict: true as const,
            expected: op.baseVersion,
            actual,
            elementId: op.elementId,
          }];
    });
    if (stale.length > 0) {
      fencedConflicts = true;
      results.push(...stale);
    } else {
      for (const op of preflight.activeOps) {
        const edit = await rt.editCell(op.elementId, op.value, op.baseVersion, args.artifactId, op.kind);
        results.push({ ...edit, elementId: op.elementId });
        if (!edit.ok && !("pendingApproval" in edit && edit.pendingApproval)) break;
      }
    }
  } finally {
    release = await rt.releaseLock(lock.lockId);
  }
  if (fencedConflicts) {
    return {
      ok: false,
      conflict: true,
      results,
      coordination: {
        mode: "managed_lock_batch",
        targetIds: args.ops.map((op) => op.elementId),
        acquired: true,
        lockId: lock.lockId,
        released: release?.ok !== false,
        mergedDrafts: release?.merged?.length ?? 0,
        releaseReason: release?.reason,
        skippedCount: preflight.skipped.length,
        committedCount: 0,
        fence: "all_target_versions_before_first_write",
      },
    };
  }
  const accepted = results.length === args.ops.length && results.every((result) => result.ok || ("pendingApproval" in result && result.pendingApproval));
  const pendingApprovals = results.flatMap((result) =>
    "pendingApproval" in result && result.pendingApproval
      ? ["proposalId" in result ? result.proposalId : undefined]
      : []);
  return {
    ok: accepted,
    ...(pendingApprovals.length > 0
      ? { pendingApproval: true, proposalIds: pendingApprovals.filter((id): id is string => typeof id === "string") }
      : {}),
    results,
    coordination: {
      mode: "managed_lock_batch",
      targetIds: args.ops.map((op) => op.elementId),
      acquired: true,
      lockId: lock.lockId,
      released: release?.ok !== false,
      mergedDrafts: release?.merged?.length ?? 0,
      releaseReason: release?.reason,
      skippedCount: preflight.skipped.length,
    },
  };
}

const scalarOpInputObject = z.object({
  elementId: z.string().optional(),
  cellId: z.string().optional(),
  id: z.string().optional(),
  cell: z.string().optional(),
  cellKey: z.string().optional(),
  targetCell: z.string().optional(),
  target: z.string().optional(),
  targetId: z.string().optional(),
  element_id: z.string().optional(),
  cell_id: z.string().optional(),
  value: z.any().optional(),
  newValue: z.any().optional(),
  new_value: z.any().optional(),
  result: z.any().optional(),
  formula: z.string().nullish(),
  numFmt: z.string().nullish(),
  num_fmt: z.string().nullish(),
  numberFormat: z.string().nullish(),
  number_format: z.string().nullish(),
  fontColor: fontColorSchema.optional(),
  font_color: fontColorSchema.optional(),
  text: z.any().optional(),
  content: z.any().optional(),
  expectedValue: z.any().optional(),
  expected_value: z.any().optional(),
  baseVersion: z.coerce.number().int().optional(),
  base_version: z.coerce.number().int().optional(),
  currentVersion: z.coerce.number().int().optional(),
  current_version: z.coerce.number().int().optional(),
  version: z.coerce.number().int().optional(),
  kind: z.enum(["set", "create", "delete"]).optional(),
}).passthrough();

const writeLockedCellInputSchema = scalarOpInputObject.extend({
  reason: z.string().optional().describe("one short phrase shown in the room trace"),
  artifactId: z.string().optional(),
}).superRefine(addScalarOpIssues);

// Both room engines refuse a create for an id that exists; production agents only see these tools, not edit_cell.
const CREATE_DUPLICATE_GUIDANCE = " A \"create\" for an elementId that already exists never replaces it: the result is { ok:false, error:\"duplicate\" } (in a batch it may show as a conflict with expected 0 instead). Do not retry it as a create: use a fresh elementId for a new element, or read the cell and write it with kind \"set\" at its version.";

const WRITE_LOCKED_CELL_TOOL: AgentTool = {
  name: "write_locked_cell",
  description: "Production write path for a scalar, formula, or style-only cell. Optional fontColor accepts RGB/ARGB hex and is stored as canonical AARRGGBB; omission preserves an existing override. The runtime acquires the exact-cell lock, writes with CAS, releases in finally, and returns coordination evidence. Use this instead of propose_lock/edit_cell/release_lock when it is available." + CREATE_DUPLICATE_GUIDANCE,
  schema: writeLockedCellInputSchema,
  execute: (a: { elementId?: string; cellId?: string; value: unknown; baseVersion?: number; version?: number; reason?: string; kind?: "set" | "create" | "delete"; artifactId?: string }, rt) =>
    writeWithManagedLock({ ...a, ...normalizeScalarOp(a), reason: a.reason, artifactId: a.artifactId }, rt),
};

const scalarOpInputSchema = scalarOpInputObject.superRefine(addScalarOpIssues);

const scalarBatchSchema = z.object({
  reason: z.string().optional().describe("one short phrase shown in the room trace"),
  artifactId: z.string().optional(),
  ops: tolerantArray(scalarOpInputSchema, { min: 1, max: MAX_MANAGED_BATCH_OPS }).optional(),
  cells: tolerantArray(scalarOpInputSchema, { min: 1, max: MAX_MANAGED_BATCH_OPS }).optional(),
  elementIds: z.any().optional(),
  cellIds: z.any().optional(),
  ids: z.any().optional(),
  targets: z.any().optional(),
  targetCells: z.any().optional(),
  id: z.any().optional(),
  cell: z.any().optional(),
  targetCell: z.any().optional(),
  target: z.any().optional(),
  values: z.any().optional(),
  newValues: z.any().optional(),
  newValue: z.any().optional(),
  new_value: z.any().optional(),
  results: z.any().optional(),
  result: z.any().optional(),
  formulas: z.any().optional(),
  formula: z.any().optional(),
  numFmts: z.any().optional(),
  numFmt: z.any().optional(),
  numberFormats: z.any().optional(),
  numberFormat: z.any().optional(),
  fontColors: z.any().optional(),
  fontColor: z.any().optional(),
  text: z.any().optional(),
  content: z.any().optional(),
  expectedValue: z.any().optional(),
  baseVersions: z.any().optional(),
  base_versions: z.any().optional(),
  versions: z.any().optional(),
  base_version: z.any().optional(),
  currentVersions: z.any().optional(),
  currentVersion: z.any().optional(),
  kinds: z.any().optional(),
  kind: z.any().optional(),
}).superRefine((value, ctx) => {
  if (!hasNormalizableBatchOps(value, scalarParallelFields)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["ops"], message: "ops required" });
});

const scalarParallelFields: ParallelField[] = [
  { opKey: "formula", inputKeys: ["formulas", "formula"] },
  { opKey: "numFmt", inputKeys: ["numFmts", "numFmt", "numberFormats", "numberFormat"] },
  { opKey: "fontColor", inputKeys: ["fontColors", "fontColor"] },
];

const WRITE_LOCKED_CELLS_TOOL: AgentTool = {
  name: "write_locked_cells",
  description: "Production batch write path for scalar, formula, or style-only cells. Each op accepts value or formula plus an optional cached result, numFmt, and canonical fontColor. Style-only writes preserve the existing payload. The runtime acquires one exact-range lock, writes every op with CAS, releases in finally, and returns per-cell results plus coordination evidence. Prefer this over separate lock/edit/release calls for multi-cell work." + CREATE_DUPLICATE_GUIDANCE,
  schema: scalarBatchSchema,
  execute: (a: unknown, rt) => writeBatchWithManagedLock(normalizeBatchArgs(a, scalarParallelFields), rt),
};

const WRITE_LOCKED_CELL_RESULT_TOOL: AgentTool = {
  name: "write_locked_cell_result",
  description: "Production write path for ENRICH, CLASSIFY, RESOLVE, CAPTURE, and COMPUTE cells. The runtime acquires/releases the lock around an evidence-bearing CellPayload so the model spends one write call instead of separate lock/edit/release calls." + CREATE_DUPLICATE_GUIDANCE,
  schema: scalarOpInputObject.extend({
    status: cellStatusSchema.default("complete"),
    confidence: z.coerce.number().min(0).max(1).optional(),
    normalizedValue: z.any().optional(),
    formula: z.string().optional(),
    error: z.string().optional(),
    evidence: managedEvidenceArraySchema,
    reason: z.string().optional().describe("one short phrase shown in the room trace"),
    kind: z.enum(["set", "create"]).optional().describe("'set' updates an existing result cell; 'create' adds a new one"),
    artifactId: z.string().optional(),
  }).superRefine(addScalarOpIssues),
  execute: (a: {
    elementId?: string;
    cellId?: string;
    value: unknown;
    baseVersion?: number;
    version?: number;
    status: CellStatus;
    confidence?: number;
    normalizedValue?: unknown;
    formula?: string;
    fontColor?: string;
    error?: string;
    evidence: CellEvidence[];
    reason?: string;
    kind?: "set" | "create";
    artifactId?: string;
  }, rt) => {
    const op = normalizeScalarOp(a, false);
    const normalized = { ...a, ...op, kind: a.kind };
    return reviewedCellPayload(normalized as ResultManagedOp, rt).then((value) => writeWithManagedLock({ ...normalized, value }, rt));
  },
};

const resultParallelFields: ParallelField[] = [
  { opKey: "status", inputKeys: ["statuses", "status"] },
  { opKey: "confidence", inputKeys: ["confidences", "confidence"] },
  { opKey: "normalizedValue", inputKeys: ["normalizedValues", "normalizedValue"] },
  { opKey: "formula", inputKeys: ["formulas", "formula"] },
  { opKey: "fontColor", inputKeys: ["fontColors", "fontColor"] },
  { opKey: "error", inputKeys: ["errors", "error"] },
  { opKey: "evidence", inputKeys: ["evidences", "evidence"] },
];

const resultOpInputSchema = scalarOpInputObject.extend({
  status: cellStatusSchema.default("complete"),
  confidence: z.coerce.number().min(0).max(1).optional(),
  normalizedValue: z.any().optional(),
  formula: z.string().optional(),
  error: z.string().optional(),
  evidence: managedEvidenceArraySchema,
  kind: z.enum(["set", "create"]).optional(),
}).superRefine(addScalarOpIssues);

const resultBatchSchema = z.object({
  reason: z.string().optional().describe("one short phrase shown in the room trace"),
  artifactId: z.string().optional(),
  ops: tolerantArray(resultOpInputSchema, { min: 1, max: MAX_MANAGED_BATCH_OPS }).optional(),
  cells: tolerantArray(resultOpInputSchema, { min: 1, max: MAX_MANAGED_BATCH_OPS }).optional(),
  elementIds: z.any().optional(),
  cellIds: z.any().optional(),
  ids: z.any().optional(),
  targets: z.any().optional(),
  targetCells: z.any().optional(),
  id: z.any().optional(),
  cell: z.any().optional(),
  targetCell: z.any().optional(),
  target: z.any().optional(),
  values: z.any().optional(),
  newValues: z.any().optional(),
  newValue: z.any().optional(),
  new_value: z.any().optional(),
  results: z.any().optional(),
  result: z.any().optional(),
  text: z.any().optional(),
  content: z.any().optional(),
  expectedValue: z.any().optional(),
  baseVersions: z.any().optional(),
  base_versions: z.any().optional(),
  versions: z.any().optional(),
  base_version: z.any().optional(),
  currentVersions: z.any().optional(),
  currentVersion: z.any().optional(),
  statuses: z.any().optional(),
  status: z.any().optional(),
  confidences: z.any().optional(),
  confidence: z.any().optional(),
  normalizedValues: z.any().optional(),
  normalizedValue: z.any().optional(),
  formulas: z.any().optional(),
  formula: z.any().optional(),
  fontColors: z.any().optional(),
  fontColor: z.any().optional(),
  errors: z.any().optional(),
  error: z.any().optional(),
  evidences: z.any().optional(),
  evidence: z.any().optional(),
  kinds: z.any().optional(),
  kind: z.any().optional(),
}).superRefine((value, ctx) => {
  if (!hasNormalizableBatchOps(value, resultParallelFields)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["ops"], message: "ops required" });
});

const WRITE_LOCKED_CELL_RESULTS_TOOL: AgentTool = {
  name: "write_locked_cell_results",
  description: "Production batch write path for ENRICH, CLASSIFY, RESOLVE, CAPTURE, and COMPUTE cells. The runtime acquires one exact-range lock around evidence-bearing CellPayload writes, so the model spends one tool call for the range instead of separate lock/write/release calls." + CREATE_DUPLICATE_GUIDANCE,
  schema: resultBatchSchema,
  execute: async (a: unknown, rt) => {
    const normalized = normalizeBatchArgs(a, resultParallelFields, false);
    const ops = await mapWithManagedReviewConcurrency(normalized.ops, async (op) => {
      const raw = normalizeRawOp(op);
      const resultOp = {
        ...op,
        status: (raw.status as CellStatus | undefined) ?? "complete",
        confidence: raw.confidence === undefined ? undefined : Number(raw.confidence),
        normalizedValue: raw.normalizedValue,
        formula: typeof raw.formula === "string" ? raw.formula : undefined,
        error: typeof raw.error === "string" ? raw.error : undefined,
        evidence: arrayish(raw.evidence) as CellEvidence[],
        kind: op.kind === "create" ? "create" as const : "set" as const,
      };
      return { ...op, kind: resultOp.kind, value: await reviewedCellPayload(resultOp, rt) };
    });
    return writeBatchWithManagedLock({ reason: normalized.reason, artifactId: normalized.artifactId, ops }, rt);
  },
};

const workbookOperationSchema = z.object({
  elementId: z.string().min(1).describe("target cell id or A1 address"),
  baseVersion: z.coerce.number().int().optional(),
  value: z.any().optional(),
  formula: z.string().nullish(),
  result: z.any().optional(),
  numFmt: z.string().nullish(),
  fontColor: fontColorSchema.optional(),
});

const INSPECT_WORKBOOK_TOOL: AgentTool = {
  name: "inspect_workbook",
  description: "Inspect a workbook before planning edits. Combines the current artifact snapshot, semantic workbook search, and confirmed cell reads to distinguish edit targets from dependencies, detect formula errors/gaps/outliers, and recommend the smallest relevant reads. Use this before formula repair, workbook audit, or multi-cell calculation work. It never writes.",
  schema: z.object({
    instruction: z.string().min(1).describe("the complete workbook task to plan"),
    artifactId: z.string().optional().describe("the workbook id from list_artifacts; omit for the primary workbook"),
    query: z.string().optional().describe("optional focused semantic search query; defaults to instruction"),
    maxCells: z.coerce.number().int().min(12).max(200).optional().default(80),
  }),
  execute: async (a: { instruction: string; artifactId?: string; query?: string; maxCells?: number }, rt) => {
    const snapshot = await rt.snapshot(a.artifactId);
    const sheet = snapshot.artifactId;
    const snapshotCells = observedCellsFromSnapshot(snapshot);
    const searchHits = await rt.searchSheetContext(a.query?.trim() || a.instruction, sheet, 20);
    const searchIds = searchHits.flatMap((hit) => hit.kind === "cell" ? [hit.elementId] : hit.elementIds);
    const readIds = [...new Set(searchIds)].slice(0, Math.max(12, Math.min(200, a.maxCells ?? 80)));
    const confirmed = readIds.length ? await rt.readRange(readIds, sheet) : [];
    const cells = mergeWorkbookCells(snapshotCells, confirmed.map((cell) => observedCell(sheet, cell.id, cell.value, cell.version)));
    const inspection = await verifiedWorkbookInspection(rt, a.instruction, sheet)
      ?? inspectWorkbookTask({ instruction: a.instruction, sheetNames: [sheet], cells });
    const structuralRepair = await workbookStructureRepairContract(rt, a.instruction, sheet);
    const selected = selectWorkbookTaskCells({
      inspection,
      cells,
      maxCells: Math.max(12, Math.min(200, a.maxCells ?? 80)),
    });
    return {
      ok: true,
      artifactId: sheet,
      artifactVersion: snapshot.version,
      inspectedCellCount: cells.length,
      confirmedSearchCellCount: confirmed.length,
      cells: selected.map((cell) => ({
        elementId: cell.address,
        value: cell.value,
        version: cell.version,
        ...(cell.formula ? { formula: cell.formula } : {}),
        ...(cell.numFmt ? { numFmt: cell.numFmt } : {}),
        ...(cell.fontColor ? { fontColor: cell.fontColor } : {}),
      })),
      inspection,
      ...(structuralRepair ? { structuralRepair } : {}),
    };
  },
};

const VERIFY_WORKBOOK_TOOL: AgentTool = {
  name: "verify_workbook",
  description: "Preflight a workbook edit plan or verify completed writes by re-reading every target. Set afterWrite=false before writing to reject wrong targets, formula-to-scalar loss, broken references, self-reference, and duplicate writes. After managed writes, call again with afterWrite=true (default) to confirm values, formulas, formats, and versions. A needs_repair result includes concrete repair guidance.",
  schema: z.object({
    instruction: z.string().min(1).describe("the complete workbook task being verified"),
    artifactId: z.string().optional().describe("the workbook id from list_artifacts; omit for the primary workbook"),
    operations: tolerantArray(workbookOperationSchema, { min: 1 }),
    afterWrite: z.coerce.boolean().optional().default(true),
  }),
  execute: async (a: {
    instruction: string;
    artifactId?: string;
    operations: Array<{ elementId: string; baseVersion?: number; value?: unknown; formula?: string; result?: unknown; numFmt?: string; fontColor?: string }>;
    afterWrite?: boolean;
  }, rt) => {
    const snapshot = await rt.snapshot(a.artifactId);
    const sheet = snapshot.artifactId;
    const elementIds = [...new Set(a.operations.map((operation) => operation.elementId))];
    const searchHits = await rt.searchSheetContext(a.instruction, sheet, 20);
    const contextIds = searchHits.flatMap((hit) => hit.kind === "cell" ? [hit.elementId] : hit.elementIds);
    const confirmedIds = [...new Set([...elementIds, ...contextIds])];
    const confirmed = await rt.readRange(confirmedIds, sheet);
    const targetVersions = new Map(elementIds.map((elementId, index) => [elementId, confirmed[index]?.version]));
    // A target without a version is a cell that does not exist yet — a first write to a
    // blank sheet. That is a CREATE (the managed write path defaults creates to
    // baseVersion 0), not a coverage failure: failing preflight here deadlocks blank
    // sheets, because no re-read can ever version a cell that nothing may write.
    const newCellTargets = elementIds.filter((elementId) => !Number.isInteger(targetVersions.get(elementId)));
    const targetsWithStaleVersions = a.operations.flatMap((operation) => {
      const currentVersion = targetVersions.get(operation.elementId);
      return operation.baseVersion !== undefined && currentVersion !== undefined && operation.baseVersion !== currentVersion
        ? [{ elementId: operation.elementId, expected: operation.baseVersion, actual: currentVersion }]
        : [];
    });
    const cells = mergeWorkbookCells(
      observedCellsFromSnapshot(snapshot),
      confirmed.map((cell) => observedCell(sheet, cell.id, cell.value, cell.version)),
    );
    const inspection = await verifiedWorkbookInspection(rt, a.instruction, sheet)
      ?? inspectWorkbookTask({ instruction: a.instruction, sheetNames: [sheet], cells });
    const operations: WorkbookPlanOperation[] = a.operations.map((operation) => ({
      op: "set_cell",
      sheet,
      cell: operation.elementId,
      ...(Object.prototype.hasOwnProperty.call(operation, "value") ? { value: operation.value } : {}),
      ...(operation.formula ? { formula: operation.formula } : {}),
      ...(Object.prototype.hasOwnProperty.call(operation, "result") ? { result: operation.result } : {}),
      ...(operation.numFmt ? { numFmt: operation.numFmt } : {}),
      ...(operation.fontColor ? { fontColor: normalizeSpreadsheetFontColor(operation.fontColor) } : {}),
    }));
    const plan = verifyWorkbookPlan({
      instruction: a.instruction,
      inspection,
      cells,
      sheetNames: [sheet],
      operations,
      afterWrite: a.afterWrite !== false,
    });
    const candidate = a.afterWrite === false
      ? undefined
      : verifyWorkbookValues({ cells, checks: checksForWorkbookOperations(operations) });
    const versionCoveragePassed = a.afterWrite !== false || targetsWithStaleVersions.length === 0;
    const status = plan.status === "passed" && (!candidate || candidate.status === "passed") && versionCoveragePassed
      ? "passed" as const
      : "needs_repair" as const;
    const approvedOperations = a.afterWrite === false && status === "passed"
      ? a.operations.map((operation) => ({
        ...operation,
        baseVersion: targetVersions.get(operation.elementId) ?? 0,
      }))
      : undefined;
    return {
      ok: status === "passed",
      status,
      artifactId: sheet,
      phase: a.afterWrite === false ? "preflight" : "post_write",
      plan,
      ...(approvedOperations ? { approvedOperations } : {}),
      ...(candidate ? { candidate } : {}),
      ...(a.afterWrite === false && newCellTargets.length > 0 ? { newCellTargets } : {}),
      repairPrompt: [
        ...plan.issues.map((issue) => `${issue.kind}: ${issue.repair}`),
        ...(targetsWithStaleVersions.length > 0
          ? [`stale_target_version: Re-inspect ${targetsWithStaleVersions.map((target) => `${target.elementId} (expected ${target.expected}, actual ${target.actual})`).join(", ")} before approving this write plan.`]
          : []),
        ...(candidate?.repairPrompt ? [candidate.repairPrompt] : []),
      ].join("\n") || undefined,
    };
  },
};

type VerifiedWorkbookInspectionProvider = RoomTools & {
  verifiedWorkbookInspection?: (args: {
    instruction: string;
    artifactId: string;
  }) => WorkbookTaskInspection | undefined | Promise<WorkbookTaskInspection | undefined>;
};

async function verifiedWorkbookInspection(
  rt: RoomTools,
  instruction: string,
  artifactId: string,
): Promise<WorkbookTaskInspection | undefined> {
  const provider = rt as VerifiedWorkbookInspectionProvider;
  if (typeof provider.verifiedWorkbookInspection !== "function") return undefined;
  const inspection = await provider.verifiedWorkbookInspection({ instruction, artifactId });
  return inspection?.schema === 1 ? inspection : undefined;
}

type WorkbookStructureRepairContract = {
  schema: 1;
  status: "complete";
  basis: "visible_workbook_invariants";
  repairId: string;
  kind: string;
  sheet: string;
  operationCount: number;
  evidence?: string[];
};

type WorkbookStructureRepairProvider = RoomTools & {
  workbookStructureRepairContract?: (args: {
    instruction: string;
    artifactId?: string;
  }) => unknown | Promise<unknown>;
  executeWorkbookStructureRepair?: (args: {
    instruction: string;
    artifactId?: string;
    repairId: string;
  }) => unknown | Promise<unknown>;
};

async function workbookStructureRepairContract(
  rt: RoomTools,
  instruction: string,
  artifactId?: string,
): Promise<WorkbookStructureRepairContract | undefined> {
  const provider = rt as WorkbookStructureRepairProvider;
  if (typeof provider.workbookStructureRepairContract !== "function") return undefined;
  const value = await provider.workbookStructureRepairContract({ instruction, artifactId });
  const record = workbookRecord(value);
  return record?.schema === 1
    && record.status === "complete"
    && record.basis === "visible_workbook_invariants"
    && typeof record.repairId === "string"
    && typeof record.kind === "string"
    && typeof record.sheet === "string"
    && typeof record.operationCount === "number"
    ? value as WorkbookStructureRepairContract
    : undefined;
}

export const EXECUTE_WORKBOOK_STRUCTURE_REPAIR_TOOL_NAME = "execute_workbook_structure_repair" as const;

export const EXECUTE_WORKBOOK_STRUCTURE_REPAIR_TOOL: AgentTool = {
  name: EXECUTE_WORKBOOK_STRUCTURE_REPAIR_TOOL_NAME,
  description: "Execute a complete, agent-visible structural workbook repair contract after inspection. This is capability-gated and only accepts a repairId issued by the current room; it cannot invent row operations or bypass workbook verification.",
  schema: z.object({
    instruction: z.string().min(1).describe("the complete workbook task being repaired"),
    artifactId: z.string().optional().describe("the workbook sheet containing the structural defect"),
    repairId: z.string().min(1).describe("the exact visible-invariant repairId returned by inspect_workbook"),
  }),
  execute: async (a: { instruction: string; artifactId?: string; repairId: string }, rt) => {
    const provider = rt as WorkbookStructureRepairProvider;
    if (typeof provider.executeWorkbookStructureRepair !== "function") {
      return {
        ok: false,
        status: "unsupported",
        error: "This room does not expose governed structural workbook mutations.",
      };
    }
    const contract = await workbookStructureRepairContract(rt, a.instruction, a.artifactId);
    if (!contract || contract.repairId !== a.repairId) {
      return {
        ok: false,
        status: "needs_repair",
        error: "The structural repair contract is missing, stale, or does not match this workbook.",
      };
    }
    return provider.executeWorkbookStructureRepair(a);
  },
};

export const EXECUTE_VERIFIED_WORKBOOK_PLAN_TOOL: AgentTool = {
  name: "execute_verified_workbook_plan",
  description: "Execute the complete high-confidence plan already identified by inspect_workbook without echoing every formula through the model. This tool re-inspects visible workbook evidence, refuses ambiguous or incomplete plans, preflights the exact operations, writes through managed locks and CAS, and post-verifies every target. Use it after inspect_workbook when that inspection returns exact formulaFillSuggestions, formulaRepairSuggestions, or valueSuggestions for a multi-cell task.",
  schema: z.object({
    instruction: z.string().min(1).describe("the complete workbook task; this remains the scope boundary"),
    artifactId: z.string().optional().describe("the inspected workbook artifact id"),
    query: z.string().optional().describe("optional focused inspection query"),
    maxCells: z.coerce.number().int().min(12).max(200).optional().default(200),
    reason: z.string().optional().describe("one short phrase shown in the room trace"),
  }),
  execute: async (a: {
    instruction: string;
    artifactId?: string;
    query?: string;
    maxCells?: number;
    reason?: string;
  }, rt) => {
    const inspectResult = await INSPECT_WORKBOOK_TOOL.execute({
      instruction: a.instruction,
      ...(a.artifactId ? { artifactId: a.artifactId } : {}),
      ...(a.query ? { query: a.query } : {}),
      maxCells: a.maxCells ?? 200,
    }, rt);
    const inspected = workbookRecord(inspectResult);
    const artifactId = typeof inspected?.artifactId === "string" ? inspected.artifactId : a.artifactId;
    const inspection = workbookRecord(inspected?.inspection) as WorkbookTaskInspection | undefined;
    if (!inspected || inspected.ok !== true || !artifactId || !inspection) {
      return {
        ok: false,
        status: "blocked",
        error: "workbook_inspection_unavailable",
        repairPrompt: "Run inspect_workbook on the target artifact and confirm that it returns a structured inspection.",
        phases: {
          inspect: { status: "failed", receiptHash: stableTraceHash(inspectResult) },
          plan: { status: "skipped", operationCount: 0 },
          preflight: { status: "skipped" },
          write: { status: "skipped" },
          verify: { status: "skipped" },
        },
      };
    }

    const suggested = buildWorkbookSuggestedPlan(inspection, artifactId);
    if (suggested.conflicts.length > 0) {
      return {
        ok: false,
        status: "needs_repair",
        artifactId,
        error: "ambiguous_workbook_plan",
        conflicts: suggested.conflicts,
        repairPrompt: `Resolve conflicting high-confidence suggestions for ${suggested.conflicts.map((conflict) => conflict.elementId).join(", ")} before writing.`,
        phases: {
          inspect: workbookInspectSummary(inspectResult),
          plan: { status: "needs_repair", operationCount: suggested.operations.length, conflictCount: suggested.conflicts.length },
          preflight: { status: "skipped" },
          write: { status: "skipped" },
          verify: { status: "skipped" },
        },
      };
    }
    if (suggested.operations.length === 0) {
      const alreadySatisfied = inspection.allowEmptyPlan || inspection.mutatingTask === false;
      return {
        ok: alreadySatisfied,
        status: alreadySatisfied ? "completed" : "needs_repair",
        artifactId,
        operationCount: 0,
        changedTargetCount: 0,
        alreadySatisfied,
        ...(alreadySatisfied ? { workflowComplete: true } : {
          error: "no_high_confidence_workbook_plan",
          repairPrompt: "The visible workbook evidence does not support a complete high-confidence edit plan. Inspect narrower target/dependency ranges before writing.",
        }),
        phases: {
          inspect: workbookInspectSummary(inspectResult),
          plan: { status: alreadySatisfied ? "completed" : "needs_repair", operationCount: 0, conflictCount: 0 },
          preflight: { status: "skipped" },
          write: { status: "skipped" },
          verify: { status: "skipped" },
        },
      };
    }

    const current = await rt.readRange(suggested.operations.map((operation) => operation.elementId), artifactId);
    const currentById = new Map(current.map((cell) => [cell.id, cell]));
    const fullOperations = suggested.operations.map((operation) => ({
      ...operation,
      ...(currentById.get(operation.elementId)?.version === undefined
        ? {}
        : { baseVersion: currentById.get(operation.elementId)!.version }),
    }));
    const operations = fullOperations
      .filter((operation) => !workbookOperationAlreadySatisfied(operation, currentById.get(operation.elementId)?.value))
      .map((operation) => ({ ...operation }));
    if (operations.length === 0) {
      const verificationResult = await VERIFY_WORKBOOK_TOOL.execute({
        instruction: a.instruction,
        artifactId,
        operations: fullOperations,
        afterWrite: true,
      }, rt);
      const verify = workbookVerificationSummary(verificationResult);
      const verified = verify.status === "passed";
      return {
        ok: verified,
        status: verified ? "completed" : "needs_repair",
        artifactId,
        operationCount: fullOperations.length,
        changedTargetCount: 0,
        alreadySatisfied: true,
        workflowComplete: verified,
        ...(verified ? {} : {
          error: "workbook_noop_verification_failed",
          repairPrompt: workbookRecord(verificationResult)?.repairPrompt,
        }),
        phases: {
          inspect: workbookInspectSummary(inspectResult),
          plan: workbookPlanSummary(fullOperations),
          preflight: { status: "skipped", reason: "already_satisfied" },
          write: { status: "skipped", reason: "already_satisfied" },
          verify: { ...verify, reason: "already_satisfied" },
        },
      };
    }

    // Filename-led audits deliberately cap each independently verified edit set
    // at eight cells. A complete structural contract may be larger, so retain
    // that guard by preflighting and post-verifying deterministic chunks rather
    // than weakening the audit bound or asking the model to truncate the plan.
    const maxBatchSize = inspection.auditFocus ? 8 : fullOperations.length;
    const fullOperationBatches = chunkWorkbookOperations(fullOperations, maxBatchSize);
    const changedByElementId = new Map(operations.map((operation) => [operation.elementId, operation]));
    const preflightSummaries: Record<string, unknown>[] = [];
    for (const batch of fullOperationBatches) {
      const result = await VERIFY_WORKBOOK_TOOL.execute({
        instruction: a.instruction,
        artifactId,
        operations: batch,
        afterWrite: false,
      }, rt);
      const summary = workbookVerificationSummary(result);
      preflightSummaries.push(summary);
      if (summary.status !== "passed") {
        return {
          ok: false,
          status: "needs_repair",
          artifactId,
          operationCount: fullOperations.length,
          changedTargetCount: 0,
          error: "workbook_preflight_rejected",
          repairPrompt: workbookRecord(result)?.repairPrompt,
          phases: {
            inspect: workbookInspectSummary(inspectResult),
            plan: workbookPlanSummary(fullOperations),
            preflight: aggregateWorkbookVerificationSummaries(preflightSummaries, fullOperationBatches.length),
            write: { status: "skipped" },
            verify: { status: "skipped" },
          },
        };
      }
    }

    const writeSummaries: Array<Record<string, unknown> & { status: string; committedCount: number }> = [];
    const verificationResults: unknown[] = [];
    const verificationSummaries: Record<string, unknown>[] = [];
    let changedTargetCount = 0;
    for (const batch of fullOperationBatches) {
      const changedBatch = batch.flatMap((operation) => {
        const changed = changedByElementId.get(operation.elementId);
        return changed ? [changed] : [];
      });
      if (changedBatch.length > 0) {
        const writeResult = await WRITE_LOCKED_CELLS_TOOL.execute({
          artifactId,
          reason: a.reason?.trim() || "execute verified workbook plan",
          ops: changedBatch,
        }, rt);
        const write = workbookWriteSummary(writeResult, changedBatch);
        writeSummaries.push(write);
        changedTargetCount += write.committedCount;
        if (write.status !== "completed") {
          const pendingApproval = write.status === "pending_approval";
          return {
            ok: false,
            status: pendingApproval ? "pending_approval" : "blocked",
            artifactId,
            operationCount: fullOperations.length,
            changedTargetCount,
            error: pendingApproval ? "workbook_plan_pending_approval" : "managed_workbook_write_blocked",
            repairPrompt: pendingApproval
              ? "Wait for the host to approve or reject the proposed workbook edits; do not report them as committed."
              : "Resolve the managed-lock, draft, or CAS state before post-write verification.",
            phases: {
              inspect: workbookInspectSummary(inspectResult),
              plan: workbookPlanSummary(fullOperations),
              preflight: aggregateWorkbookVerificationSummaries(preflightSummaries, fullOperationBatches.length),
              write: aggregateWorkbookWriteSummaries(writeSummaries, operations.length, fullOperationBatches.length),
              verify: aggregateWorkbookVerificationSummaries(verificationSummaries, fullOperationBatches.length),
            },
          };
        }
      }

      const verificationResult = await VERIFY_WORKBOOK_TOOL.execute({
        instruction: a.instruction,
        artifactId,
        operations: batch,
        afterWrite: true,
      }, rt);
      const verify = workbookVerificationSummary(verificationResult);
      verificationResults.push(verificationResult);
      verificationSummaries.push(verify);
      if (verify.status !== "passed") {
        return {
          ok: false,
          status: "needs_repair",
          artifactId,
          operationCount: fullOperations.length,
          changedTargetCount,
          error: "workbook_post_write_verification_failed",
          repairPrompt: workbookRecord(verificationResult)?.repairPrompt,
          phases: {
            inspect: workbookInspectSummary(inspectResult),
            plan: workbookPlanSummary(fullOperations),
            preflight: aggregateWorkbookVerificationSummaries(preflightSummaries, fullOperationBatches.length),
            write: aggregateWorkbookWriteSummaries(writeSummaries, operations.length, fullOperationBatches.length),
            verify: aggregateWorkbookVerificationSummaries(verificationSummaries, fullOperationBatches.length),
          },
        };
      }
    }

    const preflight = aggregateWorkbookVerificationSummaries(preflightSummaries, fullOperationBatches.length);
    const write = aggregateWorkbookWriteSummaries(writeSummaries, operations.length, fullOperationBatches.length);
    const verify = aggregateWorkbookVerificationSummaries(verificationSummaries, fullOperationBatches.length);
    const completed = verificationSummaries.length === fullOperationBatches.length
      && verificationSummaries.every((summary) => summary.status === "passed");
    return {
      ok: completed,
      status: completed ? "completed" : "needs_repair",
      artifactId,
      operationCount: fullOperations.length,
      changedTargetCount,
      approvalBoundary: "RoomTools managed lock and compare-and-set",
      workflowComplete: completed,
      ...(completed ? { nextAction: "Return the final answer. Do not call another workbook tool." } : {
        error: "workbook_post_write_verification_failed",
        repairPrompt: verificationResults
          .map((result) => workbookRecord(result)?.repairPrompt)
          .find((prompt) => typeof prompt === "string"),
      }),
      phases: {
        inspect: workbookInspectSummary(inspectResult),
        plan: workbookPlanSummary(fullOperations),
        preflight,
        write,
        verify,
      },
    };
  },
};

function chunkWorkbookOperations<T>(operations: T[], maxBatchSize: number): T[][] {
  const size = Math.max(1, Math.trunc(maxBatchSize));
  const batches: T[][] = [];
  for (let index = 0; index < operations.length; index += size) {
    batches.push(operations.slice(index, index + size));
  }
  return batches;
}

function aggregateWorkbookVerificationSummaries(
  summaries: Record<string, unknown>[],
  expectedBatchCount: number,
): Record<string, unknown> {
  const passed = summaries.length === expectedBatchCount && summaries.every((summary) => summary.status === "passed");
  return {
    status: passed ? "passed" : "needs_repair",
    receiptHash: stableTraceHash(summaries),
    issueCount: summaries.reduce((total, summary) => total + Number(summary.issueCount ?? 0), 0),
    checkedCount: summaries.reduce((total, summary) => total + Number(summary.checkedCount ?? 0), 0),
    batchCount: summaries.length,
    expectedBatchCount,
    batches: summaries,
  };
}

function aggregateWorkbookWriteSummaries(
  summaries: Array<Record<string, unknown> & { status: string; committedCount: number }>,
  targetCount: number,
  expectedBatchCount: number,
): Record<string, unknown> & { status: string; committedCount: number } {
  const blocked = summaries.some((summary) => summary.status === "blocked");
  const pendingApproval = summaries.some((summary) => summary.status === "pending_approval");
  const committedCount = summaries.reduce((total, summary) => total + summary.committedCount, 0);
  return {
    status: blocked ? "blocked" : pendingApproval ? "pending_approval" : "completed",
    receiptHash: stableTraceHash(summaries),
    targetCount,
    committedCount,
    skippedCount: summaries.reduce((total, summary) => total + Number(summary.skippedCount ?? 0), 0),
    failedCount: summaries.reduce((total, summary) => total + Number(summary.failedCount ?? 0), 0),
    batchCount: summaries.length,
    expectedBatchCount,
    batches: summaries,
  };
}

function workbookRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function workbookInspectSummary(result: unknown): Record<string, unknown> {
  const record = workbookRecord(result);
  const inspection = workbookRecord(record?.inspection);
  return {
    status: record?.ok === true ? "completed" : "failed",
    receiptHash: stableTraceHash(result),
    inspectedCellCount: record?.inspectedCellCount ?? 0,
    findingCount: Array.isArray(inspection?.findings) ? inspection.findings.length : 0,
    targetBandCount: Array.isArray(inspection?.targetBands) ? inspection.targetBands.length : 0,
  };
}

function workbookPlanSummary(operations: Array<WorkbookSuggestedPlanOperation & { baseVersion?: number }>): Record<string, unknown> {
  return {
    status: "completed",
    operationCount: operations.length,
    conflictCount: 0,
    planHash: stableTraceHash(operations),
    targets: operations.map((operation) => operation.elementId),
  };
}

function workbookVerificationSummary(result: unknown): Record<string, unknown> {
  const record = workbookRecord(result);
  const plan = workbookRecord(record?.plan);
  const candidate = workbookRecord(record?.candidate);
  return {
    status: record?.status === "passed" ? "passed" : "needs_repair",
    receiptHash: stableTraceHash(result),
    issueCount: Number(plan?.issueCount ?? 0) + Number(candidate?.issueCount ?? 0),
    checkedCount: candidate?.checkedCount ?? (plan?.checks ? workbookRecord(plan.checks)?.operationCount : undefined) ?? 0,
    ...(record?.status === "passed" ? {} : { repairPrompt: record?.repairPrompt }),
  };
}

function workbookWriteSummary(
  result: unknown,
  operations: Array<WorkbookSuggestedPlanOperation & { baseVersion?: number }>,
): Record<string, unknown> & { status: string; committedCount: number } {
  const record = workbookRecord(result);
  const results = Array.isArray(record?.results) ? record.results.map(workbookRecord).filter(Boolean) as Record<string, unknown>[] : [];
  const committed = results.filter((entry) => entry.ok === true && entry.skipped !== true);
  const skipped = results.filter((entry) => entry.skipped === true);
  const pending = results.filter((entry) => entry.pendingApproval === true);
  const failed = results.filter((entry) => entry.ok !== true && entry.pendingApproval !== true);
  const pendingApproval = record?.pendingApproval === true || pending.length > 0;
  const completed = record?.ok === true && !pendingApproval && record.drafted !== true && failed.length === 0;
  return {
    status: completed ? "completed" : pendingApproval ? "pending_approval" : "blocked",
    receiptHash: stableTraceHash(result),
    targetCount: operations.length,
    committedCount: committed.length || (completed && results.length === 0 ? operations.length : 0),
    skippedCount: skipped.length,
    failedCount: failed.length,
    mutationReceiptIds: results.flatMap((entry) => typeof entry.mutationReceiptId === "string" ? [entry.mutationReceiptId] : []),
    coordination: record?.coordination,
    ...(pendingApproval ? {
      pendingApproval: true,
      proposalIds: pending.flatMap((entry) => typeof entry.proposalId === "string" ? [entry.proposalId] : []),
    } : {}),
    ...(record?.drafted === true ? { drafted: true, draftId: record.draftId } : {}),
  };
}

function workbookOperationAlreadySatisfied(operation: WorkbookSuggestedPlanOperation, rawValue: unknown): boolean {
  const record = workbookRecord(rawValue);
  const formula = typeof record?.formula === "string" ? record.formula : undefined;
  const fontColorMatches = !operation.fontColor
    || normalizeSpreadsheetFontColor(record?.fontColor) === normalizeSpreadsheetFontColor(operation.fontColor);
  if (operation.formula) {
    return normalizeWorkbookFormula(formula) === normalizeWorkbookFormula(operation.formula)
      && (!operation.numFmt || record?.numFmt === operation.numFmt)
      && fontColorMatches;
  }
  const scalar = record && Object.prototype.hasOwnProperty.call(record, "value") ? record.value : rawValue;
  const valueMatches = !Object.prototype.hasOwnProperty.call(operation, "value")
    || payloadsEquivalent(scalar, operation.value);
  return valueMatches
    && (!operation.numFmt || record?.numFmt === operation.numFmt)
    && fontColorMatches;
}

function normalizeWorkbookFormula(value: string | undefined): string | undefined {
  const normalized = value?.trim().replace(/^=/, "").replace(/\s+/g, "").toUpperCase();
  return normalized || undefined;
}

function observedCellsFromSnapshot(snapshot: Awaited<ReturnType<RoomTools["snapshot"]>>): WorkbookObservedCell[] {
  const sheet = snapshot.artifactId;
  if (snapshot.elements?.length) {
    return snapshot.elements.map((element) => observedCell(sheet, element.id, element.value, element.version));
  }
  return snapshot.rows.flatMap((row) => Object.entries(row.cells).map(([columnId, cell]) =>
    observedCell(sheet, `${row.rowId}__${columnId}`, cell.value, cell.version)));
}

function observedCell(sheet: string, address: string, rawValue: unknown, version?: number): WorkbookObservedCell {
  const record = rawValue && typeof rawValue === "object" && !Array.isArray(rawValue)
    ? rawValue as Record<string, unknown>
    : undefined;
  const payload = record && "value" in record ? record : undefined;
  const formula = typeof record?.formula === "string" ? record.formula : undefined;
  const numFmt = typeof record?.numFmt === "string" ? record.numFmt : undefined;
  const fontColor = normalizeSpreadsheetFontColor(record?.fontColor);
  return {
    sheet,
    address,
    value: payload ? payload.value : rawValue,
    ...(formula ? { formula } : {}),
    ...(numFmt ? { numFmt } : {}),
    ...(fontColor ? { fontColor } : {}),
    ...(version === undefined ? {} : { version }),
  };
}

function mergeWorkbookCells(...groups: WorkbookObservedCell[][]): WorkbookObservedCell[] {
  const cells = new Map<string, WorkbookObservedCell>();
  for (const group of groups) {
    for (const cell of group) cells.set(workbookCellKey(cell.sheet, cell.address), cell);
  }
  return [...cells.values()];
}


export const ROOM_TOOLS: AgentTool[] = [
  INSPECT_WORKBOOK_TOOL,
  VERIFY_WORKBOOK_TOOL,
  EXECUTE_WORKBOOK_STRUCTURE_REPAIR_TOOL,
  {
    name: "read_range",
    description: "Read the current value + version of specific cells. Works even on LOCKED cells (locked = read-only, not invisible). Call this before editing, and again after any conflict. Defaults to the primary file ONLY. For uploaded source workbooks or any non-primary file, you MUST pass artifactId from list_artifacts; A1-style ids like A1/B2 without artifactId usually read the blank Sheet 1 and are wrong. If you omit elementIds, the tool returns a bounded artifact sample and instructions instead of dumping the file.",
    schema: z.object({ elementIds: tolerantArray(z.string(), { singleString: true }).optional().default([]).describe("cell ids, e.g. ['r_rev__variance','r_cogs__variance'] or uploaded workbook cells ['A1','B2']; a single id string is accepted and coerced to a one-cell read"), artifactId: z.string().optional().describe("another file's id from list_artifacts; REQUIRED for uploaded source workbooks and other non-primary files") }),
    execute: (a: { elementIds?: string[]; artifactId?: string }, rt) => rt.readRange(a.elementIds ?? [], a.artifactId),
  },
  {
    name: "search_sheet_context",
    description: "Search a spreadsheet's header-prepended semantic cell summaries and structural sub-grid chunks. Use this before reading/editing large uploaded sheets so you find relevant cells without dumping the full grid. For uploaded workbooks, pass artifactId from list_artifacts; otherwise you search only the primary blank Sheet 1. Returns cell hits with elementId/coordinate and chunk hits with elementIds.",
    schema: z.object({
      query: z.string().describe("business terms to search, e.g. 'software API fees cost' or 'ARR metric'"),
      artifactId: z.string().optional().describe("another file's id from list_artifacts; omit for the primary file"),
      limit: z.number().int().min(1).max(20).optional(),
    }),
    execute: (a: { query: string; artifactId?: string; limit?: number }, rt) => rt.searchSheetContext(a.query, a.artifactId, a.limit),
  },
  {
    name: "propose_lock",
    description: "Claim an affected range: make these cells read-only for everyone else while you edit. Returns { ok:true, lockId } or { ok:false } if already locked (then read + create_draft instead of waiting).",
    schema: z.object({ elementIds: tolerantArray(z.string(), { singleString: true }), reason: z.string().describe("one short phrase, shown to the room"), artifactId: z.string().optional() }),
    execute: (a: { elementIds: string[]; reason: string; artifactId?: string }, rt) => rt.proposeLock(a.elementIds, a.reason, a.artifactId),
  },
  {
    name: "edit_cell",
    description: "Write an element value with optimistic concurrency control. Works on ANY artifact: a spreadsheet cell, a note's `doc` body, or a post-it on a wall. baseVersion MUST be the version you last read for that element. `kind` defaults to \"set\" (update an existing element); pass \"create\" to ADD a new element (e.g. a new post-it — use a fresh elementId and baseVersion 0), or \"delete\" to remove one. Returns { ok:true, version } on success, or { ok:false, conflict:true, actual:N } if it changed since you read it — read_range again and retry with version N. Never ignore a conflict. A \"create\" whose elementId already exists returns { ok:false, error:\"duplicate\" } and writes nothing: do not retry that create; for a new element pick a different fresh elementId, or to change the existing one read_range and send kind \"set\" with its version. If the room is in REVIEW MODE, the result is { ok:false, pendingApproval:true, proposalId } — that is SUCCESS (your proposal is filed for the host to approve): do NOT retry that write, move on to the next cell.",
    schema: z.object({ elementId: z.string(), value: z.any(), baseVersion: z.coerce.number().int(), kind: z.enum(["set", "create", "delete"]).optional().describe("'set' (default) updates an existing element; 'create' adds a new one; 'delete' removes one"), artifactId: z.string().optional() }),
    execute: (a: { elementId: string; value: unknown; baseVersion: number; kind?: "set" | "create" | "delete"; artifactId?: string }, rt) => rt.editCell(a.elementId, a.value, a.baseVersion, a.artifactId, a.kind),
  },
  {
    name: "write_cell_result",
    description: "Write an agent-produced dataframe result as { value, status, evidence[], confidence }. Use this for ENRICH, CLASSIFY, RESOLVE, CAPTURE, and COMPUTE cells instead of scalar edit_cell. baseVersion MUST be the version you last read. `kind` defaults to \"set\"; pass \"create\" when adding a new row/cell (an elementId that already exists returns error \"duplicate\"; handle it as edit_cell describes).",
    schema: z.object({
      elementId: z.string(),
      value: z.any(),
      baseVersion: z.coerce.number().int(),
      status: cellStatusSchema.default("complete"),
      confidence: z.coerce.number().min(0).max(1).optional(),
      normalizedValue: z.any().optional(),
      formula: z.string().optional(),
      error: z.string().optional(),
      evidence: managedEvidenceArraySchema,
      kind: z.enum(["set", "create"]).optional().describe("'set' updates an existing result cell; 'create' adds a new one"),
      artifactId: z.string().optional().describe("another file's id from list_artifacts; omit for the primary file"),
    }),
    execute: (a: {
      elementId: string;
      value: unknown;
      baseVersion: number;
      status: CellStatus;
      confidence?: number;
      normalizedValue?: unknown;
      formula?: string;
      error?: string;
      evidence: CellEvidence[];
      kind?: "set" | "create";
      artifactId?: string;
    }, rt) => reviewedCellPayload(a, rt).then((value) => rt.editCell(a.elementId, value, a.baseVersion, a.artifactId, a.kind)),
  },
  {
    name: "list_artifacts",
    description: "List the files in this room (sheet/note/wiki/wall) with id, title, kind, and read hints. Use this to discover uploaded source workbooks — then pass the chosen id as artifactId to search_sheet_context/read_range/edit_cell/write_cell_result. This is how one run reads one file and writes another; never read uploaded A1-style cells from the primary blank Sheet 1.",
    schema: z.object({}),
    execute: (_a: Record<string, never>, rt) => rt.listArtifacts(),
  },
  {
    name: "update_wiki",
    description: "Update a wiki/note doc with a GROUNDED summary. You MUST cite the artifact ids this summary is derived from (citesArtifactIds — use list_artifacts to find them and read_range to read their cells first). Writes the target note's 'doc' element with a visible Sources footer so the grounding is auditable. CAS: pass the baseVersion you last read for 'doc'; a conflict returns as data (re-read + retry). No ungrounded wiki writes.",
    schema: z.object({
      artifactId: z.string().describe("the wiki/note artifact id from list_artifacts"),
      content: z.string().describe("the markdown/HTML body of the update"),
      citesArtifactIds: z.array(z.string()).min(1).describe("artifact ids this summary is grounded in — REQUIRED, no ungrounded wiki writes"),
      baseVersion: z.coerce.number().int().describe("the version you last read for the 'doc' element"),
      elementId: z.string().optional().describe("the doc element to write; defaults to 'doc'"),
    }),
    execute: (a: { artifactId: string; content: string; citesArtifactIds: string[]; baseVersion: number; elementId?: string }, rt) =>
      writeWithManagedLock({
        elementId: a.elementId ?? "doc",
        value: `${a.content}\n\n<p class="wiki-sources">Sources: ${a.citesArtifactIds.join(", ")}</p>`,
        baseVersion: a.baseVersion,
        artifactId: a.artifactId,
        reason: "grounded wiki update",
      }, rt),
  },
  {
    name: "reconcile_cell",
    description: "Reconcile a cell to an expected value — read it, and write ONLY if it differs. SKIPS already-correct cells (a re-run is a no-op; you never clobber a matching value), corrects wrong ones with CAS. Returns { ok:true, skipped:true } if it already matched, { ok:true, corrected:true, version } if written, or { ok:false, conflict:true } if it changed since baseVersion (re-read + retry). Use for finance reconciliation: derive the expected value (from other cells, or a source file via list_artifacts + read_range), then reconcile each cell against it.",
    schema: z.object({
      elementId: z.string(),
      expectedValue: z.any(),
      baseVersion: z.coerce.number().int().describe("the version you last read for this cell"),
      artifactId: z.string().optional().describe("another file's id from list_artifacts; omit for the primary file"),
    }),
    execute: async (a: { elementId: string; expectedValue: unknown; baseVersion: number; artifactId?: string }, rt) => {
      const [cur] = await rt.readRange([a.elementId], a.artifactId);
      const raw = cur?.value;
      const curScalar = raw && typeof raw === "object" && "value" in (raw as Record<string, unknown>) ? (raw as { value: unknown }).value : raw;
      if (String(curScalar ?? "") === String(a.expectedValue ?? "")) return { ok: true as const, skipped: true as const, version: cur?.version ?? 0 };
      const res = await writeWithManagedLock({
        elementId: a.elementId,
        value: a.expectedValue,
        baseVersion: a.baseVersion,
        artifactId: a.artifactId,
        reason: "reconcile expected value",
      }, rt);
      return res.ok ? { ok: true as const, corrected: true as const, version: res.version } : res;
    },
  },
  {
    name: "run_algorithm_artifact",
    description: "Validate and execute a deterministic spreadsheet calculation artifact against the current room cells. This returns an evidence-bearing patch bundle only; it never commits. After inspection, apply returned patches with write_locked_cell_results so lock/CAS/review policy remains runtime-managed.",
    schema: z.object({
      artifactId: z.string().optional().describe("another sheet artifact id from list_artifacts; omit for the primary sheet"),
      artifact: z.object({
        schema: z.literal(1),
        algorithmId: z.string(),
        name: z.string(),
        description: z.string().optional(),
        kind: z.literal("spreadsheet_formula"),
        language: z.enum(["formula_dsl", "noderoom_dsl"]),
        inputs: z.array(z.object({
          id: z.string(),
          elementId: z.string(),
          label: z.string().optional(),
        })).min(1),
        outputs: z.array(z.object({
          id: z.string(),
          elementId: z.string(),
          expression: z.string(),
          format: z.enum(["number", "currency", "percent"]).optional(),
          label: z.string().optional(),
        })).min(1),
        constraints: z.object({
          deterministic: z.boolean().optional(),
          noNetwork: z.boolean().optional(),
          noRandom: z.boolean().optional(),
          noDateNow: z.boolean().optional(),
          maxInputs: z.number().int().positive().optional(),
          maxOutputs: z.number().int().positive().optional(),
        }).optional(),
        evidencePolicy: z.object({
          requireSourceCells: z.boolean().optional(),
        }).optional(),
        tests: z.array(z.object({
          name: z.string(),
          inputs: z.record(z.string(), z.number()),
          expected: z.record(z.string(), z.number()),
          tolerance: z.number().optional(),
        })).optional(),
      }),
    }),
    execute: (a: { artifactId?: string; artifact: AlgorithmArtifact }, rt) =>
      runAlgorithmArtifactFromRoomTools(a.artifact, rt, a.artifactId),
  },
  {
    name: "create_draft",
    description: "When a range you need is locked by someone else, draft your intended changes here instead of waiting. They smart-merge automatically the moment the blocking lock releases, and can never clobber work committed in the meantime.",
    schema: z.object({ ops: tolerantArray(opSchema), blockedByLockId: z.string(), note: z.string(), artifactId: z.string().optional() }),
    execute: (a: { ops: { elementId: string; value: unknown; baseVersion: number }[]; blockedByLockId: string; note: string; artifactId?: string }, rt) => rt.createDraft(a.ops, a.blockedByLockId, a.note, a.artifactId),
  },
  {
    name: "release_lock",
    description: "Release your lock when finished. Any drafts that were waiting on it are smart-merged at this moment.",
    schema: z.object({ lockId: z.string() }),
    execute: (a: { lockId: string }, rt) => rt.releaseLock(a.lockId),
  },
  {
    name: "say",
    description: "Post one short status line to the room chat (a public agent posts publicly; a private agent posts only to its owner).",
    schema: z.object({ text: z.string() }),
    execute: async (a: { text: string }, rt) => { await rt.say(a.text); return { ok: true }; },
  },
  {
    name: "fetch_source",
    description: "Fetch a source presentation for enrichment. Returns { ok:true, title, snippet, url, provenance } or { ok:false, error }. provenance=network_fetch is a real bounded fetch and may receive a verified receipt; provenance=synthetic_fixture is demo-only and can NEVER support a verified claim. When writing sourced evidence, copy a network result's title, final URL, and snippet EXACTLY; omitted or changed snippets cannot receive a verified source receipt. NEVER cite a source you did not fetch in this run.",
    schema: z.object({ url: z.string().min(1).max(2_048).describe("an https URL to fetch as evidence") }),
    execute: (a: { url: string }, rt) => rt.fetchSource(a.url),
  },
  // Notebook lane: structured block reads + governed outline appends (both
  // capability-guarded — rooms whose RoomTools lack the port return unsupported).
  ...NOTEBOOK_TOOLS,
];

export const TOOL_NAMES = ROOM_TOOLS.map((t) => t.name);
const SET_ARTIFACT_META_TOOL: AgentTool = {
  name: "set_artifact_meta",
  description: "Title, summarize, and tag a file from its CONTENT so it is findable and never a raw filename. Sets the artifact's topic (title), a one-line summary, and tags. This metadata feeds retrieval (the OKF/RAG embedding), so write a precise human topic (e.g. \"CardioNova Series-C diligence model\") and tags a banker would search. Get artifactId from list_artifacts.",
  schema: z.object({
    artifactId: z.string(),
    title: z.string().optional(),
    summary: z.string().optional(),
    tags: z.array(z.string()).optional(),
  }),
  execute: async (a: { artifactId: string; title?: string; summary?: string; tags?: string[] }, rt) =>
    (await rt.setArtifactMeta?.(a)) ?? { ok: false, error: "set_artifact_meta is unsupported in this room" },
};

/**
 * define_columns — the agent governs a sheet's SCHEMA (its columns) per task, CAS-guarded on the
 * artifact version exactly like a cell write. Conflict comes back as a tool RESULT, so the runtime
 * re-reads snapshot() and retries (no new coordination primitive). docs/architecture/AGENT_GOVERNED_COLUMNS.md
 */
const DEFINE_COLUMNS_TOOL: AgentTool = {
  name: "define_columns",
  description:
    "Declare or replace the COLUMNS (schema) of a tabular sheet BEFORE filling rows — you decide the columns the task needs. " +
    "CAS-guarded: pass baseVersion (the artifact `version` from snapshot()); if the result is {conflict}, re-read snapshot() and call again with the new version. " +
    "mode 'merge' (default) upserts columns by id; 'replace' sets EXACTLY these columns and deletes cells in any dropped column. " +
    "After it returns ok, fill rows with the locked-cell tools keyed `${rowId}__${columnId}` using each returned column's id.",
  schema: z.object({
    artifactId: z.string().optional(),
    baseVersion: z.coerce.number(),
    mode: z.enum(["replace", "merge"]).default("merge"),
    columns: tolerantArray(
      z.object({
        label: z.string().min(1).max(80),
        type: z.enum(["text", "number", "date", "currency", "boolean", "json"]).default("text"),
        agentWritable: z.coerce.boolean().default(true),
      }),
      { min: 1 },
    ),
  }),
  execute: async (
    a: { artifactId?: string; baseVersion: number; mode: "replace" | "merge"; columns: Array<{ label: string; type?: string; agentWritable?: boolean }> },
    rt,
  ) => (await rt.setColumns?.(a)) ?? { ok: false, error: "define_columns is unsupported in this room" },
};

export const MANAGED_LOCK_TOOLS: AgentTool[] = [
  WRITE_LOCKED_CELL_TOOL,
  WRITE_LOCKED_CELLS_TOOL,
  WRITE_LOCKED_CELL_RESULT_TOOL,
  WRITE_LOCKED_CELL_RESULTS_TOOL,
];
export const PRODUCTION_ROOM_TOOLS: AgentTool[] = [
  ...ROOM_TOOLS.filter((toolDef) => !new Set(["propose_lock", "release_lock", "edit_cell", "write_cell_result", "create_draft"]).has(toolDef.name)),
  ...MANAGED_LOCK_TOOLS,
  ...OKF_RETRIEVAL_TOOLS,
  ...BANKER_COACH_TOOLS,
  SET_ARTIFACT_META_TOOL,
  DEFINE_COLUMNS_TOOL,
];
export const PRODUCTION_TOOL_NAMES = PRODUCTION_ROOM_TOOLS.map((t) => t.name);
