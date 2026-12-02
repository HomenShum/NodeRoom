# NodeRoom Fresh-User Vertical Proof

Generated: 2026-12-02 (supersedes the 2026-10-31 receipt)

## Scope

This receipt follows a first-time visitor entering the product through the visible
funnel, running the zero-cost NodeAgent route read-only, and opening the
work-artifact, run-trace, and entity-graph surfaces. It is product-path evidence,
not a substitute for benchmark scorer receipts.

It was produced by an agent driving real browsers against production and
transcribing what the UI rendered: a fresh headless Playwright context for the
cold-visitor probe, and the owner's Chrome (Claude in Chrome) for the
authenticated run. The agent did not click the sign-in control and typed no
credentials.

## Live Path (all steps through the visible product, 2026-12-02)

1. Cold-visitor probe (fresh browser, no storage, 2026-12-02T10:10Z): landing →
   "Try a sample room" → sample dialog "Explore a synthetic workspace" → "Start
   sample room" → "Sign in to start a sample room" → Continue with GitHub →
   **github.com's login page, "to continue to NodeRoom Production"**, with the
   OAuth callback on `zealous-goshawk-766.convex.site`. Screenshots:
   `cold-landing.png`, `cold-sample-dialog.png`, `cold-signin-gate.png`,
   `github-redirect.png`.
2. Authenticated entry: the owner's Chrome first showed "Sign in to join this
   room"; the existing live room `NRSDDEYWAZI` ("Startup Banking Diligence War
   Room", sample-data banner shown) then loaded via `?room=NRSDDEYWAZI`. No new
   room was created. Before the run the room chat held 8 messages.
3. Route control: the visible picker offers Adaptive (recommended) / Free /
   Top paid / Specific model. Selected **Free**; the composer showed Free $0.
4. Sent once (2026-12-02T10:15:50Z): `@nodeagent read the Open questions /
   workplan notebook and summarize its existing human blocks without changing
   anything. Cite exact block IDs.`
5. NodeAgent ran on `openrouter/free-auto` and finished "completed": 3 model
   turns and 2 tool calls, `list_artifacts` (6 room artifacts) then
   `read_notebook`, with no tool error. The UI shows the route as
   `openrouter/free` and does not display the resolved model. Trace wall-clock
   25.1s, $0.000 cost, 0 changes.
6. The answer cited the five pre-existing human blocks by exact ID —
   `legacy-dac84c29-1` through `legacy-dac84c29-5` — matching the 2026-07-12
   baseline, and reported the notebook at version 1.
7. Run Trace opened from the room (header: 42 room events): 4 spans with
   per-span durations (context.gather×2 282ms, list_artifacts 39ms,
   read_notebook 243ms), version chip v246 → v247.
8. Work Artifacts opened: proof bundle receipt `ce81a0e6` — 9 artifacts,
   0 evidence, 16 review items, 0 traces; Review Center reports 0 pending,
   0 edits, 0 rebases (the run was read-only). Live performance: 10 messages
   (4 human · 6 agent), 2 tools, 0 agent traces, $0.000; "6 agent messages - 3
   grouped runs - 0 traces". The proof graph row reads 62 nodes, 133 edges,
   0 backed facts.
9. Entity Graph opened (Entity view): 11 nodes and 18 edges; the live-session
   graph rail reports 0 entities.

## Differences from the 2026-10-31 receipt

- The run had no tool error (3 turns, 2 tools). On 2026-10-31 `read_notebook`
  failed once with `artifact_not_notebook` and recovered (4 turns, 3 tools).
- The resolved model is not displayed; the UI shows only `openrouter/free`
  (2026-10-31: `cohere/north-mini-code:free`).
- Trace wall-clock 25.1s over 4 spans (2026-10-31: 16.7s over 5 spans).
- The Room trace header still reads 42 events and the version chip still reads
  v246 → v247, the same values as on 2026-10-31, although this run was added.
- The run details list "Mutations 2" while the review strip shows 0 changes and
  the notebook stayed at version 1.
- The proof bundle is unchanged (receipt `ce81a0e6`, same four counts) and
  still reports 0 traces while the Run Trace view shows this run's spans.

These are recorded as observed, not explained; each needs its own investigation
before a surface claim depends on it.

## What this receipt does NOT claim

The 2026-07-12 receipt's deeper feature proofs — collaborative deck versioning,
the notebook kernel's bounded expression, and the governed agent-edit approval
flow — were not rerun and stay retired from this claim. Re-prove them
individually if a surface claim needs them.

No screenshots of the authenticated surfaces were saved; their values were read
in the owner's browser and transcribed.

Machine-readable receipt: `docs/eval/noderoom-fresh-user-vertical-proof.json`.
Evidence: `.qa/evidence/20261202-fresh-user-proof/`.
