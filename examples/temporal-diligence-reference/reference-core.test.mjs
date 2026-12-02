import test from "node:test";
import assert from "node:assert/strict";
import { REQUEST, evidenceFixtures, planReference, readReference, renderReference, verifyReference } from "./reference-core.mjs";

const context = { scope: "room" };
const plan = planReference(REQUEST);
function trace(rows = evidenceFixtures, scope = context) {
  return ["decision", "policy"].map((t, i) => ({ tool: plan.tools[i], result: readReference(t, plan, scope, rows) }));
}

test("routes only the supported temporal fixture", () => {
  assert.equal(plan.route, "domain");
  assert.equal(planReference("hello").route, "out_of_scope");
});

test("retains August decision and current policy, excluding superseded version", () => {
  const r = verifyReference(plan, context, trace());
  assert.equal(r.status, "verified");
  assert.deepEqual(r.finding, { before: "waived", now: "required" });
  assert.deepEqual(r.citations.map((x) => x.id), ["aug-decision", "current-policy"]);
  assert.match(renderReference(r), /fixture:policy/);
});

test("permission failure remains distinct from no evidence", () => {
  const scope = { scope: "public" };
  assert.equal(verifyReference(plan, scope, trace(evidenceFixtures, scope)).status, "permission_denied");
  const rows = evidenceFixtures.filter((x) => x.type !== "decision");
  assert.equal(verifyReference(plan, context, trace(rows), rows).status, "not_found");
});

test("planned inputs aren't proof of observed tools", () => {
  assert.equal(verifyReference(plan, context, []).status, "incomplete");
  const calls = trace();
  assert.equal(verifyReference(plan, context, [...calls, calls[1]]).status, "incomplete");
});

test("cannot use stale or altered evidence", () => {
  const calls = trace();
  calls[1].result.evidence = { ...calls[1].result.evidence, text: "rewritten" };
  assert.equal(verifyReference(plan, context, calls).status, "mismatch");
  calls[1].result.evidence = { ...evidenceFixtures[2] };
  assert.equal(verifyReference(plan, context, calls).status, "mismatch");
});

test("future information is excluded; same-date disagreement is not guessed", () => {
  const rows = [...evidenceFixtures, { ...evidenceFixtures[1], id: "future", date: "2026-12-10", requirement: "other" }];
  assert.equal(readReference("policy", plan, context, rows).evidence.id, "current-policy");
  const conflicting = [...rows, { ...evidenceFixtures[1], id: "conflict", requirement: "waived" }];
  assert.equal(verifyReference(plan, context, trace(conflicting), conflicting).status, "conflicting");
});
