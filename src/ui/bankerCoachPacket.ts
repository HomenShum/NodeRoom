import {
  buildEvidenceCards,
  generateBankerCoachCues,
  prepareReviewRoundUpdate,
  type BankerCoachCue,
  type EvidenceCard,
  type EvidenceCardInput,
  type EvidenceCardStatus,
  type ReviewRoundUpdate,
} from "../nodeagent/skills/bankerCoach/coachArtifacts";
import type { Artifact, CellEvidence, CellPayload, TraceEvent } from "../engine/types";
import type { DownstreamHandoffTarget } from "./downstreamHandoff";

export type EvidenceCardArtifact = EvidenceCard & {
  targetArtifactId?: string;
  targetElementId?: string;
  // The LITERAL source the evidence came from (not the claim cell): forwarded from CellEvidence so
  // the carousel can open the real file/page/row -- 6-15 deep-review's "literal source" requirement.
  sourceUrl?: string;
  sourceArtifactId?: string;
  sourceLocator?: { sheetName?: string; page?: number; row?: number; column?: string };
};

export interface RunwayMilestonePreview {
  id: string;
  company: string;
  cash: string;
  burn: string;
  runway: string;
  status: "verified" | "needs_review" | "gap";
  milestones: string[];
  sourceArtifactId: string;
  sourceCellIds: string[];
}

export interface DownstreamDryRunPreview {
  target: DownstreamHandoffTarget;
  label: string;
  status: "draft_only";
  sourceArtifactCount: number;
  approvalGate: string;
}

export interface BankerCoachReadiness {
  verified: number;
  needsReview: number;
  manual: number;
  estimated: number;
  readyForClientUse: boolean;
}

export interface BankerCoachPacket {
  roomTitle: string;
  company: string;
  claim: string;
  evidenceCards: EvidenceCardArtifact[];
  cues: BankerCoachCue[];
  reviewUpdate: ReviewRoundUpdate;
  runwayMilestones: RunwayMilestonePreview[];
  downstreamDrafts: DownstreamDryRunPreview[];
  readiness: BankerCoachReadiness;
}

const DOWNSTREAM_DRAFTS: ReadonlyArray<{ target: DownstreamHandoffTarget; label: string }> = [
  { target: "gmail", label: "Gmail" },
  { target: "notion", label: "Notion" },
  { target: "slack", label: "Slack" },
  { target: "linear", label: "Linear" },
  { target: "linkedin", label: "LinkedIn" },
  { target: "crm", label: "CRM CSV" },
] as const;

export function buildBankerCoachPacket(input: {
  roomTitle: string;
  artifacts: Artifact[];
  traces?: TraceEvent[];
}): BankerCoachPacket {
  const companyCell = firstCompanyCell(input.artifacts);
  const firstCompanyName = companyCell?.company;
  const company = firstCompanyName ?? "Selected company";
  const claim = firstClaim(input.artifacts, firstCompanyName) ?? "Diligence packet pending source verification, runway assumptions, and review handoff.";
  const { rows: runwayMilestones, agentUnconfirmed, runwayMonths } = buildRunwayMilestones(input.artifacts, firstCompanyName);
  const { cards: evidenceCards, companyCards } = buildCoachEvidenceCards(input.artifacts, companyCell);
  const readiness = summarizeReadiness(companyCards);
  const cues = generateBankerCoachCues({
    company,
    claim,
    evidenceCards: companyCards,
    runwayMonths,
    status: readiness.readyForClientUse ? "verified" : "needs_review",
  });
  const materialChanges = materialChangesFor({
    company,
    evidenceCards: companyCards,
    runwayMilestones,
    traces: input.traces ?? [],
  });
  const reviewUpdate = prepareReviewRoundUpdate({
    roomTitle: input.roomTitle,
    company,
    materialChanges,
    openQuestions: openQuestionsFor(companyCards, runwayMilestones, agentUnconfirmed),
    nextActions: [
      "Reviewer accepts or rejects weak evidence cards.",
      "Runway assumptions are updated only from sourced cash and burn inputs.",
      "Downstream drafts remain draft-only until approval.",
    ],
    sourceRefs: companyCards.slice(0, 6).map((card) => card.sourceRef),
  });
  const downstreamDrafts = DOWNSTREAM_DRAFTS.map((draft) => ({
    ...draft,
    status: "draft_only" as const,
    sourceArtifactCount: input.artifacts.length,
    approvalGate: draft.target === "crm" ? "review before export" : "human approval before provider send",
  }));

  return {
    roomTitle: input.roomTitle,
    company,
    claim,
    evidenceCards,
    cues,
    reviewUpdate,
    runwayMilestones,
    downstreamDrafts,
    readiness,
  };
}

