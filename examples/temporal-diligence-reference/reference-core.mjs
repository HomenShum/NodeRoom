// Portable, pure reference example. No provider, filesystem, or network calls.
export const DEMO_TOPIC = "onboarding financing requirements";
export const PRIOR = "2026-08-20";
export const AS_OF = "2026-11-30";
export const evidenceFixtures = Object.freeze([
  Object.freeze({ id: "aug-decision", topic: DEMO_TOPIC, type: "decision", visibility: "room", date: PRIOR, version: "decision:1", ref: "fixture:decision/2026-08-20", text: "The review waived the liquidity covenant.", requirement: "waived" }),
  Object.freeze({ id: "current-policy", topic: DEMO_TOPIC, type: "policy", visibility: "public", date: "2026-11-10", version: "policy:2", ref: "fixture:policy/2026-11-10", text: "The next review requires a liquidity covenant.", requirement: "required" }),
  Object.freeze({ id: "superseded-policy", topic: DEMO_TOPIC, type: "policy", visibility: "public", date: "2026-07-10", version: "policy:1", ref: "fixture:policy/2026-07-10", text: "The liquidity covenant is optional.", requirement: "optional" }),
  Object.freeze({ id: "other-room", topic: DEMO_TOPIC, type: "decision", visibility: "other-room", date: PRIOR, version: "private:1", ref: "fixture:other-room/private", text: "Excluded.", requirement: "none" }),
]);
export const REQUEST = "What changed since our August liquidity-covenant decision?";
export const toolNames = Object.freeze(["read_prior_decision", "read_current_policy"]);
const permitted = (row, { scope }) => row.visibility === "public" || (scope === "room" && row.visibility === "room");

export function planReference(request) {
  const temporal = /\bsince\b.*\baugust\b/i.test(request) && /\bliquidity[- ]covenant\b/i.test(request);
  return Object.freeze(temporal
    ? { route: "domain", topic: DEMO_TOPIC, prior: PRIOR, asOf: AS_OF, tools: toolNames }
    : { route: "out_of_scope", tools: Object.freeze([]) });
}

export function readReference(type, plan, context, rows = evidenceFixtures) {
  if (plan.route !== "domain" || !["decision", "policy"].includes(type)) return { status: "bad_request" };
  const matching = rows.filter((x) => x.type === type && x.topic === plan.topic && (type === "decision" ? x.date === plan.prior : x.date <= plan.asOf));
  const allowed = matching.filter((x) => permitted(x, context)).sort((a, b) => b.date.localeCompare(a.date));
  if (!allowed.length) return { status: matching.length ? "permission_denied" : "not_found" };
  if (allowed.length > 1 && allowed[0].date === allowed[1].date && allowed[0].requirement !== allowed[1].requirement) return { status: "conflicting" };
  return { status: "found", evidence: { ...allowed[0] } };
}

export function verifyReference(plan, context, transcript, rows = evidenceFixtures) {
  if (plan.route !== "domain") return { status: "out_of_scope", citations: [] };
  const citations = [];
  for (const [i, type] of ["decision", "policy"].entries()) {
    const expected = readReference(type, plan, context, rows);
    if (expected.status !== "found") return { status: expected.status, citations: [] };
    const matches = transcript.filter((x) => x.tool === plan.tools[i]);
    if (matches.length !== 1 || matches[0].result?.status !== "found") return { status: "incomplete", citations: [] };
    const observed = matches[0].result.evidence;
    if (!observed || Object.keys(expected.evidence).some((k) => observed[k] !== expected.evidence[k])) return { status: "mismatch", citations: [] };
    citations.push(expected.evidence);
  }
  return { status: "verified", citations, finding: { before: citations[0].requirement, now: citations[1].requirement } };
}

export function renderReference(receipt) {
  const rows = receipt.citations ?? [];
  const result = receipt.status === "verified"
    ? "August decision: " + receipt.finding.before + "; current policy: " + receipt.finding.now + "."
    : "Not verified: " + receipt.status + ".";
  return [
    "# NodeRoom diligence reference", "", "Synthetic fixture only. Not a live policy or spending decision.", "",
    result, "", ...rows.map((x) => "- " + x.date + " · " + x.ref + " · " + x.version + " · " + x.text), "",
  ].join("\n");
}
