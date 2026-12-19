# Coding Agent Notes

NodeRoom is the product (frozen scope: `docs/WEDGE.md`); ProofLoop is the
certification harness that gates it. `CLAUDE.md` carries the operating
instructions (gates, deploys, scaffold allowlist, design rules); this file is the
NodeAgent code map plus the proof-loop doctrine. Fast per-change gate:
`npm run floor`. Full pre-ship gate: `npm run prod:gate`.

## Agent workspace (start here for agent work)

- The one agent path is the `#workspace` route
  (`src/ui/workspace/AgentWorkspaceRoute.tsx`) backed by
  `packages/nodeagent-engines`. Run `npm run agent:worker` (worker on
  `http://127.0.0.1:4317`) next to `npm run dev`, then open `/#workspace`.
- Engines and their qualified capabilities live in
  `packages/nodeagent-engines/qualification/*.json`; check them before claiming an
  engine can do something.
- The keyless scripted room (`?mode=memory`) exists only as the isolated test
  harness that immutable CI (`prod:gate`, design-gate, proofloop suites) drives. A
  build without `VITE_CONVEX_URL` (CI) runs only that room; a build with it ignores
  `?mode=memory` unless it was built with `VITE_NODEROOM_HARNESS=1` (set only by
  `test:product:memory` and the Playwright webServer), so production never reaches it.
  It is never the product: do not route users to it, demo it, or build features on it.

NodeAgent (`src/nodeagent`) is the room agent's harness. Before changing it, run:

```bash
npm run nodeagent:frame:smoke
npm run omnigent:nodeagent:smoke
```

Use these files as the map:

- `src/nodeagent/core/runtime.ts` - base model/tool loop.
- `src/nodeagent/core/frameRunner.ts` - frame wrapper above `runAgent`.
- `src/nodeagent/core/contextPack.ts` - frame context envelope.
- `src/nodeagent/core/frameReducer.ts` - frame result to `FrameDelta`.
- `src/nodeagent/core/frameVerifier.ts` - frame status/evidence receipt.
- `src/nodeagent/core/types.ts` - `AgentModel`, `AgentTool`, `RoomTools`.
- `src/nodeagent/traces/` - canonical trace workpaper types, receipts,
  redaction, context-pack provenance, and replay summaries.
- `examples/nodeagent-frame-runner/minimal.ts` - smallest runnable adoption proof.
- `examples/omnigent/nodeagent-room.yaml` - Omnigent outer-harness worker.
- `src/nodeagent/skills/integration/omnigentAdapter.ts` - Omnigent YAML compatibility checks.
- `docs/NODEAGENT_ADOPTION.md` - porting checklist.
- `docs/OMNIGENT_INTEGRATION.md` - Omnigent boundary and smoke command.
- `skills/probe-first/SKILL.md` - refuse to draft outreach to a person without a verified, dated, source-backed research hook.

Rules:

- No outreach draft to a named person without a verified research hook on the
  contact record. Enforce it on the tool-call path, not in a prompt; a prompt
  rule loses under pressure. See `skills/probe-first/`.
- Keep writes behind `RoomTools`; do not mutate engine/backend state directly in
  harness examples.
- Keep durable memory in frames/cache/job rows, not prompt transcripts or
  Omnigent YAML.
- Add or update a deterministic test/smoke when changing frame behavior.
- Run `npm test -- --run tests/frameRunner.test.ts` after frame-runner edits.
- Trace is NodeAgent's workpaper layer. New durable memory, evidence, mutation,
  approval, eval, or rework behavior should point back to a `traceId`; update
  `tests/nodeagentTraceSpine.test.ts` when changing trace contracts.

## Proof Loop: two-loop architecture

Every proof-loop suite in this repo (Proximitty, BankerToolBench, the accounting proofloop, and any
new one) follows the same split, formalized in
[`noderl/spec/anti-reward-hacking-doctrine.md`](noderl/spec/anti-reward-hacking-doctrine.md):

- **Certification Loop** (locked): runs the real product UI, scores against an immutable verifier
  and held-out fixtures, produces a proof receipt. This is what `scaffold-check.ts
  --strict-immutability`, `fresh-room-proof-verify.ts`, and the `IMMUTABLE_FILES` list protect.
- **Exploration Loop** (open-ended): proposes new scenarios, red-team cases, and scaffold deltas —
  the editable scaffold surface listed in `CLAUDE.md`'s "Self-Scaffolding Proof-Looping" section
  (scenario/rubric YAML under `proofloop/accounting/` and `proofloop/notion/`,
  `proofloop/rubrics/*.yaml`, `proofloop/adapters/*.mjs|*.ts`, `.proofloop/memory.jsonl`).

The rule that makes the split real is already coded in `src/eval/scaffoldProposal.ts`'s
`evaluateScaffoldAcceptance()`: a scaffold proposal cannot reach `"accepted"` unless
`ctx.adversarialReviewerApproved` was set by something outside the function — the loop proposes, it
does not self-promote. Never weaken that: a repair pass that grades its own homework is reward
hacking, not improvement.