// The room's evidence cards (`cards`, shown in the evidence lists and searched by the trace lens) and the
// ones the packet's statements about its company rest on (`companyCards`: readiness, the coach's cues,
// the review update). A verified card read from another company's row (its `company` or uploaded
// "Company Name" cell names another company) says nothing about this company and is set aside. Every
// other card counts, as before: the company's own, those naming no company, and those that need review
// (a cell still running or carrying an error among them) wherever they sit, since a row naming the
// company differently ("CardioNova Inc.") may be this company and setting its unconfirmed figure aside
// would turn the packet client-ready. The cards that count are
// picked first under the card limit, in room order, so set-aside cards cannot push them out, and every
// card among the room's first ten (nine beside the Agent wiki) that counts is still counted; set-aside
// cards fill what is left. The cards keep their order in the room. When every card is set aside, a
// manual card on the company's sheet saying it has no source-backed evidence stands in first, as the
// fallback cards do in a room with no evidence; with the Agent wiki, the wiki card counts and no stand-in
// is needed.
function buildCoachEvidenceCards(
  artifacts: Artifact[],
  companyCell: CompanyCell | undefined,
): { cards: EvidenceCardArtifact[]; companyCards: EvidenceCardArtifact[] } {
  type Sourced = { seq: number; artifact: Artifact; elementId: string; payload: CellPayload; evidence: CellEvidence; counts: boolean };
  const packetCompany = companyCell?.company;
  const inputs: EvidenceCardInput[] = [];
  const targets: Array<Pick<EvidenceCardArtifact, "targetArtifactId" | "targetElementId" | "sourceUrl" | "sourceArtifactId" | "sourceLocator">> = [];
  const counted: boolean[] = [];
  const roomContext = artifacts.find((artifact) => artifact.title === "Agent wiki" && artifact.order.length > 0);
  const sourcedCardLimit = roomContext ? 9 : 10;

  const counting: Sourced[] = [];
  const setAside: Sourced[] = [];
  let seq = 0;
  let read = 0;
  let firstCardsCiteWiki = false;
  scan: for (const artifact of artifacts) {
    for (const elementId of artifact.order) {
      const payload = cellPayload(artifact.elements[elementId]?.value);
      if (!payload?.evidence?.length) continue;
      const rowCompany = companyOf(artifact, elementId.split("__")[0]);
      const otherCompany = Boolean(packetCompany && rowCompany && rowCompany !== packetCompany);
      for (const evidence of payload.evidence) {
        const counts = !(otherCompany && statusFromPayload(payload, evidence) === "verified");
        if (read++ < sourcedCardLimit && counts && roomContext && evidence.sourceArtifactId === roomContext.id) firstCardsCiteWiki = true;
        const bucket = counts ? counting : setAside;
        if (bucket.length < sourcedCardLimit) bucket.push({ seq: seq++, artifact, elementId, payload, evidence, counts });
      }
      if (counting.length >= sourcedCardLimit) break scan;
    }
  }
  const sourced = [...counting, ...setAside.slice(0, sourcedCardLimit - counting.length)].sort((a, b) => a.seq - b.seq);
  for (const { artifact, elementId, payload, evidence, counts } of sourced) {
    const input = evidenceCardInputFor(artifact, elementId, payload, evidence);
    inputs.push(input);
    targets.push({
      targetArtifactId: artifact.id,
      targetElementId: elementId,
      sourceUrl: evidence.url,
      sourceArtifactId: evidence.sourceArtifactId,
      sourceLocator: (evidence.sheetName || evidence.page != null || evidence.row != null || evidence.column)
        ? { sheetName: evidence.sheetName, page: evidence.page, row: evidence.row, column: evidence.column }
        : undefined,
    });
    counted.push(counts);
  }

  // Keep one room-native source in an otherwise URL-only evidence carousel so
  // reviewers can inspect working context beside the primary artifact. It is added as before when none
  // of the room's first nine cards cites the wiki, and also when the only ones that do are set aside:
  // neither a set-aside card nor a card citing the wiki from further down the room (now read first
  // because it counts) may take away a manual item the packet had.
  if (inputs.length > 0 && roomContext && !firstCardsCiteWiki) {
    const fallback = fallbackEvidenceForArtifact(roomContext);
    if (fallback) {
      inputs.push(fallback.input);
      targets.push({ targetArtifactId: roomContext.id });
      counted.push(true);
    }
  }

  if (companyCell && inputs.length > 0 && !counted.some(Boolean)) {
    // First, so the trace lens, which lists a sheet's first four cards, always shows it when opened on it.
    inputs.unshift({
      label: `${companyCell.company} evidence`,
      sourceRef: "manual-room-claim",
      quote: `No source-backed evidence on ${companyCell.company}'s rows yet. Other companies' verified sources do not count for it.`,
      kind: "manual",
      confidence: 0.2,
      status: "manual",
    });
    // The company's sheet, not a cell: the trace lens finds a card by cell id alone, so a cell target would
    // show this card on another sheet's company cell with the same id.
    targets.unshift({ targetArtifactId: companyCell.artifactId });
    counted.unshift(true);
  }

  if (!inputs.length) {
    for (const artifact of artifacts) {
      const fallback = fallbackEvidenceForArtifact(artifact);
      if (!fallback) continue;
      inputs.push(fallback.input);
      targets.push({ targetArtifactId: artifact.id });
      counted.push(true);
      if (inputs.length >= 8) break;
    }
  }

  if (!inputs.length) {
    inputs.push({
      label: "Room evidence",
      sourceRef: "manual-room-claim",
      quote: "No source-backed diligence artifact has been created yet.",
      kind: "manual",
      confidence: 0.2,
      status: "manual",
    });
    targets.push({});
    counted.push(true);
  }

  const cards = buildEvidenceCards(inputs).map((card, index) => ({ ...card, ...targets[index] }));
  return { cards, companyCards: cards.filter((_, index) => counted[index]) };
}

function evidenceCardInputFor(
  artifact: Artifact,
  elementId: string,
  payload: CellPayload,
  evidence: CellEvidence,
): EvidenceCardInput {
  const value = plainText(payload.value);
  return {
    label: evidence.label || `${artifact.title} - ${elementId}`,
    sourceRef: evidence.url || evidence.source || evidence.sourceArtifactId || `${artifact.title}:${elementId}`,
    quote: evidence.snippet || value || `${artifact.title} ${elementId}`,
    kind: evidence.kind,
    confidence: evidence.confidence ?? payload.confidence ?? 0.72,
    status: statusFromPayload(payload, evidence),
  };
}

function fallbackEvidenceForArtifact(artifact: Artifact): { input: EvidenceCardInput } | null {
  const upload = artifact.meta?.upload;
  if (upload) {
    return {
      input: {
        label: artifact.title,
        sourceRef: upload.fileName,
        quote: `${upload.mimeType}, ${upload.size} bytes, parsed into ${artifact.order.length} item(s).`,
        kind: "upload",
        confidence: 0.68,
        status: "needs_review",
      },
    };
  }
  const provider = artifact.meta?.providerParse;
  if (provider) {
    return {
      input: {
        label: artifact.title,
        sourceRef: `${provider.provider}:${provider.model}`,
        quote: `Provider extraction recorded from ${provider.sourceStorageId}.`,
        kind: "source",
        confidence: 0.7,
        status: "needs_review",
      },
    };
  }
  const dataframe = artifact.meta?.dataframe;
  if (dataframe) {
    return {
      input: {
        label: artifact.title,
        sourceRef: dataframe.sourceFile ?? artifact.title,
        quote: `${dataframe.rowCount} row(s), ${dataframe.columns.length} column(s), parser ${dataframe.parser ?? "unknown"}.`,
        kind: "computed",
        confidence: 0.72,
        status: dataframe.warnings?.length ? "needs_review" : "estimated",
      },
    };
  }
  if (artifact.order.length) {
    return {
      input: {
        label: artifact.title,
        sourceRef: artifact.id,
        quote: `${artifact.kind} artifact with ${artifact.order.length} review item(s).`,
        kind: "manual",
        confidence: 0.55,
        status: "manual",
      },
    };
  }
  return null;
}