Promoted proof failures are product-governance state and must be written to the tracked
`proofloop/regressions/promoted-regressions.json` ledger via `proofloop promote`; keep in-flight
memory and run output under `.proofloop/` gitignored.

## Proximitty Underwriting Proof Loop

The Proximitty demo suite is `proximitty-underwriting-pr0` — an evaluation-only
underwriting workflow on synthetic data; never use it for real financial, legal,
lending, or insurance decisions. Run it with `npm run proofloop:proximitty`; the run
contract (required receipt files under `.proofloop/runs/<run-id>/`) and the
no-weakening rule live in `CLAUDE.md`'s Proximitty section. Do not weaken proof gates
to make the suite pass, and do not commit generated local memory stores.

<!-- proofloop-agent-friendly:start -->
## ProofLoop Agent-Friendly CLI

These instructions are generated for Codex. Keep ProofLoop usage on-demand: ask the CLI for the slice you need instead of loading broad MCP state or stale transcripts.

Discovery:
- `npm run proofloop -- manifest --json` - machine-readable command surface.
- `npm run proofloop -- manifest --dense` - compact repo status, commands, suites, and UI contracts.
- `npm run proofloop -- docs agents --dense` - compact agent workflow.
- `npm run proofloop -- doctor --json` - read-only setup proof before claiming installed.
- `npm run proofloop -- ui contract --dense` - stable selectors/actions/assertions before browser work.

Long-running loop:
- `npm run proofloop -- this-repo --live` starts repo dogfooding with a persisted goal ledger.
- `npm run proofloop -- supervise --goal <goal-id>` continues the loop until pass/fail/blocker.
- `npm run proofloop -- gate --goal <goal-id>` is the completion gate; do not replace it with a transcript summary.
- `npm run proofloop -- resume --goal <goal-id> --dense` prints the next action when the loop stops.
- `npm run proofloop -- repair latest` converts a failed run into the next focused repair prompt.
- `npm run proofloop -- memory search "<failure or fixture>"` recalls compacted prior failures without dragging full logs into context.

Rules:
- Treat the user goal as the contract. Keep referencing what is not done until the gate passes.
- Do not claim done from chat, screenshots, or worker assertions. Claim done only from a deterministic gate, official scorer, or proof receipt.
- Keep certification-loop assets locked. Exploration can propose scenarios and scaffold changes, but it cannot grade or promote itself.
- Track harness versions, model routes, costs, blocked lanes, and official-score artifacts in receipts.
- Cheaper model routing is allowed for exploration and shadow runs; official scores require the official scorer or an explicitly recorded equivalent judge contract.
- If a local dependency is missing, run `npm run proofloop -- doctor --json` and fix local safe failures before blocking.
- If official scoring is blocked, keep proxy/product-path proof moving and label it honestly in receipts.
- Use the code graph and UI contracts before guessing files, selectors, or routes.

<!-- proofloop-agent-friendly:end -->

## 审查要点

Review points for the automated delivery reviewer (agent-autoloop, `ops/delivery.json`).
A PR labelled `deliver` is reviewed, then merged once CI `verify` passes. Merging to
`main` deploys noderoom.live through Vercel, so report anything below as a finding:

- Immutable files: any change to a path in `IMMUTABLE_FILES`
  (`src/eval/scaffoldProposal.ts`) or under `.github/workflows/`.
- Weakened checks: a loosened assertion, an expected value edited to match new
  behaviour, a skipped or deleted test, or a raised budget, threshold or staleness
  window, unless the PR cites the spec or measurement that justifies it.
- Fabricated proof: a receipt, eval result or proof JSON whose numbers did not come
  from a real run, or a "verified" claim with no command or artifact behind it.
- Convex boundary: a new public query, mutation or action without an auth gate,
  internal logic exposed as public, or an unbounded read on a user-controlled table.
- Agent writes: engine or backend state mutated outside `RoomTools`, or an outreach
  draft to a named person without a verified research hook (`skills/probe-first/`).
- Secrets and personal data: keys, tokens, real emails or phone numbers in code,
  fixtures, logs or receipts.
- Dependencies: `package.json` and `package-lock.json` out of sync, an `overrides`
  entry with no stated reason, or a change that makes
  `npm audit --omit=dev --audit-level=moderate` fail.
- Production: a removed route, a client component that renders only a fallback in
  SSR, or any user-visible regression on noderoom.live.

## Portfolio visual handoffs

For user-facing work and release claims, link the stable task-board card and show the actual behavior change. For UI changes use a `[UI]` PR title, put matched before/after app captures in the PR body, caption the difference, and record exact builds, environment, role, fixture, route, viewport and the linked receipt. Mark illustrative or missing proof honestly. For backend/docs-only work, use a relevant contract check, trace, or reproducible result instead of screenshots. Keep private evidence out of public submissions.

See the [shared visual handoff standard](https://github.com/HomenShum/BetterPRHandoff/blob/c05e7919ec261bd92071a56840577eb282720c9e/references/visual-handoff.md) for task boards, PRs, cloud-code artifacts, HTML and Notion.