// A row's status is read from its runway and status text, as before ("gap", "unknown" or "needs" is
// a gap; "review" in the status needs review). A report (a stored cell carrying a status or an error)
// on either cell can only make it worse: gap or failed, or an error with a blank value, makes it a
// gap; needs_review or running, an error, or no value at all (null) makes it at least needs review.
// A reported complete or empty with a value adds nothing: upload parsers stamp every parsed cell with
// one of them, store a blank cell as "", and never set an error.
//
// The runway cue reads "<company> has N months of runway". It takes the first runway figure in the
// packet company's own rows (in any row when no company is named) and quotes it, unless that runway
// cell itself says the figure is not established: its text opens with "Gap" or "Unknown" and then a
// colon, a dash, or a hyphen after a space, as the room's own placeholders do ("Gap: needs sourced
// cash and burn"), or the agent reported it as a gap or failed. Then it quotes nothing rather than a
// later row, which may be an older snapshot or another scenario. Words later in the text ("needs a
// bridge round", "funding gap: $2M"), names such as "Gap-Bridge Bio runway: 6.3 months", and a gap in
// the status cell do not count; the review update still asks the sourcing question for that row.
function buildRunwayMilestones(artifacts: Artifact[], packetCompany: string | undefined): { rows: RunwayMilestonePreview[]; agentUnconfirmed: boolean; runwayMonths?: number } {
  const runway = artifacts.find((artifact) => /runway|milestone/i.test(artifact.title));
  if (!runway) return { rows: [], agentUnconfirmed: false };
  let agentUnconfirmed = false;
  let runwayMonths: number | undefined;
  let figureRead = false;
  const rows = rowIds(runway).map((rowId): RunwayMilestonePreview => {
    const runwayText = textAt(runway, rowId, "runway") || "Gap: runway not computed";
    const statusText = textAt(runway, rowId, "status");
    const [runwayReport, statusReport] = ["runway", "status"].map((col) => {
      const value = runway.elements[`${rowId}__${col}`]?.value;
      return isRecord(value) && "value" in value && ("status" in value || "error" in value) ? value : undefined;
    });
    const reports = [runwayReport, statusReport].filter((report): report is Record<string, unknown> => !!report);
    const missing = reports.some((r) => r.status === "gap" || r.status === "failed" || (!!r.error && plainText(r.value).trim() === ""));
    const unconfirmed = reports.some((r) => r.status === "needs_review" || r.status === "running" || !!r.error || r.value == null);
    if (unconfirmed) agentUnconfirmed = true;
    const status: RunwayMilestonePreview["status"] =
      missing || /gap|unknown|needs/i.test(`${runwayText} ${statusText}`) ? "gap"
        : unconfirmed || /review/i.test(statusText) ? "needs_review" : "verified";
    const company = companyOf(runway, rowId);
    const months = parseRunwayMonths(runwayText);
    if (!figureRead && months !== undefined && (!packetCompany || company === packetCompany)) {
      figureRead = true;
      const inDoubt = /^\s*(?:gap|unknown)(?:\s*[:–—]|\s+-)/i.test(runwayText) || runwayReport?.status === "gap" || runwayReport?.status === "failed";
      if (!inDoubt) runwayMonths = months;
    }
    return {
      id: rowId,
      company: company || rowId,
      cash: textAt(runway, rowId, "cash") || "Unknown",
      burn: textAt(runway, rowId, "burn") || "Unknown",
      runway: runwayText,
      status,
      milestones: splitMilestones(textAt(runway, rowId, "milestones")),
      sourceArtifactId: runway.id,
      sourceCellIds: ["cash", "burn", "runway", "status", "milestones"].map((col) => `${rowId}__${col}`),
    };
  });
  return { rows, agentUnconfirmed, runwayMonths };
}

function materialChangesFor(input: {
  company: string;
  evidenceCards: EvidenceCardArtifact[];
  runwayMilestones: RunwayMilestonePreview[];
  traces: TraceEvent[];
}): string[] {
  const latestTraces = input.traces
    .slice(-3)
    .map((trace) => trace.summary.trim())
    .filter(Boolean);
  const changes = [
    ...latestTraces,
    `${input.company} has ${input.evidenceCards.length} evidence card(s): ${input.evidenceCards.filter((card) => card.status === "verified").length} verified, ${input.evidenceCards.filter((card) => card.status !== "verified").length} requiring review.`,
  ];
  if (input.runwayMilestones.length) {
    changes.push(`${input.runwayMilestones.length} runway/milestone row(s) are visible, including ${input.runwayMilestones.filter((row) => row.status === "gap").length} gap row(s).`);
  }
  return changes.slice(0, 5);
}

// The sourcing question follows gap rows, as before, and figures the agent reported as unconfirmed.
function openQuestionsFor(cards: EvidenceCardArtifact[], runway: RunwayMilestonePreview[], agentUnconfirmed: boolean): string[] {
  const questions: string[] = [];
  if (cards.some((card) => card.status !== "verified")) questions.push("Which weak evidence cards can be tied to a source artifact, upload row, or public source?");
  if (agentUnconfirmed || runway.some((row) => row.status === "gap")) questions.push("Which companies have sourced cash balance, burn, and milestone timing?");
  if (!questions.length) questions.push("Does the reviewer accept the current source trail for downstream use?");
  return questions;
}

function summarizeReadiness(cards: EvidenceCardArtifact[]): BankerCoachReadiness {
  const count = (status: EvidenceCardStatus) => cards.filter((card) => card.status === status).length;
  const verified = count("verified");
  const needsReview = count("needs_review");
  const manual = count("manual");
  const estimated = count("estimated");
  return {
    verified,
    needsReview,
    manual,
    estimated,
    readyForClientUse: cards.length > 0 && needsReview === 0 && manual === 0 && estimated === 0,
  };
}

// The packet's company: the room's first non-empty `company` cell, and the sheet it is on.
type CompanyCell = { company: string; artifactId: string };
function firstCompanyCell(artifacts: Artifact[]): CompanyCell | undefined {
  for (const artifact of artifacts) {
    for (const elementId of artifact.order) {
      if (!elementId.endsWith("__company")) continue;
      const value = plainText(cellValue(artifact.elements[elementId]?.value)).trim();
      if (value) return { company: value, artifactId: artifact.id };
    }
  }
  return undefined;
}

function firstClaim(artifacts: Artifact[], company: string | undefined): string | undefined {
  for (const suffix of ["__summary", "__recent_signal", "__milestones"]) {
    for (const artifact of artifacts) {
      for (const elementId of artifact.order) {
        if (!elementId.endsWith(suffix)) continue;
        // Only the packet company's own rows (a "Company" or uploaded "Company Name" column): another
        // company's finding must not read as its claim.
        const rowId = elementId.slice(0, -suffix.length);
        if (company && companyOf(artifact, rowId) !== company) continue;
        const value = plainText(cellValue(artifact.elements[elementId]?.value)).trim();
        if (value) return value;
      }
    }
  }
  // A free-text note cannot be pinned to one company (it may name several, or name one in passing),
  // so it stands in only when no sheet names a company.
  if (company) return undefined;
  const note = artifacts
    .filter((artifact) => artifact.kind === "note")
    .flatMap((artifact) => artifact.order.map((id) => plainText(cellValue(artifact.elements[id]?.value))))
    .map(stripHtml)
    .find((text) => text.length > 20);
  return note?.slice(0, 220);
}

// A row's company: its `company` cell, or an uploaded "Company Name" cell.
function companyOf(artifact: Artifact, rowId: string): string {
  return textAt(artifact, rowId, "company") || textAt(artifact, rowId, "company_name");
}

function textAt(artifact: Artifact, rowId: string, col: string): string {
  return plainText(cellValue(artifact.elements[`${rowId}__${col}`]?.value)).trim();
}

function rowIds(artifact: Artifact): string[] {
  const rows: string[] = [];
  for (const id of artifact.order) {
    const [row] = id.split("__");
    if (row && !rows.includes(row)) rows.push(row);
  }
  return rows;
}

function splitMilestones(value: string): string[] {
  return value.split(/[;\n]/).map((part) => part.trim()).filter(Boolean).slice(0, 5);
}

function parseRunwayMonths(value: string): number | undefined {
  const match = value.match(/(-?\d+(?:\.\d+)?)\s*(?:month|mo\b)/i);
  if (!match) return undefined;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function statusFromPayload(payload: CellPayload, evidence: CellEvidence): EvidenceCardStatus {
  if (payload.status === "needs_review" || payload.status === "gap" || payload.status === "failed") return "needs_review";
  if (evidence.kind === "manual") return "manual";
  // A cell the agent is still refreshing, or one carrying an error, is not settled: a confident source
  // does not make it verified, as buildRunwayMilestones already reads such a runway or status cell.
  if (payload.status === "running" || payload.error) return "needs_review";
  const confidence = evidence.confidence ?? payload.confidence ?? 0.72;
  return confidence >= 0.75 ? "verified" : "needs_review";
}

function cellPayload(value: unknown): CellPayload | null {
  if (!isRecord(value)) return null;
  if (!("value" in value)) return null;
  if ("status" in value || "evidence" in value || "confidence" in value || "formula" in value || "normalizedValue" in value) return value as unknown as CellPayload;
  return null;
}

// Any stored object with a "value" key is a cell payload, including formatting-only ones
// ({ value, numFmt } or { value, fontColor }) and reported gaps ({ value: null, status: "gap", ... }).
function cellValue(value: unknown): unknown {
  return isRecord(value) && "value" in value ? value.value : value;
}

function plainText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
