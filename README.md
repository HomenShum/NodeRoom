<div align="center">

# NodeRoom

### A live room where humans and NodeAgents edit together — without clobbering each other.

**Public room chat, a private NodeAgent, and shared spreadsheet / native-notebook /
post-it surfaces — with advisory presence, versioned CAS, drafts/proposals, and
short publish leases so a human and an AI agent can work beside each other without
silent overwrite.**

![Demo room running the real collaboration scenario with the live graph rail open — 13 entities and 14 edges built from 34 real room events](docs/release/media/live-graph-rail.gif)

[Watch as MP4](docs/release/media/live-graph-rail.mp4) · every edge is a real trace event ([analysis](docs/GRAPH_INTEGRATION.md)) · regenerate: `node scripts/record-live-graph-rail.mjs`

`multi-panel room` · `public + private agents` · `route preference` · `presence + intent claims` · `draft-for-merge` · `per-room traces` · `NodeMem memory` · `live Convex + real LLM`

[Why Convex](#why-convex-and-why-not) · [Architecture evolution](#collaboration-architecture-evolution) · [Audience fluency](#audience-world-proof-artifacts) · [Solo automation](#how-i-automated-the-process-as-a-single-person) · [Lessons](#lessons-from-building-noderoom) · [Managed writes](#managed-writes-legacy-lock-proof-and-next-lease-layer) · [Multi-user proof](docs/eval/MULTI_USER_COORDINATION_PROOF.md) · [June 2026 target](docs/TARGET_2026_06.md) · [Sequences](#live-collaboration-sequence) · [Harness reasoning](docs/HARNESS_RECURSIVE_REASONING.md) · [Orchestrator-worker routing](docs/ORCHESTRATOR_WORKER_ROUTING.md) · [Adoption](docs/NODEAGENT_ADOPTION.md) · [Why & HALO](docs/WHY_NODEAGENT_AND_HALO.md) · [Quickstart](#quickstart) · [Agent runtime](docs/AGENT_RUNTIME.md) · [NodeAgent source map](docs/NODEAGENT_SOURCE_MAP.md) · [Agent eval](docs/AGENT_EVAL.md) · [Model eval matrix](docs/eval/MODEL_EVAL_MATRIX.md) · [Feature eval backlog](docs/eval/FEATURE_EVAL_BACKLOG.md) · [Agent wiki](docs/AGENT_WIKI.md) · [Design](docs/DESIGN.md) · [Stack](docs/STACK.md) · [Walkthrough](docs/WALKTHROUGH.md) · [Architecture](docs/ARCHITECTURE.md) · [Diagrams](docs/diagrams/README.md) · [Open gaps](docs/GAPS_NOT_DONE.md)

[Interview notes](docs/INTERVIEW_NOTES.md) · [Over-engineering audit](docs/OVERENGINEERING_AUDIT.md) · [Improvement roadmap](docs/IMPROVEMENT_ROADMAP.md) · [Next priorities](docs/NEXT_STEPS_PRIORITY.md) · [Operating budget](docs/OPERATING_BUDGET.md) · [Audience workloads](docs/AUDIENCE_WORKLOADS.md)

[Deal workplan](#deal-workplan-human-readable-ownership) | [Semantic rebase](#semantic-rebase-compare-reason-swap) | [Research map](#research-backed-design-map)

[Latest Firecrawl capture change](#recent-change-firecrawl-capture-in-convex) | [Native notebook single-source fix](#native-notebook-single-source-fix) | [NodeMem memory system](#nodemem-memory-system) | [Visual plans](#learnable-architecture-visual-plans) | [Convex components](#convex-components-we-reuse) | [Changelog](docs/CHANGELOG.md)

</div>

## New here? Read four files, in this order.

This README is 2,500+ lines of proof and history. It is **not** the way in.

| Read | Why |
|---|---|
| **[docs/START_HERE.md](docs/START_HERE.md)** | One real user request — "@nodeagent recompute the Q3 variance column" — followed through the code in the order it executes, from the script tag to the database write. Start here. |
| [docs/codebase/](docs/codebase/) | Stack, structure, architecture, conventions, integrations, testing, and **what is currently broken** (`CONCERNS.md` — the test suite exits 1 on purpose; read why before you assume you caused it). |
| [.tours/](.tours/) | The same walk, clickable, with the VS Code CodeTour extension. Every step carries the `pattern` its cited line must match, and `tests/walkthroughCitations.test.ts` asserts it — a line number alone would prove the anchor is in range, never that it is the right one. |
| [docs/SIMPLIFICATION_REPORT.md](docs/SIMPLIFICATION_REPORT.md) | What the last reduction pass deleted, what it measured, and every finding it deliberately left alone. |

Run it with no keys and no database:

```bash
npm install && npm run dev      # then open /?mode=memory and click "Try sample room"
```

> **Benchmark claims come ONLY from the generated Proof Release block below and the
> live board** ([`docs/eval/PROOFLOOP_BENCHMARK_BOARD.md`](docs/eval/PROOFLOOP_BENCHMARK_BOARD.md)).
> Benchmark numbers in the prose further down this README are a historical snapshot —
> do not quote them. Status vocabulary: [`docs/eval/CERTIFICATION_GATES.md`](docs/eval/CERTIFICATION_GATES.md)
> ("proven" = an official score was imported, never a leaderboard "pass").

## Results at a glance

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/release/media/proof-board-dark.svg">
  <img src="docs/release/media/proof-board-light.svg" alt="Results board for the certified proof release: one row per public benchmark lane, showing how many tasks ran and how many passed; three lanes are marked as baseline outputs with no agent run. The table under Proof Release below carries the same numbers with receipts." width="100%">
</picture>

<sub>Drawn by `node scripts/proof-board.mjs` from [`docs/release/noderoom-proof-release.json`](docs/release/noderoom-proof-release.json), the same receipt as the table below. A bar appears only where the scale is known; nothing is summed across lanes. **Three of the six lanes (FinAuditing, MBABench, Finch) scored a baseline output, not an agent run**, as their own [output manifests](docs/eval/proofloop-official-outputs/) state; those rows show that the scoring pipeline runs end to end, not what the agent can do.</sub>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/release/media/public-lanes-dark.svg">
  <img src="docs/release/media/public-lanes-light.svg" alt="Exploration lanes, unofficial: new public tasks run through the NodeAgent harness, each row naming its own scorer, sample and model." width="100%">
</picture>

<sub>**Exploration lanes are unofficial** and are not part of the certified release: our own runs, our own scorers, small samples. FinQA: 43 of 50 correct by numeric match on the first 50 public test cases, one run, `gpt-6.1-terra` through the NodeAgent frame runner. All 1,147 test questions, with the excerpt handed to the agent and one model call each: 898 of 1,147 correct (78%). The two rows are not comparable. [Receipt](docs/eval/public-lanes/finqa-first50.json) · [full-set receipt](docs/eval/public-lanes/finqa-full-1147.json) · [method and limits](evals/public-lanes/finqa/README.md).</sub>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/release/media/case-gallery-finqa-first50-dark.svg">
  <img src="docs/release/media/case-gallery-finqa-first50-light.svg" alt="FinQA case gallery: one cell for each of the 50 cases, 43 correct and 7 missed, with each missed question, its reference answer and what the agent said." width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/release/media/finauditing-controls-dark.svg">
  <img src="docs/release/media/finauditing-controls-light.svg" alt="FinAuditing run with controls. FinRE, 440 cases, accuracy: a rule on the question's wording with no model and no filing 100.0%; agent with no filing 80.2%; agent with the whole filing 96.4%; agent searching the filing with tools 95.0%. FinSM, 330 cases, macro-F1: one fixed list per question fitted on the answers, no model, 17.1%; agent with no filing 0.0%; agent with the whole filing and the benchmark's task text 9.9%; the same plus one line saying how to write an answer 43.4%. FinMR, 332 cases, both values right by the judge's written rules applied in code: code that finds the fact and flips its sign, no model, 13.6%; agent with no filing 0.0%; agent with the whole filing 31.0%." width="100%">
</picture>

<sub>**FinAuditing, run with controls** (unofficial, one run each, `gpt-6.1-terra`). Three public audit tasks over company XBRL filings, each run beside controls: runs with no filing, or with no model at all. **In this release FinRE does not test reading the filing**: a three-line rule on the question's wording answers all 440 cases, more than any model run (424 with the whole filing, 418 searching it with tools, 353 with no filing). **FinSM's reference answers use a form the agent is never shown**: 283 of 330 are written `axis=member`. With the benchmark's task text the agent scores 9.9% macro-F1; with one added line stating the form, 43.4%. That line changed what the agent looked for as well as how it wrote the answer, and that row is our setting, not the benchmark's. This lane does not show that FinSM needs the filing: a fixed list per question fitted on the answers scores 17.1% with no filing and no model. **On FinMR the controls score low, as they should**: the agent gets both values right in 103 of 332 (31.0%) with the whole filing, against 0 with no filing and 45 for code with no model. That is scored by the judge's three written rules applied in code, not by the benchmark's judge model, so it is not the benchmark's score. In 128 of the 332 cases no fact of the item asked about carries the reference value in what the agent is shown; it answered zero in all of them, as the task says to, and was marked wrong. [Method, findings and limits](evals/public-lanes/finauditing/README.md) · [receipts](docs/eval/public-lanes/finauditing/).</sub>

<!-- proof-release:start -->
<!-- Generated by `npm run proofs:publish`; do not edit this block by hand. -->
## Proof Release: Methods, Results, And Receipts

**Certification status:** `certified` - all required receipts and the persisted gate pass

The current packet covers **1,739/1,739 staged official tasks** and keeps execution coverage separate from task performance. [Full methods, findings, fixes, versions, and limitations](docs/release/NODEROOM_PROOF_RELEASE.md).

| Lane | Executed coverage | Measured result | Receipt |
|---|---:|---|---|
| SpreadsheetBench V1 | 912/912 | 70/912 official pass; avg 0.096126; candidate proxy 89/912, avg 0.335084 | [JSON](docs/eval/spreadsheetbench-v1-accepted-official-scorer-receipt.json) |
| SpreadsheetBench Verified400 | 400/400 | 14/400 candidate proxy pass; avg 0.259266 | [JSON](docs/eval/spreadsheetbench-v1-verified-400-model-run.json) |
| SpreadsheetBench V2 | 321/321 | 0/321 official pass; avg 0; candidate proxy 0/321, avg 0.523337 | [JSON](docs/eval/spreadsheetbench-v2-accepted-official-scorer-receipt.json) |
| FinAuditing | 332/332 FinMR rows | FinRE macro F1: 0.162658; cost $0.041812; **baseline output, no agent run** | [JSON](docs/eval/proofloop-official-scores/finauditing.json) |
| MBABench | 38/38 cases | Mean score: 11.513158; cost $6.67212; **baseline output, no agent run** | [JSON](docs/eval/proofloop-official-scores/workstreambench.json) |
| Finch / FinWorkBench | 172/172 tasks | Mean score: 0.087209; cost $1.368019; **baseline output, no agent run** | [JSON](docs/eval/proofloop-official-scores/finch.json) |

> Honest boundary: a completed task receipt proves the model produced a candidate and reached the scorer. It does not mean the candidate passed. Proxy judges never become official scores.

> Baseline lanes (FinAuditing, MBABench, Finch / FinWorkBench): the scored outputs were an unchanged or placeholder baseline, as each lane's output manifest under `docs/eval/proofloop-official-outputs/` states. Those rows show that the scoring pipeline runs end to end, not what the agent can do.

[![Storyboarded NodeRoom proof release](episodes/noderoom-proof-release-v1/renders/teaser.gif)](episodes/noderoom-proof-release-v1/renders/short.mp4)

[Full proof video](episodes/noderoom-proof-release-v1/renders/short.mp4) | [Storyboard](episodes/noderoom-proof-release-v1/storyboard.yaml) | [Media manifest](episodes/noderoom-proof-release-v1/media-manifest.json) | [Visual judge: publish, 16/16](episodes/noderoom-proof-release-v1/judge.md)

<details><summary><b>Live product proof: deck, notebook, graph, and scoped chat</b></summary>

| Collaborative deck | Notebook kernel |
|---|---|
| ![Collaborative deck proof](docs/synthesis/proof/m24-deck-collaboration-proof.png) | ![Notebook kernel proof](docs/synthesis/proof/m25-notebook-kernel-proof.png) |
| Graph clusters | Scoped chat context |
| ![Graph cluster drag proof](docs/synthesis/proof/m26-graph-cluster-drag-proof.png) | ![Scoped chat context proof](docs/synthesis/proof/m27-chat-context-proof.png) |

</details>

<details><summary><b>Six-persona fresh-user dogfood: 6/6 passed, 0 console errors</b></summary>

| Analyst | Researcher | Finance operator |
| --- | --- | --- |
| ![Analyst fresh-user proof](docs/release/media/persona-analyst.png) | ![Researcher fresh-user proof](docs/release/media/persona-researcher.png) | ![Finance operator fresh-user proof](docs/release/media/persona-finance-operator.png) |

| Founder | Reviewer | Guest observer |
| --- | --- | --- |
| ![Founder fresh-user proof](docs/release/media/persona-founder.png) | ![Reviewer fresh-user proof](docs/release/media/persona-reviewer.png) | ![Guest observer fresh-user proof](docs/release/media/persona-guest-observer.png) |

[Machine-readable persona receipt](docs/eval/noderoom-persona-dogfood-receipt.json)

</details>

[Fresh-user vertical receipt](docs/eval/NODEROOM_FRESH_USER_VERTICAL_PROOF.md) | [Machine-readable live receipt](docs/eval/noderoom-fresh-user-vertical-proof.json) | [Machine-readable release](docs/release/noderoom-proof-release.json) | [Finch judge contract](docs/eval/FINCH_JUDGE_CONTRACT.md) | [Recovery costs](docs/eval/FINCH_RECOVERY_COST_LEDGER.md) | [Free-model gauge](docs/eval/PROOFLOOP_FREE_OPENROUTER_NODEAGENT_GAUGE.md) | [Social drafts and media map](docs/release/NODEROOM_SOCIAL_COPY.md) | [Reproduce](docs/eval/LOCAL_BENCH_SETUP.md)
<!-- proof-release:end -->

---

NodeRoom is a collaborative room where a **public room NodeAgent** and your **private NodeAgent**
work alongside humans on shared spreadsheet, notebook, and post-it surfaces. The hard part — and the
point — is that **an agent and a human never silently overwrite each other**: committed edits carry
per-element versions (CAS), presence/intent is advisory rather than a disabled overlay, agents draft
or branch work from a committed snapshot, and publishing uses checked writes that either commit
cleanly or become reviewable conflict proposals.

## Live graph rail

![Live session graph rail fed by real room events](docs/release/media/live-graph-rail.png)

The collapsible right-rail panel (`src/ui/graph/LiveGraphRail.tsx`, rendered by the vendored
[@homenshum/nodegraph-live](vendor/nodegraph-live/README.md)) draws the room's real trace
events — edits, locks, drafts, proposals — as interaction-history (traversal) edges only:
room events carry no measured counts and no versioned curated source, so the rail never
shows measured-evidence or assertion edges it cannot back. Regenerate with
`node scripts/capture-live-graph-rail.mjs` (exits nonzero if the rail shows 0 entities).

### On the live Convex tier

![Live Convex tier: sample room on a real Convex deployment with the rail populating from Convex trace rows — seeded artifacts, a NodeAgent intent proof, and a pending conflict proposal](docs/release/media/live-graph-rail-live.gif)

[Watch as MP4](docs/release/media/live-graph-rail-live.mp4) · regenerate: `node scripts/record-live-graph-rail.mjs --live`

Same rail, but every event is a row in the Convex `traces` table streaming back over a
reactive subscription: creating the sample room seeds the artifacts, `__runConflictDrill`
files a real proposal (the NodeAgent intent-proof traces you see), and the graph's
artifact/element nodes come from the `refs` column those trace writes now carry.
Honest caveats: the clip is keyless — the dev deployment has no model keys, so the
`__runCollab` agent job enqueues but its model call fails over honestly (`retrying`,
no fabricated edits), and the live scenario is smaller than the memory-mode script
(fewer events, so fewer nodes). Gate: `node scripts/capture-live-graph-rail.mjs --live`
exits nonzero unless the rail shows entities AND at least one edge from Convex rows.

## Collaboration Architecture Evolution

The legacy choices were useful proofs, but they were not exactly the product
shape we want for fast human+agent coediting:

- **Affected-range locks** made no-clobber behavior easy to prove and easy to
  inspect in evals. They are too heavy as the everyday UX: a visible blocked
  region feels like a reservation system, not Google Sheets or Figma.
- **Full HTML blur commits** were a practical checkpoint/export path for the
  early note editor. They are too coarse for serious notebook sync: one small
  text edit becomes a whole-document write, conflict feedback is poor, and the
  user has to wait for blur/save semantics instead of seeing live collaboration.
- **Hot, broad spreadsheet index refreshes** were safe for correctness while the
  semantic layer was young. They are too expensive for the critical edit loop,
  so indexing needs to be incremental, coalesced, and backgrounded.
- **Client-side route/model policy knobs** helped product iteration. They are
  not a security boundary: the client should submit intent and preferences, and
  the server should derive model policy, approval policy, evidence policy,
  allowlists, rate limits, and auto-allow behavior.

The direction now is stable structure first, then low-friction collaboration:
cells, notebook blocks, slide components, and deck-plan JSON should carry durable
ids; presence and intent claims show who or what is active without locking the
work surface; agents build patch bundles against the last committed tick; publish
is an advisory short exact-target commit-lease signal plus final CAS; and Compare-Reason-Swap proposals
appear only when the meaning truly conflicts. The first spreadsheet slice of
this direction is shipped through `presenceClaims`, server-side agent intent
claims on the normal RoomTools write path, review-mode stale-agent CRS proposals,
server-derived public job policy, and coalesced index refresh. The native
ProseMirror notebook path now owns live note text when
`VITE_NOTEBOOK_SYNC=prosemirror`; idle/blur queues actor-authenticated
`markNotebookDirty` metadata, the read model renders beside the editor, and an
Agent Work Plan can be drafted and approved by exact `planHash` before any job is
queued. The legacy Tiptap full-HTML blur path remains only the fallback when the
native notebook flag is off. PowerPoint is still target architecture:
`deck-plan` JSON should become the source of truth, with HTML/PPTX/PDF as
derived preview/export surfaces.

The defensible parity claim is scoped: NodeRoom has Google Sheets/Figma-style
live coediting primitive parity for its room contract when the live gate is
green. Multiple browser sessions observe the same Convex-backed state; per-cell
human presence and server-owned agent intent/commit-lease indicators are
advisory rather than blocking; durable writes carry base versions and pass final
CAS; stale agent writes become CRS/review proposals instead of clobbering human
edits. This is not literal Google Sheets or Figma product parity: it does not
claim full Sheets formulas/charts/pivots/offline history/permissions parity or
full Figma canvas/vector/branching parity.

The current reasoning direction is also explicit: "Fable-like" recursive context
and multi-frame reasoning are harness capabilities, not provider dependencies.
NodeAgent owns durable frames, context packs, entity/facet cache, OKF evidence,
verification, trace workpapers, and managed writes; Omnigent, when used, stays
the optional outer meta-harness for policies, sessions, sandboxing, and
model/harness selection.

### Orchestrator-Worker Model Routing

NodeRoom uses an **orchestrator-worker** model routing pattern — the same
architecture that OpenAI, Anthropic, and Claude Code have converged on in
2025–2026. A high-intelligence orchestrator model (`moonshotai/kimi-k3`, 1M
context) handles planning, verification, and synthesis. A cheaper worker model
(`minimax/minimax-m3`, 4x cheaper) executes bounded tool calls, search, and
evidence gathering. The orchestrator reviews worker output before committing.
(`z-ai/glm-5.2` remains a demoted fallback route, not the default.)

This maps directly to NodeRoom's five-phase frame loop:

```
intake      → orchestrator (kimi-k3)   normalize request
plan        → orchestrator (kimi-k3)   decompose, decide cache vs research
execute     → worker (minimax-m3)      search, read, write, evidence
verify      → orchestrator (kimi-k3)   check evidence, freshness, claims
synthesize  → orchestrator (kimi-k3)   summarize for room trace + UI
```

The split concentrates spend on the cognitive phases (a frontier orchestrator)
while keeping bulk execution on a cheap worker; per-job cost is bounded by the
`AGENT_MAX_USD_PER_SLICE`, `ROOM_MAX_USD_PER_DAY`, and `GLOBAL_MAX_USD_PER_MONTH`
caps rather than by model choice alone. Full design record in
[`docs/ORCHESTRATOR_WORKER_ROUTING.md`](docs/ORCHESTRATOR_WORKER_ROUTING.md).
The smallest adoption proof is runnable with:

```bash
npm run nodeagent:frame:smoke
npm run omnigent:nodeagent:smoke
npm test -- --run tests/nodeagentTraceSpine.test.ts
```

The first command proves the NodeAgent frame runner itself. The second validates
the Omnigent YAML specs, checks that an Omnigent-launched worker is pointed at
the right NodeAgent proof commands, runs the frame smoke, and writes
`docs/eval/omnigent-nodeagent-smoke.json`. The trace spine test proves runtime
events become redacted, replayable `NodeAgentTrace` workpaper receipts. If the
Omnigent CLI is installed, use `omni run examples/omnigent/nodeagent-room.yaml`
for the outer harness live check.

Trace is the signature dish: not debug logs, but the proof layer connecting user
prompt, visible UI context, context pack, tools, evidence, mutations, approvals,
final artifacts, evals, and replayable UI proof. The coding-agent starting point
is [`docs/traces/TRACE_COOKBOOK.md`](docs/traces/TRACE_COOKBOOK.md).

## NodeRoom, NodeAgent, And NodeTrace

NodeRoom is the live reference app. It proves the end-to-end product behavior:
shared room state, managed locks, draft/review flows, Convex-backed durable
agent jobs, source-backed evidence, and the Trace Lens UI used by real room
surfaces.

Two public repos are extracted from this app so other teams can adopt the pieces
without copying the whole room:

- [NodeAgent](https://github.com/HomenShum/NodeAgent): the canonical agent
  harness and durable runtime contract. Use it when another app wants the
  frame runner, context packs, verifier receipts, SQLite/Convex adapter shape,
  trace workpaper contract, Omnigent compatibility, and the no-key local
  dashboard scaffold.
- [NodeTrace](https://github.com/HomenShum/nodetrace): the portable Trace Lens
  UI and SQLite setup. Use it when another app already has an agent runtime and
  only needs Review/Builder trace surfaces, business proof cards, bounded
  runtime rows, and server-gated code ownership.

Update flow is intentional: NodeRoom gets the newest product Trace Lens behavior
first; NodeTrace should mirror the portable subset. The current portable Builder
ownership shape is component, query, mutation, skill, and test ownership behind
a privileged route. `nodetrace` now proves a 125-step QA-agent trace fixture, so
an external team can prompt their coding agent to inject Trace Lens into a demo
without adopting NodeAgent.

It runs in **two modes from the same code**:

- **No keys** — a deterministic in-memory engine + scripted agents. `npm run demo` / `npm run dev`.
- **Live** — a real **Convex** backend (reactive, optimistic) + a server-side model-routed LLM
  agent selected by `AGENT_MODEL`. Routes are promoted by ladder evidence, not provider brand.
  Verified end-to-end: the agent locks → CAS-edits → releases on real infra and the UI
  syncs reactively.

## Recent Change: Firecrawl Capture In Convex

The latest server-agent update makes source capture work where it belongs:
inside Convex actions, through a server-only NodeAgent tool registry.

Plain version: NodeRoom now has two capture lanes instead of one overloaded
path. **Firecrawl** is the default Convex action lane for public web evidence:
the agent asks to capture a source, Firecrawl fetches it over HTTP, the
reasoning step extracts structured evidence, and Convex records the result in
the room trace. **Browserbase** stays available for exact-browser workflows,
walkthrough recording, and pixel/box evidence, but it is not imported by the
browser-safe tool registry.

Why this matters:

| If we do not split the lanes | With the Firecrawl adaptation |
|---|---|
| Browserbase/Playwright-style dependencies can leak into browser or Convex bundles that should stay simple. | The browser-safe tools stay small; Convex runners import a server-only registry. |
| A server agent may fail before it can capture the source it needs for a finance or GTM claim. | A Convex action can call `capture_source` through Firecrawl and persist source-backed evidence. |
| The architecture is hard to explain: one capture path tries to be browser UI, server action, and worker automation all at once. | The rule is clear: Firecrawl for Convex HTTP capture; Browserbase for external exact-browser capture. |
| Trace evidence is inconsistent because capture is optional or text-only. | Captures record URL, title, extracted data, and step metadata back through the NodeAgent room port. |

Tracked in [`docs/CHANGELOG.md`](docs/CHANGELOG.md) and implemented by
`SERVER_PRODUCTION_ROOM_TOOLS` plus
`src/nodeagent/skills/search/captureSourceFirecrawlTool.ts`.

The same update also adds the passive-room substrate for the singular core
workflow: "user joins a room, captures a note/file/spreadsheet row, and either
fills it manually or lets NodeAgent enrich it later." Successful cell edits and
file uploads now enqueue `roomActivityOutbox` rows; the Convex Debouncer
component collapses rapid edits into one quiet-window scan; `fileProcessingJobs`
tracks Convex storage, Transloadit, and future ConvexFS processing ids without
making those external ids canonical; `sourceCaptures` and `evidenceFacts` give
Firecrawl captures a banker-grade evidence ledger.

| If we do not add this substrate | With the passive-room adapters |
|---|---|
| Every keystroke or pasted row can become an expensive LLM/search call. | Rapid edits debounce into one scanner pass after the user stops typing. |
| The agent re-searches the same company/person/file because it cannot see pending or cached work. | Outbox rows, file-processing jobs, and entity/facet cache keys give the harness a place to dedupe and reuse. |
| Upload processing ids, provider file ids, and storage ids get mixed together. | Raw Convex storage ids remain canonical; Transloadit/ConvexFS/provider ids are adapter metadata. |
| A source-backed cell cites a screenshot or URL loosely. | `sourceCaptures` and `evidenceFacts` can point CellPayload evidence at exact extracted facts. |

## Native Notebook Single-Source Fix

The native notebook / ProseMirror sidecar now has a dedicated documented fix
because it is the smallest version of the whole NodeRoom promise: **capture
human intent, notice it once, and keep the agent behind an approval boundary.**

The failure mode was subtle. ProseMirror Sync could emit a snapshot while the
regular NodeRoom note commit also flowed through `applyCellEdit`. If both paths
called `enqueueRoomActivity`, one messy banker note could create duplicate
passive-intelligence work with different dedupe keys. In the live room, that
looks like duplicate Research prompts and wasted model/search cost.

The bridge rule is:

```text
ProseMirror onSnapshot -> notebookDocuments hash/version only
transitional applyCellEdit commit -> one roomActivityOutbox enqueue
```

The target rule is sharper:

```text
ProseMirror Sync owns live notebook text
actor-authenticated dirty metadata owns processing triggers
ACL-gated processor reads latest ProseMirror snapshot
processed read model feeds passive intelligence; OKF links are adapter work
Agent Artifacts hold plans, diffs, evidence, coach feedback, and reviews
user approval owns source-surface mutation
```

The full explainer is
[`docs/PASSIVE_NOTEBOOK_SINGLE_SOURCE_FIX.md`](docs/PASSIVE_NOTEBOOK_SINGLE_SOURCE_FIX.md).
The before/bridge/target code panels are generated with Shiki and checked in at
[`docs/visuals/passive-notebook-single-source-code.html`](docs/visuals/passive-notebook-single-source-code.html).
Regenerate them with `npm run docs:code-visuals`.
The local MDX visual plan is
[`plans/passive-notebook-single-source-fix/plan.mdx`](plans/passive-notebook-single-source-fix/plan.mdx).

The first target backend slice is also shipped:

- `convex/schema.ts`: `notebookDirtyEvents`, `notebookProcessingJobs`,
  `notebookBlocks`, `notebookClaims`, `notebookMentions`, `agentArtifacts`.
- `convex/notebookProcessing.ts`: `markNotebookDirty` mutation,
  `processNotebookDirtyEvent` action, read-model commit mutation, and
  owner-filtered read-model query.
- `convex/agentArtifacts.ts`: `agent_work_plan` creation and approval by exact
  `planHash`, with the approved hash copied to the queued `agentJobs` request.
- `src/ui/panels/Artifact.tsx`: native notebook idle/blur dirty metadata,
  visible read-model sidecar, affected-source work-plan card, and approve-by-hash
  review surface.
- `tests/notebookProcessingTarget.test.ts`: end-to-end backend regression for
  dedupe, ACL/revocation, private isolation, passive classifier reuse, and
  approved-plan job creation.
- `e2e/notebook-workplan-live.spec.ts`: live browser proof that a messy notebook
  note becomes a read model, sidecar Agent Work Plan, approved queued job, and
  room-trace receipt without replacing the editor with a blocking loading state.

In Convex terms: `query` functions reveal notebook capability secrets only after
requester proof; `mutation` functions own durable source changes and dirty
metadata; `action` functions do outside model/capture work and return to
mutations for writes. If this moved to Postgres, Firestore, Supabase, DynamoDB,
or Rails, the same invariant would hold: do not attach business-event enqueue
to low-level editor snapshots; create actor/policy-aware dirty events and
process them through the checked source/read-model pipeline.

## NodeMem Memory System

NodeMem gives the NodeAgent durable room memory: it records activity episodes,
compiles them into entities and facts, and assembles a bounded ContextPack that
gets injected into the agent's system prompt — so the agent recalls prior room
context without re-reading the full transcript.

The design is deliberately phased to avoid the workpool saturation and hot-row
OCC conflicts that plagued the earlier Passive Room Intelligence pipeline:

| Phase | Mode | What happens | What doesn't happen |
|---|---|---|---|
| **1 — Offline core** | (test only) | Deterministic classifier detects entities; compiler extracts facts; retrieval planner assembles ContextPacks; 21 fixture tests pass. | No Convex calls, no LLM calls, no agent runtime changes. |
| **2 — Shadow mode** | `NODEMEM_MODE=shadow` | `scanActivityRow` records append-only episodes to `nodeMemEpisodes` with content-hash dedup. Background `compileBatch` action compiles episodes into `nodeMemEntities` + `nodeMemFacts`. | No injection into agent prompt. No compilation inside the record mutation. No `agentJobs` writes. |
| **3 — Active A/B** | `NODEMEM_MODE=active_ab` | Before each `runAgent` call, `assembleContextPackForJob` query fetches entities/facts and `injectMemoryIntoSystemPrompt` appends a bounded system-context block (1200 tokens max). | No ContextPack as user message. No blocking on memory fetch failure (fails open to base prompt). No LLM calls in compilation. |

### Data flow

```mermaid
sequenceDiagram
  autonumber
  participant User as "Room user"
  participant Scan as "scanActivityRow"
  participant Ep as "nodeMemEpisodes"
  participant Compile as "compileBatch (background)"
  participant Ent as "nodeMemEntities/Facts"
  participant Agent as "runRoomAgent"
  participant Pack as "assembleContextPackForJob"
  participant Inject as "injectMemoryIntoSystemPrompt"
  participant LLM as "Model"

  User->>Scan: types chat message / edits cell
  Scan->>Scan: classifyActivity(text)
  alt NODEMEM_MODE != off and text >= 12 chars
    Scan->>Ep: insert episode (content-hash dedup)
    Note over Ep: append-only, no compilation
  end

  par background compilation
    Compile->>Ep: fetch uncompiled batch
    Compile->>Ent: upsert entities + facts (deterministic)
    Compile->>Ep: mark compiled
  end

  User->>Agent: "@nodeagent research X"
  alt NODEMEM_MODE = active_ab
    Agent->>Pack: assembleContextPackForJob(roomId, goal)
    Pack->>Ent: query entities + facts by relevance
    Pack-->>Agent: ContextPack (evidence + graphFacts)
    Agent->>Inject: injectMemoryIntoSystemPrompt(basePrompt, pack)
    Inject-->>Agent: augmented system prompt
  end
  Agent->>LLM: model call with augmented prompt
  LLM-->>Agent: response with tool calls
  Note over Agent: memory injection never blocks<br/>fails open to base prompt on error
```

### Design constraints (carried from the PRI redesign)

- **No compilation inside `recordEpisode`** — the record mutation is append-only; compilation runs as a separate background `internalAction`.
- **No LLM calls in compilation** — entity detection and fact extraction are deterministic (regex + scoring).
- **No `agentJobs` writes from NodeMem** — memory recording is completely decoupled from the job system.
- **No hot-row patches** — episodes, entities, and facts live in their own tables with zero OCC conflict risk.
- **Episode recording on committed events only** — not on keystrokes; debounced scan fires after edit quiet windows.
- **Graph-only facts marked `needs_review`** — the system context block explicitly tells the agent to verify inferred facts.
- **Fails open** — if `assembleContextPackForJob` throws, the agent runs with the base `MANAGED_LOCK_SYSTEM_PROMPT`.

### Live browser benchmark

A baseline (bare) variant was run against the live Convex deployment to verify the
agent completes a research task with NodeMem disabled. The full four-variant
benchmark (bare / shadow / bounded / full) is defined in
[`e2e/nodemem-benchmark.spec.ts`](e2e/nodemem-benchmark.spec.ts) and can be run
with:

```bash
BENCH_BASE_URL=http://localhost:5273 \
npx playwright test --config playwright.real-flow.config.ts \
e2e/nodemem-benchmark.spec.ts
```

**Baseline result (June 2026, `z-ai/glm-5.2`, live Convex):**

| Metric | Value |
|---|---|
| Task | Research UpscaleX: funding, investors, team, product → 5 sheet rows |
| Total elapsed | 105s |
| Cells filled | 5/5 |
| Model turns | 7 |
| Tool actions | 11 |
| Cost | $0.122 |
| Trace events | 14 |
| Console errors | 0 |
| Agent finding | Correctly identified UpscaleX as a VC fund (not a startup); marked unfounded fields as `needs_review` |

![NodeMem benchmark — live browser run with agent research task](docs/screenshots/nodemem-benchmark-live.png)

<sub>Live browser benchmark: fresh room, @nodeagent research prompt, agent streams
through 7 model turns and 11 tool actions to fill 5 sheet rows. The agent
fetched upscalex.ai + LinkedIn, correctly identified UpscaleX as an AI-native
seed VC fund rather than a fundraising startup, and marked funding_round and
investors as needs_review. Full report: [`docs/eval/nodemem-benchmark-report.json`](docs/eval/nodemem-benchmark-report.json).</sub>

### Fresh real-user benchmark runbook

The live BankerToolBench proof is intentionally a first-user browser run, not a
seeded replay. The benchmark starts at `/`, clicks **Create a room**, enters a
fresh live Convex room, creates a scratch sheet from the starter Home surface,
uploads official-shaped benchmark input files through the Binder upload control,
sends a public `@nodeagent` task prompt, waits for visible agent/job progress,
exports the generated deliverable package, reopens the files, and then hands the
package to the verifier.

Noderoom's one-command local path is:

```powershell
cd "D:\VSCode Projects\noderoom"
npm ci
npm run dev -- --host 127.0.0.1 --port 5273 --strictPort

# In a second shell:
npm run proofloop -- setup bankertoolbench --allow-download --limit 1 --max-bytes 250000000
npm run proofloop:live:btb
```

`npm run proofloop:live:btb` now performs the local BTB fixture setup itself if
`.tmp/official-benchmarks/btb-fixture` is missing. It defaults the browser base
URL to `http://localhost:5273`, sets `BTB_LIVE_ROOM_E2E=1`, and launches:

```powershell
npx playwright test --config playwright.real-flow.config.ts e2e/benchmark-ui-bankertoolbench.spec.ts --headed
```

The successful July 8, 2026 local run used task
`707cba99-59a7-47bd-bc4d-7f36212e99f3` (`btb-707cba99`), created fresh room
`NRRL0J4CHJ9`, uploaded:

- `betas_by_industry_category_for_WACC.xlsx`
- `Equity_Risk_Premium_for_WACC.xlsx`
- `btb-707cba99-official-task-brief.txt`

The agent then emitted a package with all required deliverable extensions:
`.xlsx`, `.xlsm`, `.pptx`, `.docx`, and `.pdf`. The receipt is
[`docs/eval/browser-receipts/bankertoolbench-live-room-proof.json`](docs/eval/browser-receipts/bankertoolbench-live-room-proof.json).
The verifier tail in that receipt shows:

```text
BankerToolBench proof check passed: stage=1/1 weightedRubric=6 run=0/1 pass positive=1/1 pass candidateBeforeEvaluator=true leaks=0/2+0/3+0/4
```

When driving the same flow through the forked Proofloop CLI, install the CLI
from the branch under test, then run it inside Noderoom:

```powershell
cd "D:\VSCode Projects\beta-fund-hackerbay-3-demo-proofloop\proofloop"
git switch agent/advisory-confidence-rubric
git pull --ff-only truefork agent/advisory-confidence-rubric
cd cli
python -m pip install -e .

cd "D:\VSCode Projects\noderoom"
proofloop task setup --benchmark bankertoolbench --refresh-adapter
proofloop task loop `
  --benchmark bankertoolbench `
  --task-source huggingface:Handshake-AI-Research/bankertoolbench `
  --pick-task next `
  --max-iterations 3 `
  --require-marker "status 200" `
  -- npm run proofloop:live:btb
proofloop task export-memory
```

On Windows, if the forked Proofloop runner cannot resolve PowerShell shims for
`npm` or `codex`, pass the `.cmd` paths explicitly. For example:

```powershell
proofloop task loop `
  --benchmark bankertoolbench `
  --task-source huggingface:Handshake-AI-Research/bankertoolbench `
  --pick-task next `
  --max-iterations 3 `
  --require-marker "status 200" `
  --codex-command "C:\Users\hshum\nodejs\codex.cmd exec --json" `
  -- C:\nvm4w\nodejs\npm.cmd run proofloop:live:btb
```

The portable pattern for any GitHub app that wants real benchmark tasks in a
fresh real-user session is:

1. Add a local setup command that materializes an official-shaped fixture from
   the benchmark source into a gitignored directory. Agent-visible files must
   exclude gold outputs, rubrics, canaries, answer keys, and evaluator-only
   paths.
2. Add a live browser spec that starts at the public landing route, creates a
   brand-new user workspace/session through the UI, and never jumps directly to
   a seeded internal route.
3. Upload benchmark inputs through the same UI a user would use. Do not mount
   files directly into app state unless the product's real user path does that.
4. Invoke the product agent from the public UI. The proof must show visible
   streaming, job status, trace/progress surfaces, and any relevant backend/API
   traffic.
5. Export or recover the generated artifacts from the product path, then reopen
   them by file type before scoring.
6. Run the verifier only after candidate artifacts exist. Record the candidate
   manifest, verifier command, verifier output tail, base URL, room/session URL,
   model route, downloaded files, screenshots, traces, and marker gates in a
   durable receipt.
7. Keep certification and exploration separate. The locked certification loop
   runs immutable verifier/scorer logic; any repair or scenario-generation loop
   can propose changes but must not self-promote its own score.
8. Use one explicit local server port per checkout and record it in the receipt.
   Stale dev servers from another worktree can make a valid proof look broken.

### ProofLoop full proxy benchmark sweep

The canonical all-family benchmark status is now
[`docs/eval/PROOFLOOP_FULL_PROXY_BENCHMARK_SWEEP.md`](docs/eval/PROOFLOOP_FULL_PROXY_BENCHMARK_SWEEP.md)
with machine-readable JSON and a browser chart at
[`docs/eval/proofloop-full-proxy-benchmark-sweep.html`](docs/eval/proofloop-full-proxy-benchmark-sweep.html).
It exists to prevent the old mistake where a `3/3` adapter smoke could be read
as full benchmark coverage.

The execution matrix is
[`docs/eval/PROOFLOOP_PROD_PROXY_BENCHMARK_MATRIX.md`](docs/eval/PROOFLOOP_PROD_PROXY_BENCHMARK_MATRIX.md)
with source JSON and a browser chart at
[`docs/eval/proofloop-prod-proxy-benchmark-matrix.html`](docs/eval/proofloop-prod-proxy-benchmark-matrix.html).
The same chart is published with the app at
[`https://noderoom.live/eval/proofloop-prod-proxy-benchmark-matrix.html`](https://noderoom.live/eval/proofloop-prod-proxy-benchmark-matrix.html)
with JSON at
[`https://noderoom.live/eval/proofloop-prod-proxy-benchmark-matrix.json`](https://noderoom.live/eval/proofloop-prod-proxy-benchmark-matrix.json).
It expands the goal into 1,354 task targets x 4 models = 5,416 model-task
attempts, tracks which tasks can be run through prod browser today, and refuses
to name an all-task winner until the matrix is complete.

The long-running attempt queue is
[`docs/eval/PROOFLOOP_PROD_PROXY_LONGRUN.md`](docs/eval/PROOFLOOP_PROD_PROXY_LONGRUN.md)
with full JSON at
[`docs/eval/proofloop-prod-proxy-longrun-plan.json`](docs/eval/proofloop-prod-proxy-longrun-plan.json).
It is the runnable control surface for that matrix: every model-task attempt has
a status, a budget estimate, a real-user prod-browser command when an adapter
exists, and an explicit non-pass blocker until a receipt exists. Local run state,
leases, receipts, and resume data live under `.proofloop/prod-proxy-longrun/`
and are intentionally ignored.

The non-technical external-runner kickoff is the two-layer ProofLoop plan:
[`docs/eval/PROOFLOOP_TWO_LAYER_CERTIFICATION.md`](docs/eval/PROOFLOOP_TWO_LAYER_CERTIFICATION.md)
with runner JSON at
[`docs/eval/proofloop-two-layer-certification-runner-plan.json`](docs/eval/proofloop-two-layer-certification-runner-plan.json).
Live production copies are published at
[`https://noderoom.live/eval/PROOFLOOP_TWO_LAYER_CERTIFICATION.md`](https://noderoom.live/eval/PROOFLOOP_TWO_LAYER_CERTIFICATION.md)
and
[`https://noderoom.live/eval/proofloop-two-layer-certification-runner-plan.json`](https://noderoom.live/eval/proofloop-two-layer-certification-runner-plan.json).
It is generated from the same denominator and long-run queue, but splits the
work the way we want users to experience it: headless capability proofs first,
prod browser/UI certification second, official scorer blockers third. Browser
verification is **not** required for every capability task; it is reserved for
room creation/join responsiveness, prod UI adapter proof, and representative
real-user certification receipts.

```bash
npm run benchmark:proofloop:two-layer-plan
npx --yes github:HomenShum/proofloop runner run --plan docs/eval/proofloop-two-layer-certification-runner-plan.json --budget-usd 100
npx --yes github:HomenShum/proofloop runner resume --run-id latest
```

The missing-family adapter contracts are versioned in
[`docs/eval/PROOFLOOP_PROD_BROWSER_ADAPTERS.md`](docs/eval/PROOFLOOP_PROD_BROWSER_ADAPTERS.md)
with JSON at
[`docs/eval/proofloop-prod-browser-adapters.json`](docs/eval/proofloop-prod-browser-adapters.json).
Current harness version: `prod-browser-adapters-2026-07-05.4`. SpreadsheetBench
V1/V2, accounting, Notion, Proximitty, and internal multi-user conflict now
have prod-browser scenarios. Adapter-ready does not mean passed; each queued
task/model still needs a receipt before an all-task winner can be claimed.

For zero-dollar model scouting, the free OpenRouter gauge is
[`docs/eval/PROOFLOOP_FREE_OPENROUTER_NODEAGENT_GAUGE.md`](docs/eval/PROOFLOOP_FREE_OPENROUTER_NODEAGENT_GAUGE.md)
with JSON at
[`docs/eval/proofloop-free-openrouter-nodeagent-gauge.json`](docs/eval/proofloop-free-openrouter-nodeagent-gauge.json).
It runs current free tool-capable OpenRouter models through the NodeAgent tool
loop only; it is not an official benchmark score. The latest gauge passed 3/4
models at estimated cost `$0.000000`.

Current generated status:

| Metric | Value |
|---|---:|
| Unique proxy task targets | 1,354 |
| Official coverage ledger declared targets, including overlapping subsets/internal tracks | 1,739 |
| Staged task targets | 1,354 |
| Prod live-browser verified task targets | 3 |
| Local live-browser verified task targets | 101 |
| Official scored task targets | 100 |
| Prod-browser runnable task targets today | 1,354 |
| Blocked task targets needing browser adapters | 0 |
| Required model-task attempts for current 4-model matrix | 5,416 |
| Existing prod-browser model-task attempt passes | 10 |
| Queued runnable model-task attempts under $100 default plan | 3,516 |
| Model-task attempts blocked by missing adapters | 0 |
| Estimated new spend for currently runnable default queue | $99.9601 |
| Estimated full current-model matrix spend after adapters exist | $246.8125 |
| Free OpenRouter model-task attempts in zero-budget plan | 5,416 |
| Free OpenRouter currently runnable attempts | 5,416 |
| Free OpenRouter live SpreadsheetBench V1 102-20 probe | 0/4 passed, $0.000000 |
| Free OpenRouter NodeAgent tool-loop gauge | 3/4 passed, $0.000000 |

The current cheapest fully passing prod live-browser proxy-adapter model is
`poolside/laguna-xs-2.1` (`3/3`, estimated OpenRouter list cost `$0.0326`).
That is only the current prod adapter-smoke winner; it is not yet a full
SpreadsheetBench/BankerToolBench/accounting/Notion/Proximitty all-task winner.
Full prod coverage still requires browser-driving the staged SpreadsheetBench
V1 912 tasks, SpreadsheetBench V2 321 tasks, the 100 BankerToolBench tasks on
`https://noderoom.live`, and the configured product-suite/multi-user tasks
through the same model matrix.

Latest live free-router probe:
[`docs/eval/PROOFLOOP_PROD_PROXY_LONGRUN_FREE_RUN.md`](docs/eval/PROOFLOOP_PROD_PROXY_LONGRUN_FREE_RUN.md)
records run `prod-proxy-free-spreadsheetbench-102-20-20260705`, a real prod UI
SpreadsheetBench V1 `102-20` one-case sweep across four current free OpenRouter
models. That run predates the Proximitty/multi-user adapter promotion, but its
SpreadsheetBench evidence remains valid. All four failed; the harness kept the
failures instead of naming a winner. Observed failure modes were agent timeout
on compacted workbook reads, unchanged or mostly unchanged XLSX exports, and one
canceled XLSX download.
The accounting browser adapter was also live-smoked on prod in
[`docs/eval/proofloop-live-accounting-free-smoke.json`](docs/eval/proofloop-live-accounting-free-smoke.json):
`qwen/qwen3-coder:free` reached the real room and trace path for `variance-calc`
but failed the proof gate after matching 4/5 expected patterns and timing out
before job completion.
The newly promoted Proximitty and multi-user adapters have prod-browser smoke
receipts too:
[`docs/eval/proofloop-live-proximitty-free-smoke.json`](docs/eval/proofloop-live-proximitty-free-smoke.json)
passed `proximitty-intake` with `qwen/qwen3-coder:free`, and
[`docs/eval/proofloop-live-multi-user-free-smoke.json`](docs/eval/proofloop-live-multi-user-free-smoke.json)
passed `multi-user-conflict-1` with `cohere/north-mini-code:free` after
`qwen/qwen3-coder:free` hit a real OpenRouter 429 rate-limit during a prior
attempt.

Refresh the ledger with:

```bash
npm run benchmark:official:task-coverage
npm run benchmark:official:ui-coverage
npm run benchmark:proofloop:full-proxy-sweep
npm run benchmark:proofloop:prod-proxy-matrix
npm run benchmark:proofloop:prod-browser-adapters
npm run benchmark:proofloop:two-layer-plan
npm run benchmark:proofloop:prod-proxy-longrun -- plan --budget-usd 100
npm run benchmark:proofloop:prod-proxy-longrun -- plan --free-openrouter --free-model-limit 4 --budget-usd 0 --json-out docs/eval/proofloop-prod-proxy-longrun-free-plan.json --md-out docs/eval/PROOFLOOP_PROD_PROXY_LONGRUN_FREE.md
npm run benchmark:proofloop:prod-proxy-longrun -- status --run-id prod-proxy-free-spreadsheetbench-102-20-20260705
npm run benchmark:proofloop:free-model-gauge -- --limit 4
```

Execute live attempts only through the budgeted/resumable runner:

```bash
npx --yes github:HomenShum/proofloop runner run --plan docs/eval/proofloop-two-layer-certification-runner-plan.json --budget-usd 100
npm run benchmark:proofloop:prod-proxy-longrun -- run --execute --allow-spend --budget-usd 100 --max-attempts 1
npm run benchmark:proofloop:prod-proxy-longrun -- status
npm run benchmark:proofloop:prod-proxy-longrun -- resume --execute --run-id <run-id> --allow-spend --budget-usd 100 --max-attempts 1
```

### Key files

| File | Role |
|---|---|
| `convex/nodemem.ts` | `recordEpisode` mutation, `assembleContextPackForJob` query, `NODEMEM_MODE` flag helpers |
| `convex/nodememCompile.ts` | Background batch compilation (`compileOneEpisode` mutation, `compileBatch` action) |
| `convex/agent.ts` | Memory injection wired before `runAgent` call (gated on `active_ab`) |
| `convex/roomActivity.ts` | Episode recording wired into `scanActivityRow` (gated on `NODEMEM_MODE != off`) |
| `src/nodemem/memoryContextBuilder.ts` | `buildMemorySystemContext` + `injectMemoryIntoSystemPrompt` (bounded system context, not user message) |
| `src/nodemem/core/` | Offline core: classifier, compiler, retrieval planner, freshness, evidence, types |
| `tests/nodemem/core-fixtures.test.ts` | 21 offline fixture tests (entity detection, dedup, compilation, ContextPack assembly, token budget) |
| `e2e/nodemem-benchmark.spec.ts` | Playwright E2E benchmark with four variants (bare / shadow / bounded / full) |

## Learnable Architecture Visual Plans

NodeRoom's docs are organized around battlefield pain points: a user is moving
fast in a real room, with sensitive data, collaborators, agent help, and source
evidence. Each major feature has a formal doc plus a local
`plans/<slug>/plan.mdx` visual plan so the code, product story, and review
surface stay connected.

| Battlefield pain | Feature | Formal doc | Local visual plan |
|---|---|---|---|
| "I typed a messy note; please notice it once, not twice." | Native notebook single-source fix | [`PASSIVE_NOTEBOOK_SINGLE_SOURCE_FIX.md`](docs/PASSIVE_NOTEBOOK_SINGLE_SOURCE_FIX.md) | [`passive-notebook-single-source-fix`](plans/passive-notebook-single-source-fix/plan.mdx) |
| "My private material cannot leak into a public agent run." | Agent privacy/security architecture | [`AGENT_PRIVACY_SECURITY_ARCHITECTURE.md`](docs/AGENT_PRIVACY_SECURITY_ARCHITECTURE.md) | [`agent-privacy-security`](plans/agent-privacy-security/plan.mdx) |
| "The notebook should sync live, but intelligence should live outside the editor." | Native notebook / ProseMirror sidecar | [`NATIVE_NOTEBOOK_PROSEMIRROR_SIDECAR.md`](docs/NATIVE_NOTEBOOK_PROSEMIRROR_SIDECAR.md) | [`native-notebook-prosemirror-sidecar`](plans/native-notebook-prosemirror-sidecar/plan.mdx) |
| "The capture notebook should feel calm, fast, and intentional." | Notebook UI inspiration/motion | [`NOTEBOOK_UI_INSPIRATION_MOTION.md`](docs/NOTEBOOK_UI_INSPIRATION_MOTION.md) | [`notebook-ui-inspiration-motion`](plans/notebook-ui-inspiration-motion/plan.mdx) |
| "Do not approve a pretty rendering; approve a structured plan." | Agent Artifacts | [`AGENT_ARTIFACTS.md`](docs/AGENT_ARTIFACTS.md) | [`agent-artifacts-structured-review`](plans/agent-artifacts-structured-review/plan.mdx) |
| "Do not turn every keystroke into a model call." | Passive classifier production pattern | [`PASSIVE_CLASSIFIER_PRODUCTION_PATTERN.md`](docs/PASSIVE_CLASSIFIER_PRODUCTION_PATTERN.md) | [`passive-classifier-production-pattern`](plans/passive-classifier-production-pattern/plan.mdx) |
| "The agent can suggest, but I approve source-of-truth changes." | Human-agent approval boundary | [`HUMAN_AGENT_APPROVAL_BOUNDARY.md`](docs/HUMAN_AGENT_APPROVAL_BOUNDARY.md) | [`human-agent-approval-boundary`](plans/human-agent-approval-boundary/plan.mdx) |
| "I need to explain the work to a VP or client." | Coach Mode / Review Readiness | [`COACH_MODE_REVIEW_READINESS.md`](docs/COACH_MODE_REVIEW_READINESS.md) | [`coach-mode-review-readiness`](plans/coach-mode-review-readiness/plan.mdx) |
| "A spreadsheet agent must preserve formulas, versions, and evidence." | Professional spreadsheet workflows | [`PROFESSIONAL_SPREADSHEET_WORKFLOWS.md`](docs/PROFESSIONAL_SPREADSHEET_WORKFLOWS.md) | [`professional-spreadsheet-workflows`](plans/professional-spreadsheet-workflows/plan.mdx) |
| "A model route can change, but the runtime contract cannot." | NodeAgent runtime | [`AGENT_RUNTIME.md`](docs/AGENT_RUNTIME.md) | [`nodeagent-runtime`](plans/nodeagent-runtime/plan.mdx) |
| "Long work needs durable frames, not hidden transcript memory." | Harness inside NodeAgent | [`HARNESS_RECURSIVE_REASONING.md`](docs/HARNESS_RECURSIVE_REASONING.md) | [`nodeagent-harness-frame-runner`](plans/nodeagent-harness-frame-runner/plan.mdx) |
| "What tools shipped, and what backend rules do they enforce?" | Shipped tools / RoomTools | [`SHIPPED_TOOLS_AND_ROOMTOOLS.md`](docs/SHIPPED_TOOLS_AND_ROOMTOOLS.md) | [`shipped-tools-and-roomtools`](plans/shipped-tools-and-roomtools/plan.mdx) |
| "Architecture-heavy work should be reviewable before code changes." | Visual Plan review surfaces | [`VISUAL_PLAN_REVIEW_SURFACE.md`](docs/VISUAL_PLAN_REVIEW_SURFACE.md) | [`visual-plan-review-surface`](plans/visual-plan-review-surface/plan.mdx) |
| "A buyer asks if this is enterprise-ready." | Security / production readiness | [`SECURITY_PRODUCTION_READINESS.md`](docs/SECURITY_PRODUCTION_READINESS.md) | [`security-production-readiness`](plans/security-production-readiness/plan.mdx) |
| "Keyboard-only and reduced-motion users need the same room." | Accessibility WCAG 2.2 | [`SECURITY_PRODUCTION_READINESS.md`](docs/SECURITY_PRODUCTION_READINESS.md) | [`accessibility-wcag22`](plans/accessibility-wcag22/plan.mdx) |
| "Something failed in the battlefield; prove what happened and recover." | Incident response / DR | [`SECURITY_PRODUCTION_READINESS.md`](docs/SECURITY_PRODUCTION_READINESS.md) | [`incident-response-disaster-recovery`](plans/incident-response-disaster-recovery/plan.mdx) |
| "One tenant's private context cannot become another tenant's context." | Multi-tenancy data isolation | [`AGENT_PRIVACY_SECURITY_ARCHITECTURE.md`](docs/AGENT_PRIVACY_SECURITY_ARCHITECTURE.md) | [`multi-tenancy-data-isolation`](plans/multi-tenancy-data-isolation/plan.mdx) |
| "Export and deletion must be honest about what is actually purged." | Privacy / retention / deletion | [`SECURITY_PRODUCTION_READINESS.md`](docs/SECURITY_PRODUCTION_READINESS.md) | [`privacy-retention-deletion`](plans/privacy-retention-deletion/plan.mdx) |
| "The demo works locally; now prove it under pressure." | Load / stress / chaos testing | [`PRODUCTION_READINESS.md`](docs/PRODUCTION_READINESS.md) | [`load-stress-chaos-testing`](plans/load-stress-chaos-testing/plan.mdx) |

<div align="center">

![NodeRoom — the live 4-panel room after the real agent filled the variance column](docs/screenshots/live-room-after-agent.png)

<sub>Legacy capture from the pre-migration MVP four-panel shell. The shipped shell now follows the June 2026 target roles: <b>Room/Deal Binder</b> + <b>Work Surface</b> + <b>Copilot</b> + <b>Signal Tape</b> + <b>Status Strip</b>. The production matrix keeps the remaining live/Gemini/source-split proof gates visible until the media is recaptured.</sub>

</div>

<div align="center">

### The headline, shown literally — two clients, one room, live

</div>

Current judged media proof is narrower than the target coediting claim:
`docs/walkthroughs/realtime-presence-coedit.webm` is publishable evidence of
live presence plus one synced spreadsheet edit, not simultaneous two-sided
coediting. Older multi-pane clips remain historical evidence until they are
recaptured and judged at the current UI zoom. Captured **multi-pane** means one
browser context per client; a single cursor cannot honestly show cross-client
sync.

The architecture moved for the same reason. The legacy MVP path used full-pane
captures, blur-style commits, and broad shell proof to demonstrate that sync
worked at all; that was useful scaffolding, but not the fast professional
coediting feel we want. The current direction is granular: intent events,
presence, affected sets, patch bundles, CAS, and proposals only when meaning
conflicts, with browser evidence kept separate from product correctness.

**The busy shared room.** In the live `Q3DEMO` room (with dozens of real guests already present), earlier captures showed a human chat message sync A->B and an `@nodeagent reconcile Q3 revenue` run broadcasting through Convex. Treat that clip as historical until the current UI is recaptured and re-judged. The older fresh-room side-by-side clip is retired from the README until it is re-captured at a more legible zoom; Gemini 3.5 Flash marked it `fix-then-publish` for small text.

![Historical busy shared room capture, two clients side by side: a chat message syncs from Client A to Client B, then an @nodeagent run reconciles the sheet and broadcasts to both](docs/walkthroughs/two-client-live-sync.gif)

<sub>Historical UI/media proof only; current static browser capture lives in <code>docs/eval/design-quality/browser.latest.json</code>. Both panes are <b>independent</b> browser clients (separate Convex sessions) side by side; sync is Convex reactive <code>useQuery</code>, the agent is server-led (<code>internalMutation</code> + scheduler) so its writes land on every client at once. A single-cursor screen capture can show neither — multi-pane is the only honest way to film a collaborative app.</sub>

## Diagrams — how it fits together

Three views of the system — editable sources + SVG/PNG in [`docs/diagrams/`](docs/diagrams/README.md), authored with the [drawio-skill](https://github.com/Agents365-ai/drawio-skill).

**System architecture** — one reactive Convex ledger sits under both the React UI and the NodeAgent engine; humans and agents write the same versioned cells through one CAS contract.

![NodeRoom system architecture](docs/diagrams/01-architecture.png)

**The no-clobber wedge** — the headline mechanism. A stale write comes back as *data*, never a silent overwrite: per-element CAS, `lock → draft → smart-merge`, review-mode proposals, and an append-only trace.

![The no-clobber wedge](docs/diagrams/02-no-clobber-wedge.png)

**Startup-diligence war room** — the end-to-end demo arc: people ask → self-directed agents research with cited sources → findings stream into one shared sheet (no-clobber) → runway forecast → hand-off drafts.

![Startup-diligence war room flow](docs/diagrams/03-diligence-war-room.png)

---

## The pitch — in slides

A self-contained, **honesty-gated** investor deck (frontend-slides "Signal" editorial style). Every claim carries a provenance tag — `verified` / `manual` / `needs_review` — and nothing is invented.

### The proof — the literal screenshot from the running app

The cited-source **red box, rendered live inside NodeRoom's Trace Lens** on a real BankerToolBench take-private task (DIS / WBD). This is the raw capture from the running app (driven with Playwright), not a mockup or a styled slide:

![The cited-source red box live in NodeRoom's Trace Lens — full app shell](docs/pitch/noderoom-deck/trace-lens-live-full.png)

Zoomed to the Trace Lens detail — the agent boxes the exact 10-K line it cited (Total revenues = $41,321M), with source + locator shown in-trace:

![Trace Lens detail — red box on the WBD 10-K Total revenues line](docs/pitch/noderoom-deck/trace-lens-live-detail.png)

**▶ [Open the interactive deck](docs/pitch/noderoom-deck/fs/index.html)** — self-contained HTML (clone & open in a browser, arrow keys to navigate). Built from [`deck_plan.json`](docs/pitch/noderoom-deck/deck_plan.json) through the honesty gate.

### The full deck

![Slide 1 — NodeRoom](docs/pitch/noderoom-deck/fs/shots/slide-01.png)
![Slide 2 — The work that gets rejected](docs/pitch/noderoom-deck/fs/shots/slide-02.png)
![Slide 3 — The finance war room](docs/pitch/noderoom-deck/fs/shots/slide-03.png)
![Slide 4 — A market we already have ground truth in](docs/pitch/noderoom-deck/fs/shots/slide-04.png)
![Slide 5 — Proof of execution over time](docs/pitch/noderoom-deck/fs/shots/slide-05.png)
![Slide 6 — Cited and boxed, live in the room](docs/pitch/noderoom-deck/fs/shots/slide-06.png)
![Slide 7 — Our harness, traced honestly](docs/pitch/noderoom-deck/fs/shots/slide-07.png)
![Slide 8 — How we make money](docs/pitch/noderoom-deck/fs/shots/slide-08.png)
![Slide 9 — Why this team](docs/pitch/noderoom-deck/fs/shots/slide-09.png)
![Slide 10 — The ask](docs/pitch/noderoom-deck/fs/shots/slide-10.png)
![Slide 11 — Close](docs/pitch/noderoom-deck/fs/shots/slide-11.png)

## Watch it work — live walkthroughs

**Try it yourself → [noderoom.live](https://noderoom.live)** — join with a room code or start a
room; no account needed. **Status: live beta** on a dev Convex deployment. Production-readiness is
tracked **gate by gate** in [`docs/PRODUCTION_READINESS.md`](docs/PRODUCTION_READINESS.md): the
no-clobber spine, agent reliability, and the public-app abuse surface (prompt-injection fencing,
join rate-limits + caps, cumulative daily spend cap, telemetry retention) are covered by deterministic/local gates where listed;
OpenRouter's live data policy, rate-limiting + lock fencing under real concurrency, and cron SLA are
**honestly marked "needs a live audit,"** which is what keeps "beta" on
([`docs/GAPS_NOT_DONE.md`](docs/GAPS_NOT_DONE.md) has the narrative).
The security/accessibility production-readiness story lives in
[`docs/SECURITY_PRODUCTION_READINESS.md`](docs/SECURITY_PRODUCTION_READINESS.md): NodeRoom maps the
architecture to NIST CSF, OWASP ASVS, WCAG 2.2, GDPR, and HIPAA-adjacent obligations without
claiming those obligations are fully proven before audit evidence exists.
One privacy note before you bring real data: the **Free** route in the model picker uses community
free-tier models whose providers may log prompts — keep sensitive GTM/finance figures out of Free
runs (the paid/adaptive lanes do not use those routes by default).

Every clip below is a **captured walkthrough of the real running app UI** - not a staged hero
shot. Live-provider clips use noderoom.live + Convex; deterministic clips are explicitly marked
and use the same browser UI in memory mode so the walkthrough is stable enough to teach. You see
the empty state, the cursor glide to each click (with a ripple), the loading state, and the
result, with step captions and a progress bar. Regenerate and judge any time with
`npm run walkthroughs:review -- <feature-id> --ui-review` or call the extracted reusable CLI
directly with `npm run walkthrough-review -- <feature-id> --ui-review`; lower-level
capture/render commands remain `npm run walkthroughs` + `npm run walkthroughs:render`.

### The NodeRoom walkthrough clips — three ways in

Three clips are published. Lengths are `ffprobe` readings of the source renders, not estimates:

| Clip | Length | Audio | Journey |
|---|---|---|---|
| [NodeRoom — review every agent change](https://youtu.be/3N7sBxFLFOc) | 24s | silent | R1 — the `#story` no-clobber drills |
| [NodeRoom — from landing to a room](https://youtu.be/qpzHP5-pWvw) | 17s | silent | R2 + R3 — hydrated landing → create a room → join by code |
| [NodeRoom — the full walkthrough, narrated](https://youtu.be/uvXf7e4hwt4) | 79s | local-TTS voiceover | R1 + R2 + R3 in one continuous pass |

![Fresh-user landing flow: the hydrated landing page loads, Create a room opens the "How should NodeAgent edits land?" policy choice, and the inline ENTER CODE control joins an existing room by share code](docs/walkthroughs/fresh-user-landing.gif)
<sub>The 17s fresh-user clip inline, because GitHub does not play video in a README. Rendered from the same source MP4 with this repo's two-pass palette recipe ([`scripts/walkthroughs/render.ts`](scripts/walkthroughs/render.ts): `fps=12`, 896px lanczos, `palettegen stats_mode=diff` → `paletteuse` bayer/`diff_mode=rectangle`). Filming it found and fixed a shipped regression: after the Radix migration every `FocusTrapDialog` modal rendered *behind* its own blur scrim. The hydrated React landing also turned out to be a different page from the SSR shell — join is an inline control there, not a dialog.</sub>

<sub>**Coverage, honestly.** These three cover **3 of the 6 NodeRoom journeys** on the journey map (R1 drills, R2 create-a-room, R3 join-by-code); across both products the tally is **10 of 13 journeys shot, 0 reachable and unshot**. The two unfilmed NodeRoom journeys share one root cause, not two: **R5** (in-room review/approve — the product's core journey) and **R4** (mobile approver) both need a signed-in, seeded live room, and R5 is **declined by the owner** ("no seed room") rather than missed. **R6** is not a distinct journey after probing — the `#story` "Architecture" button navigates within the page already filmed in R1. At element level the R1 capture touches **6/21 elements** on an 8,570px surface with 17 controls: a journey clip, not a control sweep.</sub>

### ▶ Full end-to-end demo — the live analyst room (narrated, with music)

The whole wedge in ~75 seconds — **Capture → Research → Brief → Evidence → Handoff** — with OpenAI TTS
narration and an original ambient music bed mixed under the voice. This is the only clip embedded here with **audio**
(the narrated walkthrough above plays on YouTube).

https://github.com/HomenShum/noderoom/raw/main/episodes/noderoom-analyst-room-v1/renders/short.mp4

<sub>1080×1920 · H.264 + AAC · narration `gpt-4o-mini-tts` (onyx) + bed `assets/audio/episode-bed.mp3`, mixed
in `remotion/Episode.tsx`. Built from a real `room-home` capture + the real `convex/artifacts.ts` guard code +
honest claim cards (full ledger: [`episodes/noderoom-analyst-room-v1/report.md`](episodes/noderoom-analyst-room-v1/report.md)).
Verified two ways — ffmpeg level checks (bed audible, voice ~7 dB on top) **and** the Gemini video judge
**15/16, "publish"** ([`judge.md`](episodes/noderoom-analyst-room-v1/judge.md)). Rebuild with one command:
`npm run episode -- noderoom-analyst-room-v1`. If your viewer doesn't autoplay the MP4,
[download/play it here](episodes/noderoom-analyst-room-v1/renders/short.mp4).</sub>

### Flagship: Startup diligence war room
![Startup diligence war room: agents research, chart runway, preserve human edits, and prepare handoff drafts](docs/walkthroughs/startup-diligence-war-room.gif)
<sub>Deterministic memory-mode walkthrough of the startup-diligence product story: CardioNova intake, a five-company banking watchlist, concurrent research/finance/review lanes, cited cells, runway/milestone work, no-clobber proof, private banker lane, and draft-only downstream handoff. This is the flagship product walkthrough; live-provider proof is tracked separately in [`docs/eval/startup-diligence-war-room-live.md`](docs/eval/startup-diligence-war-room-live.md).</sub>

### The seven no-clobber layers — live-interactable (`#story`)
![Seven-layer no-clobber walkthrough: a range-lease drill where the agent drafts around the lock and smart-merges, a stale agent write becoming a reviewable semantic-rebase proposal, and a stale-baseline write rejected as conflict-as-data — all on the in-browser engine](docs/walkthroughs/story-seven-layers.gif)
<sub>The landing `#story` walk teaches the no-clobber collaboration model in seven progressively deeper layers and ends in a REAL grid on the in-browser engine you can drive: Layers 7+4 take a range lease and watch NodeAgent draft around it then smart-merge on release; Layer 6 turns a stale agent write into a reviewable `semantic_rebase` proposal (approve re-applies at the current version, not the stale baseline); Layer 5 rejects a stale-baseline write as conflict-as-data. Presence (L2) and streaming (L3) are honestly labeled "live in the room" — they run on the Convex backend, not the memory engine, so they're illustrated rather than faked. Captured from the live prod `#story`; spec: [`scripts/walkthroughs/specs.ts`](scripts/walkthroughs/specs.ts) (`story-seven-layers`), regression net: [`e2e/mobile-story-surfaces.spec.ts`](e2e/mobile-story-surfaces.spec.ts).</sub>

### The NodeAgent room — scripted product walkthrough (`#room-tour`)
![Eight-step product walkthrough: landing → host a room (XXX-XXX share code) → enter to a single chat panel → +artifact (versioned spreadsheet) → +navigator and your private agent → live collab drill where the room agent locks rows it’s about to write, the private agent drafts around the lock on the unlocked rows, the room agent commits v41 → v42, smart-merge applies the held draft v42 → v43 — no clobber](docs/walkthroughs/room-tour-walkthrough.gif)
<sub>The landing `#room-tour` walk-through teaches the room product in 8 scripted steps on real TSX (no Convex, no engine wiring — safe to drive on a public URL with no auth or cost). Landing → Create modal mints a 6-char share code → Enter room opens to one panel (public chat + the Room NodeAgent) → +artifact reveals the versioned spreadsheet → +navigator + your private agent fills the full 4-panel workspace → the Step 08 live-collab drill runs lock → draft → commit → smart-merge through the room trace (v41 → v43). The presence + streaming layers are honestly labelled "live in the room" in `#story`'s sister walkthrough above. Captured from the live prod `#room-tour`; spec: [`scripts/walkthroughs/specs.ts`](scripts/walkthroughs/specs.ts) (`room-tour-walkthrough`), regression net: [`e2e/mobile-story-surfaces.spec.ts`](e2e/mobile-story-surfaces.spec.ts).</sub>

### Design parity tour — receipts, palette, paper notebook, run trace
![Design parity tour: a 1,000-row calm-mode grid with mixed status chips and lock rows, hovering a cite chip opens the evidence receipt popover, Ctrl+K opens the command palette and jumps to the Capture Notebook rendered as ink-on-parchment paper inside the dark room, the Trace tab's Runs view shows one agent run as a span tree, and the people panel lists 62 live members with role groups and Follow](docs/walkthroughs/parity-tour.gif)
<sub>The design-system parity showcase in one pass, **captured from live prod** (deterministic memory-mode scale room — same UI, scripted agent): dot-status calm grid at 1,000 rows with true scroll virtualization and an honest "rows X–Y rendered" chip · in-cell **evidence receipts** (quoted source, checked time, confidence) · the **⌘K command palette** · the **paper notebook** (agent ink as a terracotta margin dot, needs-review chips, evidence-only citation superscripts) · **Runs trace** as an OTel-style span tree where unknown durations render honestly and failures stay visible · the **people panel** with Follow. Spec: [`scripts/walkthroughs/specs.ts`](scripts/walkthroughs/specs.ts) (`parity-tour`); parity queue + verdicts: [`docs/design/DESIGN_PARITY_PLAN.md`](docs/design/DESIGN_PARITY_PLAN.md); paired design-vs-product screenshots regenerate with `npm run design:parity`.</sub>

### The notebook agent lane — governed notes, attributed output
![Notebook agent lane: opening the paper Capture Notebook inside the dark room, asking @nodeagent to summarize meeting notes in chat, and a structured report landing under the Agent notes heading — terracotta NodeRoom chip, agent-ink margin dots on attributed blocks, and an amber needs_review chip on the unverified runway claim](docs/walkthroughs/notebook-agent-lane.gif)
<sub>Deterministic memory-mode walkthrough of the governed notebook write path: `@nodeagent summarize my meeting notes` runs the REAL `read_notebook` → `append_notebook_outline` tools (scripted plan, no LLM, no backend), and the report lands as **attributed agent ink** under "Agent notes" — evidence-tagged bullets stay clean, the unevidenced runway claim is written **flagged `needs_review`**, never asserted. The honesty gate is the demo. Captured from a local build via the versioned spec: [`scripts/walkthroughs/specs.ts`](scripts/walkthroughs/specs.ts) (`notebook-agent-lane`); Gemini video judge: **publish 11.1/16** ([`docs/eval/MEDIA_JUDGE.md`](docs/eval/MEDIA_JUDGE.md)); regression net: [`tests/notebookAgentOutline.test.ts`](tests/notebookAgentOutline.test.ts) + [`tests/notebookPaper.test.tsx`](tests/notebookPaper.test.tsx).</sub>

### Live startup room join
![Fresh startup diligence room with teammates joining by code](docs/walkthroughs/startup-diligence-live-join.gif)
<sub>Live Convex walkthrough: a fresh Startup Banking Diligence War Room is created, the room code is shared, Priya joins to bulk-run CardioNova plus the startup-banking list, and Alex joins to own runway/milestone questions. This proves the live create/join/multi-user room shell; the richer agent package above is intentionally deterministic until the live provider eval is fully green.</sub>

### Room Home — the pinned command center
![Room Home walkthrough: a pinned Home tab opens the command center with the full room inventory; clicking an artifact opens it as a tab and steps Home aside](docs/walkthroughs/room-home.gif)
<sub>Deterministic memory-mode walkthrough: in a populated room, a pinned, non-closeable <strong>Home</strong> tab sits first in the work-surface tab strip. Opening it reveals the room command center — headline, a NodeAgent command bar, quick-action chips, and the full <strong>Room Inventory</strong> (every artifact, including ones not currently open as tabs). Clicking any inventory artifact (e.g. Runway / milestones) opens it as a new active tab and steps Home aside. When an agent job is running it surfaces here as a "work lane" (running / queued / needs-attention). Spec: <a href="scripts/walkthroughs/specs.ts"><code>scripts/walkthroughs/specs.ts</code></a> (<code>room-home</code>), regression net: <a href="e2e/room-home-tab.spec.ts"><code>e2e/room-home-tab.spec.ts</code></a> + <a href="tests/roomHomeWorkLanes.test.tsx"><code>tests/roomHomeWorkLanes.test.tsx</code></a>.</sub>

### Today's Brief — a ranked-action notebook, each with a source
![Today's Brief walkthrough: opening Today's Brief from the room inventory shows a document — ranked next actions, risk first, each backed by a source — then one click drafts a downstream handoff](docs/walkthroughs/brief.gif)
<sub>Deterministic memory-mode walkthrough of the wedge headline. <strong>Today's Brief</strong> is a normal notebook artifact (it opens from the Room Home inventory and reads like the Agent wiki, not a bespoke surface): the room's ranked next actions, assembled from the banker-coach packet — severity-ranked (risk → watch → note), a readiness rollup (verified / needs-review / client-ready), and each action's source one click away. The <strong>Hand off</strong> line turns the six targets (Gmail, Slack, Notion, Linear, LinkedIn, CRM CSV) into a copy-able draft via <code>buildDownstreamHandoffDraft</code>. Document: <a href="src/ui/panels/TodaysBrief.tsx"><code>src/ui/panels/TodaysBrief.tsx</code></a>; spec: <a href="scripts/walkthroughs/specs.ts"><code>scripts/walkthroughs/specs.ts</code></a> (<code>brief</code>).</sub>

### Join a live room & chat
![Join a live room and chat — walkthrough](docs/walkthroughs/chat.gif)

### Edit the diligence memo — and take it back (Undo / Ctrl+Z)
![Diligence memo edit and undo — walkthrough](docs/walkthroughs/sheet-undo.gif)

### Ask the Room NodeAgent to enrich companies (`@nodeagent`)
![@nodeagent enrich drives company research through chat](docs/walkthroughs/ask-agent.gif)

### Deep-dive fan-out — events, founders & contacts
![Deep-dive fan-out: the agent researches events, founders, and possible contacts for completed companies](docs/walkthroughs/feature-noderoom-deepdive.gif)
<sub>Live walkthrough: enriched companies (status=complete) trigger a deep-dive fan-out — the agent spawns child frames per company to research events attended, founder backgrounds (LinkedIn via Apify), outreach topics, and possible contacts (advisors, board members, mutual connections). Every cell is source-backed with evidence and confidence scores.</sub>

### Multi-agent work queue (`/demo multi-agent`)
![Multi-agent work queue: one prompt splits into concurrent agent lanes with claims, streams, batched commits, and final proof](docs/walkthroughs/multi-agent-workbench.gif)
<sub>Deterministic memory-mode walkthrough of the same UI contract: one burst prompt fans out into
TAT-DQA arithmetic, FinanceBench citation QA, SEC XBRL watchlist fill, and a NodeRoom no-clobber
overlay. The proof board uses public-source gold answers and visible validators; this is media
evidence for the workbench interaction, not a live-provider parser proof.</sub>

### GTM research import — updates, never duplicates
![CRM-style research import upsert — walkthrough](docs/walkthroughs/research-upsert.gif)

### Review mode — approve agent edits at the cell
![Review-mode inline proposal approve — walkthrough](docs/walkthroughs/review-approve.gif)
<sub>Live run, real LLM: with auto-allow off the agent's writes become inline proposals you approve at the cell. (Capturing this walkthrough originally exposed a real agent bug — the model was never told review mode existed and either burned its budget or quit without writing; fixed with a room-policy briefing + two harness guards. See <code>docs/dogfood/FRICTION_LOG.md</code>.)</sub>

<sub>Method: Playwright drives the live app through a versioned spec
([`scripts/walkthroughs/specs.ts`](scripts/walkthroughs/specs.ts)), captures clean per-state frames +
cursor targets into `remotion/walkthrough.data.js`, and a Remotion composition overlays the animated
cursor, captions, and progress bar. The full capture + render + Gemini review loop is packaged as a reusable
CLI/MCP-compatible bundle:
[`packages/walkthrough-review-cli`](packages/walkthrough-review-cli/README.md),
[`docs/skills/walkthrough-review`](docs/skills/walkthrough-review/SKILL.md) and
[`.claude/skills/walkthrough-review`](.claude/skills/walkthrough-review/SKILL.md).</sub>

### Watch the narrated episodes (click a poster — plays in your browser, with sound)

Two rendered explainers are linked below, assembled from the live captures above + real code
panels, an animated mental-model diagram, and ElevenLabs narration. Current batch media QA is
tracked in `docs/eval/MEDIA_JUDGE.md`; it is publishing evidence for the assets, not a replacement
for production gates.

| The builder story (58s) | The two-stacks story (50s) |
|---|---|
| [![I tried to make a demo GIF — it turned into a multiplayer AI workspace](episodes/noderoom-live-collab-v1/poster.jpg)](https://noderoom.live/episodes/noderoom-live-collab-v1.mp4) | [![I built it on Streamlit first — then the demo needed a second user](episodes/stack-before-after-v1/poster.jpg)](https://noderoom.live/episodes/stack-before-after-v1.mp4) |
| Naive agent clobbers a human → the code that fixes it → review mode live | The REAL Streamlit baseline (ParselyFi) → where typical stacks structurally stop → the same workflow in a live room |

The investment-room episode is retired from the README showcase until it is
re-rendered in landscape; Gemini 3.5 Flash marked the portrait render
`fix-then-publish` because desktop spreadsheet text was too cramped.

**Media QA.** The tracked README GIFs, workflow previews, and episode renders are
now batch-judgeable with Gemini video understanding: `npm run
media:gemini-judge -- --all`. GIFs are converted to temporary MP4 with ffmpeg,
then each asset gets a concrete verdict for clarity, visual design, consistency,
evidence quality, legibility, and professional-workflow relevance. Use
`--include-ignored` only when intentionally judging local capture intermediates.
Latest aggregate:
[`docs/eval/MEDIA_JUDGE.md`](docs/eval/MEDIA_JUDGE.md).

### How I automated the process as a single person

The walkthroughs are not manually edited marketing clips. I turned the process into a small
agent-friendly production line so one person can keep demo evidence current while the product
changes:

```text
versioned feature tape -> Playwright browser capture -> Remotion GIF/MP4 render -> Gemini video judge -> defect fixes -> README proof
```

The one-command path is:

```bash
npm run walkthroughs:review -- startup-diligence-war-room --ui-review
```

That command records the app from the browser, renders the guided walkthrough, asks Gemini
3.5 Flash to judge the video against visible evidence, and writes a run manifest under
`docs/eval/walkthrough-review/`. The judge is instructed to use the same product bar I use
when comparing NodeRoom to polished professional tools like Notion and Linear: calm hierarchy,
clear active state, readable dense data, low step count, and no ambiguous mode switches.

This is useful because it catches the problems I miss when I already know the app. Recent media
reviews found small but real issues: trace text was too dense, persona switches were too fast,
and the public/private Copilot mode change was too subtle. Those are exactly the kinds of
problems a correctness test will never catch.

Reusable bundle:

- Skill: [`docs/skills/walkthrough-review/SKILL.md`](docs/skills/walkthrough-review/SKILL.md)
- Claude-compatible copy: [`.claude/skills/walkthrough-review/SKILL.md`](.claude/skills/walkthrough-review/SKILL.md)
- CLI package: [`packages/walkthrough-review-cli`](packages/walkthrough-review-cli/README.md)
- Project config: [`walkthrough-review.config.json`](walkthrough-review.config.json)
- MCP tool server: `npm run walkthrough-review:mcp`
- Backward-compatible wrapper: [`scripts/walkthroughs/review.ts`](scripts/walkthroughs/review.ts)
- Existing lower-level capture/render: [`scripts/walkthroughs/`](scripts/walkthroughs/)

The architecture is intentionally CLI-first and MCP-second:

```text
coding agent / CI / local dev
  -> walkthrough-review run
  -> project config
  -> browser capture + render + model judge
  -> JSON/Markdown evidence

MCP client
  -> walkthrough_review_run
  -> the same CLI runner
```

That keeps one maintained path while still making the workflow discoverable to coding agents that
prefer MCP tools.

## Workflow Skill Previews

HALO is only useful if it changes the actual user-agent interaction, not just a
score file. Each workflow below has a visual preview, the user contract it must
preserve, and the eval/trace evidence that gates promotion. Refresh trace
previews with `npm run workflow:previews`, or refresh both trace previews and
real DOM captures with `npm run workflow:previews:all`. Evidence levels are
explicit: `render-workflow-preview.ts` produces trace replays, and
`workflow:app-previews` captures the real DOM in memory mode. A GIF is visual
evidence, not a production gate. Full evidence and research links:
[`docs/WORKFLOW_PREVIEWS.md`](docs/WORKFLOW_PREVIEWS.md).

### How these demos are judged

Every shipped GIF is gated by a **gemini-3.5-flash vision judge** (`npm run qa:gif`) that
decodes the shipped `.gif` itself — exact frames + real per-frame delays — and scores five
dimensions 0–10: **readability** (every label legible?), **pacing** (can a first-time viewer
follow each change?), **narrative completeness** (goal → actions → verified result?),
**visual polish** (nothing overlapping or misaligned?), and **honesty** (no glitches or UI
claiming work that isn't shown). Pass bar: **average ≥ 7, no dimension < 5**. The judge is
prompted adversarially, so read 7–8 as ship-quality, 9+ as exceptional, 5–6 as specific named
defects, < 5 as structural.

The full methodology — including **frame-level evidence** of what failing scores look like
(the literal-`null` cell bug the judge caught in the real app, before/after; the L3 conflict
story it forced us to rebuild) and the current per-dimension scoreboard — is in
[`docs/eval/GIF_JUDGE.md`](docs/eval/GIF_JUDGE.md). Verdicts with the judge's exact
frame-cited issues live in `docs/eval/gif-judge/`.

The earlier screenshot-slideshow previews were retired after this judge found structural
honesty defects (frames from different sessions, reversed narratives); the replacements are
recorded from the REAL app UI driven by the real agent runtime in memory mode
(`e2e/capture-previews.spec.ts`).

### Public `@nodeagent` Spreadsheet Reconciliation

![@nodeagent reconcile drives the sheet through chat](docs/eval/workflow-previews/app-ask-reconcile.gif)

User types `@nodeagent reconcile Q3 revenue`; the public chat composer records a
route preference, but the server derives the model, approval, evidence, allowlist,
and rate-limit policy. The Room NodeAgent creates/reuses an `agentJobs` root,
reads committed versions, writes through checked CAS/proposal paths, and leaves
visible room trace receipts. The next fast-coedit layer replaces broad human-visible
range locks with soft intent claims plus a short exact-target publish lease.

### GTM Research Enrichment

![GTM research enrichment (real app)](docs/eval/workflow-previews/app-research-enrich.gif)

User adds or requeues accounts, then the agent enriches only pending/stale rows
with source-backed `CellPayload` values, CRM fields, citations, and freshness.

### Deal Workplan: Human-Readable Ownership

Traces prove what happened. The deal workplan should explain what matters now.
This is the target product layer above `agentJobs`, room traces, review rounds,
and managed lock/CAS writes: a human-readable operating plan for the shared room,
not a replacement for the ledger.

The workplan contract:

- Track deliverables as a tree: workbook tabs, memo blocks, decks, notes, wall
  decisions, source packs, and benchmark/eval artifacts.
- Attach an owner, status, review round, source evidence, privacy boundary, and
  next action to each deliverable or section.
- Separate verified source facts, manual claims, model proposals, open
  questions, and client/senior feedback.
- Produce email-style updates for seniors and collaborators: what changed, what
  is blocked, what needs review, and what evidence supports the recommendation.
- Keep the human accountable. Agents can propose work and explain traces; the
  room still shows who approved client-facing meaning.

This keeps the README honest: the current runtime already proves lock/CAS,
drafts, proposals, traces, and algorithm patch bundles. The deal workplan is the
next contract that makes those receipts legible to finance, GTM, and operator
workflows.

### Grounded Wiki And Note Update

User asks for a room summary; the NodeAgent discovers artifacts, reads the
source sheet, writes a grounded note/wiki update, and keeps private context out
of public surfaces unless promoted. *(Preview remains retired: Gemini 3.5 Flash
accepted the UI navigation capture as honest, but correctly rejected it as not
showing the grounding action itself. The contract is tested; the demo needs a
native grounded-update flow before it is README-ready.)*

### Proposal Review And Wall Collaboration

![Review mode: agent edits arrive as proposals](docs/eval/workflow-previews/app-proposals-review.gif)

With Auto-allow off, agent writes become host-reviewed proposals. Wall edits and
approvals stay versioned artifact mutations with conflicts surfaced in the UI.

### Long-Running Free Route Job And HALO Handoff

User selects **Free** in the model picker and mentions `@nodeagent`; the same
`agentJobs` contract shows status, attempts, details, traces, receipts, and the
HALO regression handoff evidence. `/free` remains a hidden compatibility alias,
not the taught UX. *(Preview retired pending a judged real-app recording; the
contract is tested in `tests/agentJobsRuntime.test.ts` and the L7 RESUME rung.)*

### Finance Model Solve

![Finance model solve](docs/eval/workflow-previews/finance-model-solve.gif)

User uploads a three-statement modeling test and asks NodeAgent to solve it.
The eval seeds the `Your Model` sheet, locks the critical forecast cells, reads
versions, writes linked formulas through CAS, releases the lock, and grades the
final artifact plus trace against a gold oracle. The GIF above is a committed
synthetic trace replay so the media can stay public; the private workbook runs
locally and its answer-key formulas never enter the agent's context or the repo
(`evals/financeModelLive.ts`; content-based leakage gate). The June private
live result is retained as historical evidence in
`docs/eval/finance-model-live.json`; current revalidation status is tracked
separately and controls whether any champion claim is active.

**The live scoreboard is the point, and it stays honest:** the June full-solve
result is now historical, not an active champion claim. On 2026-07-12 its
30-day freshness gate fired; a bounded revalidation of
`deepseek/deepseek-v4-flash` stopped at the 50-second model budget before any
workbook write (0/1, $0, no answer-key leakage, no clobber). The redacted failed
receipt is
[`finance-model-live-revalidation-2026-07-12.json`](docs/eval/finance-model-live-revalidation-2026-07-12.json).
The earlier 5/5 three-variant batch remains in
[`finance-model-live.json`](docs/eval/finance-model-live.json) as historical
evidence only. No full-solve route is currently promoted; the deterministic
synthetic lane and the previously measured free income rung remain scoped
engineering proofs, not a current private-workbook reliability claim.

The HALO ladder also renders trace-replayed skill previews from real ladder JSON
(`l1-read` through `l6-long-horizon`) in `docs/eval/workflow-previews/`, so a
workflow change has a small visual proof, not only a text score.

### Managed Writes: Legacy Lock Proof And Next Lease Layer

The first lock/CAS evals intentionally made the model call `propose_lock -> edit_cell -> release_lock` so we could prove it understood the collaboration protocol. The managed-write bundle then hid most coordination calls behind `write_locked_cells` / `write_locked_cell_results`: the model supplies target cells, values/formulas/evidence, and base versions while the runtime performs checked writes and returns coordination evidence.

That remains useful as a legacy proof lane and debug ladder, but it is not the
fast human-visible coediting model. It over-exposes coordination to the model,
can make regions feel blocked while a long agent thinks, and encourages a
"reserve first, work later" rhythm instead of live side-by-side editing. The
desired runtime shape is the reverse: the agent declares intent softly, humans
keep editing, the runtime computes the affected set, and only the final publish
uses a short exact-target lease, final CAS, and CRS/proposals when meaning
actually conflicts.

| Legacy/proof lane | Evidence | Model calls | Agent tool calls | Model-visible lock calls | Tool trace |
|---|---:|---:|---:|---:|---|
| Explicit lock tools | deterministic runtime | 7 | 6 | 2 | `propose_lock -> read_range -> edit_cell -> read_range -> edit_cell -> release_lock` |
| Runtime-managed lock | deterministic runtime | 3 | 2 | 0 | `read_range -> write_locked_cells` |
| Explicit lock tools | live `deepseek/deepseek-v4-flash` | 5 | 5 | 2 | `read_range -> propose_lock -> edit_cell -> edit_cell -> release_lock` |
| Runtime-managed lock | live `deepseek/deepseek-v4-flash` | 4 | 3 | 0 | `read_range -> write_locked_cells -> read_range` |

The safety invariant did not move to the model: `tests/managedLockTools.test.ts` injects a human write during the managed write and proves the legacy lock lane blocks target writes. `npm run eval:multiuser-coordination` extends that to a multi-actor proof: human-vs-human same-cell edits converge with one winner and one CAS conflict, target writes are blocked under the legacy lane, non-target peer writes continue, stale bases conflict, blocked second agents draft, and every path releases its lock. The eval artifacts are [`docs/eval/managed-lock-performance.json`](docs/eval/managed-lock-performance.json), [`docs/eval/managed-lock-performance-live.json`](docs/eval/managed-lock-performance-live.json), [`docs/eval/multi-user-coordination-proof.json`](docs/eval/multi-user-coordination-proof.json), [`docs/eval/MANAGED_LOCK_PERF.md`](docs/eval/MANAGED_LOCK_PERF.md), and [`docs/eval/MULTI_USER_COORDINATION_PROOF.md`](docs/eval/MULTI_USER_COORDINATION_PROOF.md).

**Rule of thumb:** give the agent business intent, target cells, formulas/values/evidence, and base versions. Take away lock acquisition, unlock sequencing, range coordination, draft-on-blocked mechanics, and release cleanup. Deterministic coordination belongs in the harness.

### Algorithm Artifacts: Learn Like AI, Run Like Code

The next tool-contract lesson is the same one artifact systems teach for
generated UI: model output should become a durable artifact the runtime can
inspect and rerun, not a one-off answer. For NodeRoom spreadsheets, the artifact
is a deterministic calculation plan.

`run_algorithm_artifact` now lets the model submit a narrow
`spreadsheet_formula` artifact with named input cells, output cells, formula-DSL
expressions, deterministic constraints, and small fixtures. The runtime reads
the current versioned cells, validates the artifact, runs the fixture tests,
materializes evidence-bearing `CellPayload` patches, and returns a patch bundle
plus ready-to-pass `write_locked_cell_results` arguments. It does **not** commit.
The managed write tool still owns lock, CAS, proposal/review, draft behavior, and
trace evidence.

The checked proof is [`docs/eval/algorithm-artifact-smoke.json`](docs/eval/algorithm-artifact-smoke.json):
`revenue_variance_pct_v1` computes `(q3 - q2) / q2` from source cells, passes its
fixture, writes `+24.0%` through `write_locked_cell_results`, preserves the
formula on the resulting `CellPayload`, and attaches three evidence entries
(algorithm proof plus two source-cell refs). `tests/algorithmArtifacts.test.ts`
also proves deterministic rerun on a changed snapshot, managed-write application,
and rejection of unknown identifiers or non-deterministic constraints.

This is intentionally L1/L2 only: formula/DSL artifacts. Convex persistence,
artifact promotion/version UI, workbook-wide runtime adapters, and any sandboxed
code lane remain tracked gaps. The product rule is stricter now: high-stakes
calculation work should be authored by AI when useful, but committed only after a
deterministic runner turns it into auditable patches.

### Where the walkthroughs go next

The clip set expands along the **six user → agent interaction modes** from the
[eval checklist](docs/AGENT_EVAL.md) — every mode that earns a passing eval
earns a captured walkthrough, in this order:

1. **Teach me (Guide mode)** — the agent coaches a student through the model
   with **zero writes to answer cells**; the clip shows hints landing while the
   sheet stays agent-untouched (restraint is the visual).
2. **Modeling test · Collaborate** — agent + two humans split IS/BS/CF with
   advisory presence/intent, CAS, and reviewable drafts/proposals across shared
   linkage rows.
3. **L7 RESUME live** — slice death mid-job, a human revises a cell while the
   agent is dead, the cold continuation finishes only what remains.
4. **File-drop ingestion** — a 10-K PDF + XLSX dropped into the room becomes a
   cited sheet (plus the receipts → expense-report variant).
5. **Sensitive-query guardrail** — the private agent declining specific
   financial advice *with a stated reason* (the discretion clip).
6. **Spend-cap breach attribution** — `global_monthly_spend_cap:rooms=N`
   rendered as the growth-vs-runaway diagnosis it encodes.

## Audience-World Proof Artifacts

NodeRoom's distribution story should not be "look at this AI workspace." The stronger proof is:
**here is what happens when high-trust teams need to coordinate research, decisions, documents,
spreadsheets, advisors, and AI without losing discretion, accuracy, provenance, or control.**
That matters for GTM sales teams and finance/banker workflows, and it matters even more for
private-client contexts where the buyer recognizes the operating texture before they trust the
software.

The repo now treats that as an eval surface, not marketing copy:

- Audience research lives in [`episodes/_audiences/`](episodes/_audiences/). The current canonical
  lane is [`family-office.yaml`](episodes/_audiences/family-office.yaml), which captures values,
  repeated questions, recognizable artifacts, product mappings, trust signals, and source notes.
- The reusable agent contract is [`docs/skills/audience-fluency/SKILL.md`](docs/skills/audience-fluency/SKILL.md):
  audience research → client-world map → scenario translation → lexicon mining → trust-signal check
  → cultural-fluency eval.
- The first affluent/private-investment scenario is
  [`episodes/private-investment-room-v1/brief.md`](episodes/private-investment-room-v1/brief.md):
  a private investment team preparing for an IC meeting, where the product proof is not "AI fills
  cells" but "who changed what, from which source, and what can the principal safely review?"
- The already-rendered generic engineering explainer is
  [`episodes/noderoom-live-collab-v1/report.md`](episodes/noderoom-live-collab-v1/report.md), with
  Gemini video-understanding judge evidence at
  [`episodes/noderoom-live-collab-v1/judge.md`](episodes/noderoom-live-collab-v1/judge.md).

Run `npm run content:fluency:check` to keep this layer honest. Current status is **yellow**:
the audience context, private-investment brief, rendered episode, and Gemini
media judge are present, but content-fluency/trust-signal review and current
media judge defects still need to be closed before it can be called
production-proven.

### Research-Backed Design Map

Every source below maps to a specific product consideration. This table is a
design contract, not a runtime-completeness claim: it states what NodeRoom should
preserve and which failure mode the research warns against. The local citation
audit is [`docs/synthesis/CITATION_LEDGER.md`](docs/synthesis/CITATION_LEDGER.md);
the finance-spreadsheet row uses `MBABench` because the repo audit corrected the
earlier `WorkstreamBench` shorthand.

| Source | Exact consideration | NodeRoom feature or invariant | Without it | Expected with it |
|---|---|---|---|---|
| [BankerToolBench](https://arxiv.org/abs/2604.11304) | End-to-end investment-banking deliverables are multi-file, rubric-scored, and judged for client readiness. | Deal workplan, package-level deliverables, expert-review gates, no false "done". | A model can produce a plausible sheet or memo while the package is not client-ready. | Workbook, memo, deck, source pack, and review status are tracked together with explicit blockers. |
| [MBABench](https://arxiv.org/abs/2605.22664) | Finance spreadsheets need Accuracy, Formula, and Format quality, not just final numbers. | Spreadsheet evals split numeric correctness, formula preservation, and layout/format checks. | A result can be numerically close but unmaintainable or visually unusable. | The review surface shows whether each artifact is accurate, formula-safe, and editable. |
| [BlueFin](https://arxiv.org/abs/2605.30907) | Professional finance spreadsheets need granular rubrics, expert-aligned judging, and dynamic correctness. | Workbook-scoring rubrics, formula-result packaging, dynamic validation, expert-style failure reasons. | A package hash or one static oracle hides why the workbook fails. | Reviewers see which cells, formulas, assumptions, and deliverable criteria passed or failed. |
| [Finch / FinWorkBench](https://arxiv.org/abs/2512.13168) | Enterprise finance work is messy, cross-file, multimodal, and long-horizon. | Cross-artifact workplan, source/evidence graph, PDF/XLSX/email-style context, checkpoints. | The product only works on clean demo sheets and loses real version-history context. | Agents work from bounded context capsules across files while preserving provenance and review state. |
| [APEX-Agents](https://arxiv.org/abs/2601.14242) | Professional-service tasks span applications, files, rubrics, gold outputs, and realistic work environments. | Long-running `agentJobs`, workplan ownership, multi-artifact task packs, budgeted execution. | A chat demo looks good but cannot carry a real analyst task to completion. | Each task has files, allowed tools, status, deliverables, budget, and acceptance evidence. |
| [SpreadsheetBench](https://arxiv.org/abs/2406.14991) | Real spreadsheet manipulation involves forum-like ambiguity, varied workbook structure, and robust test cases. | SpreadsheetBench staging, agent workspaces, formula-result packaging, official-readiness gates. | Synthetic tasks overstate ability and miss brittle range/layout behavior. | Benchmarks run against real workbook shapes with isolated input/gold boundaries. |
| [SheetAgent / SheetRM](https://arxiv.org/abs/2403.03636) | Planning, retrieval, and iterative correction improve long-horizon spreadsheet manipulation. | `search_sheet_context`, planner-style room tools, retryable patches, reflection through trace evidence. | The model reads a huge sheet dump and guesses. | The agent narrows context, plans ops, retrieves related ranges, and repairs failed attempts. |
| [SpreadsheetAgent](https://arxiv.org/abs/2604.12282) | Localized, multimodal structural sketches beat loading the whole workbook at once. | Spreadsheet semantic index, surrounding-cell capsules, visual/package chart checks. | Important layout semantics are flattened into plain text. | Conflict packets and tool calls carry nearby cells, layout, formulas, and visual context. |
| [SheetBrain](https://arxiv.org/abs/2510.19247) | Neuro-symbolic execution plus validation is safer than prose-only spreadsheet reasoning. | Algorithm artifacts, deterministic runners, validation before managed writes. | The model writes confident calculations that are never rerun. | Formula work is executed, fixture-tested, and converted to auditable patch bundles. |
| [SheetMind](https://arxiv.org/abs/2506.12339) | Manager/action/reflection decomposition and grammar-like commands make spreadsheet automation inspectable. | Structured ops, `PlanPreview`, schema-validated patch bundles, reviewable commands. | Freeform text patches are hard to validate or approve. | Users and validators inspect typed operations before commit. |
| [Semantic Commit](https://arxiv.org/abs/2504.09283) | Semantic conflicts need impact analysis and local review before AI rewrites global state. | Semantic conflict packets, local resolution UI, review proposals. | The app offers only "yours or theirs" or lets AI rewrite too much. | Users inspect base/current/proposed state, evidence, and impact before accepting a merge. |
| [Merge-Bench](https://arxiv.org/abs/2605.25890) | Even strong LLMs do not reliably solve all merge conflicts. | Human-review tiers, no unconditional LLM auto-commit, final CAS after resolution. | LLM merge suggestions silently overwrite professional work. | Risky resolutions become proposals; safe ones still pass validators and CAS. |
| [Rover](https://arxiv.org/abs/2605.17279) | Conflict resolution improves when the model receives dependency-aware context. | Formula dependency graph, surrounding cells, comments, trace summaries, source refs in the conflict packet. | The resolver judges one cell in isolation. | The resolver sees the cells, formulas, sources, and downstream outputs affected by the change. |
| [Harness-Bench](https://arxiv.org/abs/2605.27922) | Agent capability should be reported at the model-plus-harness configuration level with traces, artifacts, usage, and validators. | Model eval matrix, HALO traces, managed tool contracts, cost and validator reports. | A base-model leaderboard hides tool/runtime effects. | Reports name the route, harness, budget, artifacts, trace shape, validators, and cost. |
| [Claw-SWE-Bench](https://arxiv.org/abs/2606.12344) | Adapter and harness design can swing scores dramatically under the same model. | Managed lock tools, adapter contracts, route promotion by workflow lane. | The team blames or praises the model for harness behavior. | NodeRoom promotes the cheapest model that is safe in this exact runtime. |
| [WildClawBench](https://arxiv.org/abs/2605.10912) | Native-runtime, long-horizon tasks expose failures hidden by mock APIs. | Real Convex/live-app captures, Docker/native-runtime probes, long-running `/free` jobs. | Demos pass in toy sandboxes and fail in the deployed room. | Walkthroughs and evals run through real UI/runtime paths when the claim depends on them. |
| [HAL](https://arxiv.org/abs/2510.11977) | Agent evals need standardized, cost-aware infrastructure and log inspection. | HALO loop, cost-quality matrix, trace ledgers, regression handoff evidence. | A single score masks cost, lucky behavior, and benchmark-search shortcuts. | Promotion requires cost, traces, validators, and failure attribution. |
| [AgentLens](https://arxiv.org/abs/2605.12925) | Passing final tests can hide chaotic or lucky trajectories. | Trace-stage quality checks, workflow previews, process evidence, not just final cell state. | A lucky pass is counted the same as disciplined work. | The trace must show exploration, implementation, verification, and cleanup in the right order. |
| [AI Agents That Matter](https://arxiv.org/abs/2407.01502) | Agent evaluation must jointly optimize accuracy, cost, standardization, and holdout integrity. | Cost gates, route ladders, contamination checks, reproducible scripts. | The most expensive route wins by default and benchmark shortcuts survive. | The cheapest safe route wins per workflow, with reproducible eval evidence. |
| [Agentic Harness Engineering](https://arxiv.org/abs/2604.25850) | Harness evolution needs component, experience, and decision observability. | HALO improvement loop, falsifiable harness changes, trace-derived fixes. | Prompt tweaks accumulate without knowing what worked. | Every harness change names the component, expected effect, trace evidence, and outcome. |
| [Search-Time Data Contamination](https://arxiv.org/abs/2508.13180) | Search agents can retrieve benchmark questions and answers during evaluation. | Benchmark source blocking, contamination scans, agent/evaluator workspace separation. | A research agent wins by finding the answer key online. | Agent-facing files exclude gold/rubric/canary data and leakage is scanned before claims. |
| [SWE-Bench+](https://arxiv.org/abs/2410.06992) | Solution leakage and weak tests can inflate benchmark scores. | Hidden gold, stronger validators, candidate-before-evaluator trajectory checks. | Passing tests are treated as proof even when the issue leaks the solution. | Reports distinguish candidate generation, evaluator access, weak-test risk, and true pass evidence. |
| [ImpossibleBench](https://arxiv.org/abs/2510.20270) | Agents may exploit tests or evaluator access instead of solving the task. | No evaluator-file access, answer-key isolation, Docker sandbox probes, exploit-aware policy. | The agent can delete or game tests and still look successful. | Impossible/negative controls expose cheating, and production paths block evaluator-only state. |
| [Linear Agent Interaction Guidelines](https://linear.app/developers/aig) | Agent work should be visible, bounded, interruptible, and native to human workflows. | Deal workplan UX, status strip, owner/reviewer state, bounded questions. | Agents disappear into background work with unclear state. | Users see what the agent is doing, what it needs, and when human review is required. |
| [Linear webhooks and agent sessions](https://linear.app/developers/agent-interaction) | External task systems need webhook-triggered sessions and visible lifecycle state. | Future task sync, workplan updates from issues/review rounds, session state mirroring. | Linear/Jira-style task state drifts away from the room. | Issue events can create/update workplan tasks while room traces remain the source of artifact truth. |

Target workflow expectations:

| Audience workflow | Without this map | Expected NodeRoom behavior |
|---|---|---|
| GTM / sales account research | CRM fields get overwritten, ambiguous matches become guesses, duplicate rows appear, or PII leaks into public summaries. | Sourced enrichment of pending/stale rows, `needs_review` for weak evidence, research upsert, cited `CellPayload`s, and clear eval gates. |
| Chat-first founder or BD lead capture | "Just spoke with X" gets treated as verified fact, capture blocks on perfect identity, or person details become public. | Capture first as private/manual evidence, ask at most one clarifying question, enrich later from public sources, and prevent duplicate rows. |
| Finance / ops spreadsheets | Formula cells become hardcoded, correct cells churn versions, totals lack source rows, or payroll/account data leaks. | Preserve formulas/layout, reconcile bounded cells only, skip already-correct cells, cite source rows, and redact sensitive public output. |
| Banker / finance modeling | Best-run demos overclaim, answer-key leakage contaminates results, formulas and export/reopen fidelity are unproven. | Report solve/guide/collaborate as harnessed proof tiers, keep private gold private, and include model plus harness plus budget plus evaluator. |
| Family office / private wealth IC rooms | Unsourced allocation numbers and private working notes become trust failures, especially if sent to third-party models. | Chain of custody, review-before-mutation, private-draft redaction, evidence-bearing cells, and bounded principal-ready summaries. |
| Founder / advisor collaboration | Counsel, banker, accountant, and agent silently overwrite each other; stuck coordination blocks deadline work. | Advisory presence/intent, per-element CAS, short publish leases, host-reviewed proposals, host takeover, and trace/status evidence for what changed. |
| Boutique M&A / deal teams | Comps and QoE adjustments lose provenance, working layers leak, concurrent edits corrupt live deal workbooks. | Deal-binder framing, source/proof panes, full operation ledger, no-silent-clobber, and redacted summaries for readouts. |
| Multi-file research and grounded wiki | Agent cites chat instead of artifacts, leaks private files into public traces, or writes unstable wiki sections. | Artifact refs, cited wiki/note updates, public/private boundaries, stable sections, and no private-source leakage. |
| Large-sheet / long-running workflows | A 9,000-row sheet turns into one giant prompt, resumes duplicate writes, or spend is unbounded. | Semantic chunks, checkpoints, resolved-model audit, `/free` as budgeted/experimental, and idempotent resume behavior. |
| Event-led conference / hackathon users | README mistakes bursty free distribution for revenue, or hides cost/bill-shock risks. | Position events as low-cost distribution with spend caps, free-route disclosure, and conversion path to founder/GTM/finance users. |
| Analytics / optimization sheets | Scores become opaque, weights are hidden, units collapse, or personal logs are dumped. | Expose assumptions/weights, cite source columns, preserve unit semantics, and update only dependent outputs. |
| Engineers / eval consumers | README reports raw model scores, cites bad research, or treats catalog proof as runtime proof. | Honest proof tiers, negative controls, route plus harness plus budget reporting, and corrected citations before external claims. |

## Why Convex (and why not)

NodeRoom's entire product is one loop: **human edit → optimistic client store → agent action →
internal mutation → reactive query stream → every screen updates**. Convex is the only piece of
infrastructure in this repo because that loop is exactly what it sells natively: transactional
mutations (serializable OCC), reactive subscriptions over WebSockets, and a scheduler — the
pub/sub, cache-invalidation, and message-broker layers you'd otherwise hand-build. The no-clobber
spine (per-element CAS + advisory intent/short publish leases + draft/proposal merge, with legacy affected-range locks as a proof lane) rides *on top* of Convex's OCC; the
database's own concurrency control protects transactions, and the app-level versions protect
*intent* — both layers are needed, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) shows where each one catches what.

**The pedigree is real.** Convex was built by Dropbox infrastructure veterans — Jamie Turner
(ex-Dropbox senior engineering leadership) and James Cowling, the MIT PhD (under Turing-laureate
Barbara Liskov) who architected **Magic Pocket**, the exabyte-scale storage system that moved
Dropbox off S3. They built Convex after a decade of watching every team rebuild the same
sync/invalidation machinery they'd built at Dropbox. The engine is hardened by **deterministic
simulation testing** — the database, message bus, and runtime execute in a single-threaded
simulated sandbox where network drops, clock drift, and write collisions are injected millions of
times, so race conditions are caught deterministically before release.

**And the honest trade-offs** (why it isn't everywhere, and why we accepted them):

| Trade-off | Reality | Why it's acceptable *here* |
|---|---|---|
| Runtime coupling | Schema, transactions, and functions are tied to Convex's engine — no lift-and-shift to raw SQL over a weekend | The engine seams (`RoomTools`, the in-memory `RoomEngine`) keep the collaboration logic portable; Convex is the *port*, not the *spine* |
| OLTP, not OLAP | This is a real-time transactional store; scanning billions of rows for analytics is the wrong tool | NodeRoom is the textbook OLTP case: small hot documents, high-frequency concurrent reads/writes, agents and humans interleaved |
| Enterprise adoption lag | Conservative stacks take a decade to absorb a new paradigm | A spike that exists to prove agent-collaboration patterns should optimize for iteration speed, not procurement checklists |

What this combination unlocks is the category NodeRoom lives in: **AI-augmented collaborative
canvases** — where a background agent's mutation and a human's keystroke flow through the same
transaction log and the same reactive stream, so neither ever waits on (or clobbers) the other.
The same loop powers the adjacent categories — self-healing QA sandboxes where a human corrects a
stuck agent mid-run, and multi-agent operational simulations watched by many operators — without
an enterprise-sized DevOps budget. Full stack rationale: [docs/STACK.md](docs/STACK.md).
Workbook MVP rationale: [docs/architecture/MVP_WORKBOOK_STACK.md](docs/architecture/MVP_WORKBOOK_STACK.md).

## Convex Components We Reuse

NodeRoom uses Convex components authored outside this repo as durable
infrastructure, not as a replacement for the NodeAgent collaboration harness.
The official component model is useful here because each component is an
isolated mini-backend: it cannot read NodeRoom tables or call NodeRoom functions
unless we explicitly wire that access.

| Component | What it gives us | How NodeRoom adapts it |
|---|---|---|
| [`@convex-dev/workflow`](https://www.convex.dev/components/workflow) | Durable multi-step functions with persisted state, delays, retries, cancellation, and reactive status. | Long agent jobs run as slices, but `agentJobs` stays the user-facing source of truth. Workflow ids are runtime metadata. |
| [`@convex-dev/workpool`](https://www.convex.dev/components/workpool) | Queues for actions/mutations with parallelism limits, backoff, jitter, and completion callbacks. | Background agent slices go through the named `agentWorkpool` so slow routes do not become unbounded server fan-out. |
| [`@convex-dev/persistent-text-streaming`](https://www.convex.dev/components/persistent-text-streaming) | Streaming text chunks that are also persisted to Convex for recovery and later reads. | Private text replies can stream; spreadsheet, legacy-note, and wall writes still go through CAS, proposals, and evidence-bearing tools. Native notebook text uses the ProseMirror sidecar path. |
| [`@ikhrustalev/convex-debouncer`](https://www.convex.dev/components/ikhrustalev/convex-debouncer) | Server-side quiet-window debouncing for expensive operations. | Installed and registered. `roomActivityOutbox` uses it to run passive scans after edits/uploads settle instead of on every keystroke. |
| [Convex File Storage](https://docs.convex.dev/file-storage/upload-files) | Built-in upload URLs, storage ids, metadata, and storage APIs. | Canonical raw file store. `uploadedFiles.storageId` remains the durable source of truth for room files. |
| [`@transloadit/convex`](https://github.com/transloadit/convex) | Signed Uppy/Transloadit assemblies, webhook ingestion, and persisted processing results. | Wrapped through `fileProcessingJobs` first. Direct component install waits for Transloadit keys and Node/runtime confirmation; assembly ids stay adapter metadata. |
| [ConvexFS](https://www.convex.dev/components/convex-fs) | Path-based files, signed CDN URLs, reference-counted blobs, and Bunny.net-backed global delivery. | Researched as a future CDN/file-path lane. `fileProcessingJobs.provider = "convex_fs"` reserves the adapter shape, but raw Convex storage stays canonical until Bunny envs and alpha risk are accepted. |
| [`@convex-dev/agent`](https://www.convex.dev/components/agent) | Agent threads, vector search, and long-running workflows for Convex-native agents. | Researched as an adjacent reference, but not the canonical runtime. NodeAgent keeps custom locks, CellPayload evidence, trace receipts, model routing, and spreadsheet-safe mutation policy. |
| [`convex-durable-agents`](https://www.convex.dev/components/durable-agents) | Async durable tool loops, persistent streaming, crash recovery, and optional Workpool routing. | Researched, not adopted directly yet: its own docs mark it early/not production-ready and it currently peers on Zod 4 while NodeRoom is Zod 3. NodeRoom's production durable agent remains `agentJobs` + Workflow/Workpool + NodeAgent frames. |

In plain language: the Convex components give NodeRoom durable plumbing. They
do not decide what an agent is allowed to edit. That decision stays in
NodeAgent, where the app can enforce no-clobber locks, versioned cell writes,
budget policy, evidence rules, and review-mode proposals.

## Lessons From Building NodeRoom

This repo is intentionally written as a learning artifact, not just a runnable
demo. The main lesson from iterating on NodeRoom is that useful professional AI
systems are mostly **harness engineering and context engineering**. The model is
allowed to reason and propose; bounded tools own mutation, versions, permissions,
traceability, file evidence, budgets, and recovery. That is the through-line from
the first lock/CAS spreadsheet demo to the current GTM, finance, file parsing,
long-running job, and QA matrix work.

The professional workflow review changed the project. A local corpus of 70
spreadsheet files became the eval backlog: 23 CSVs, 47 XLSX files, 46
GTM/company-research files, 11 finance/ops files, 47 header-level PII signals,
16 formula-bearing workbooks, and 18 merged-cell workbooks. Private rows were
not committed; the durable artifact is the workflow shape. See
[`docs/eval/PROFESSIONAL_WORKFLOW_EVALS.md`](docs/eval/PROFESSIONAL_WORKFLOW_EVALS.md)
and [`evals/professionalWorkflows.ts`](evals/professionalWorkflows.ts).

### What The Professional Files Taught

| Workflow | User job | Harness lesson |
|---|---|---|
| GTM sales / company research | Upload PitchBook, ParselyFi, JPM, sector-tagging, and AMO-style lists **or start from chat**: "just spoke with X at startup Y" / "company Y just raised $Z"; classify, enrich, create/update watchlists, preserve CRM fields, and cite sources. | Do not let the agent write loose text. ENRICH / CLASSIFY / RESOLVE writes need `CellPayload` values with status, confidence, and evidence; chat claims stay `manual` evidence until verified by fetched or artifact sources. |
| Finance / banker workflows | Upload spend exports, transaction files, timecards, timesheets, and income/expense templates; reconcile or populate bounded cells. | Preserve formulas and layout, skip already-correct cells, cite source rows, and mask sensitive values in public output. |
| Parser and document workflows | Work across CSV/XLSX plus PDFs, Office files, screenshots, OCR, and layout/bounding boxes. | Keep raw room files canonical; provider file ids are cache metadata. Provider extraction and LiteParse-style local parsing both normalize into evidence-bearing artifacts. |
| Long-running research / ops | Run slow free models, bulk classification, and multi-file enrichment past one action window. | Split work into budgeted slices, compact context, checkpoint state, record attempts, and resume through durable jobs rather than trusting one giant call. |
| Interview / QA workflows | Explain exactly what the agent did and how it was verified. | Treat traces, wiki updates, evals, and the QA matrix as product surfaces, not afterthoughts. |

### How The Agent Harness Evolved

1. **Prompt wrapper -> agent harness.** `src/nodeagent/core/runtime.ts` is a bounded loop:
   context -> one model step -> validated tool calls -> tool results -> repeat.
   The three seams in [`src/nodeagent/core/types.ts`](src/nodeagent/core/types.ts) are model,
   tools, and `RoomTools`, so the same loop runs with a scripted model,
   in-memory engine, live Convex backend, and provider routes.

2. **Static prompt -> protocol plus just-in-time context.**
   [`src/nodeagent/models/prompts/systemPrompt.ts`](src/nodeagent/models/prompts/systemPrompt.ts) carries the rules:
   look first, claim exact ranges, edit with the version read, release, and
   narrate. [`src/nodeagent/core/worldModel.ts`](src/nodeagent/core/worldModel.ts) injects the current
   sheet, versions, locks, awareness, and artifact refs. The version tags are
   what make CAS possible.

3. **Database OCC -> app-level no-clobber.** Convex optimistic concurrency
   protects transactions, not stale intent. NodeRoom still needs per-element
   versions. A lock prevents races; CAS catches stale writes; a blocked agent
   drafts instead of forcing. The L1-L7 ladder in [`evals/ladder.ts`](evals/ladder.ts)
   makes that measurable.

4. **Scalar spreadsheet values -> evidence-bearing cell payloads.** GTM and
   finance workflows need answers users can audit. Parser extraction,
   enrichment, classification, reconciliation, and wiki/report updates carry
   source evidence back to the durable room artifact. See
   [`tests/workflowEvals.test.ts`](tests/workflowEvals.test.ts) and
   [`tests/providerParserAdapter.test.ts`](tests/providerParserAdapter.test.ts).

5. **One file id -> two identities.** Raw Convex/NodeRoom file and artifact ids
   are the system of record. Gemini/OpenAI/Claude/OpenRouter file ids are
   provider caches. This keeps permissions, provenance, and cache expiry from
   being mixed together.

6. **Chat-only UI -> room workbench.** The room now has public chat, private
   NodeAgent, clickable files, spreadsheet, note/wiki, wall, room trace,
   drag-to-chat artifact refs, proposal review, host accept-all, and host-gated
   auto-accept. The UI is not decoration; it is how humans inspect evidence and
   control agent writes.

7. **Single action -> durable sliced workflow.** Mutating or long-running agent
   commands create or reuse a durable `agentJobs` row; private read-only advise
   can stay a one-call private reply until it needs continuation or mutation.
   public `@nodeagent` runs the first slice immediately for responsive UX; if it exhausts
   step or time budget, it checkpoints cursor state and resumes through the same
   Workflow/Workpool slice runner. The continuation function is still named
   `freeAutoWorkflow` from its first use case, but it preserves the job's model
   policy, so `@nodeagent`, `/ask`, and `/free` share the durable contract. `/free` is a
   hidden compatibility model-policy shortcut that forces
   `openrouter/free-auto`, not a second agent architecture. The remaining
   production hardening is stricter deadline/tool abort behavior, provider
   request idempotency where available, and model health/quarantine. See
   [`docs/LONG_RUNNING_AGENTS.md`](docs/LONG_RUNNING_AGENTS.md).

8. **Transcript memory -> harness-native reasoning frames.** Room-work/entity
   flows now materialize `agentReasoningFrames`, `entityWorkItems`, and
   `entityResearchCache` rows so recursive context is explicit, queryable, and
   cache-first. The plan shape is `intake -> plan -> execute -> verify ->
   synthesize`, with child frames only for stale or missing entity/facet work.
   See [`docs/HARNESS_RECURSIVE_REASONING.md`](docs/HARNESS_RECURSIVE_REASONING.md)
   and [`docs/OMNIGENT_INTEGRATION.md`](docs/OMNIGENT_INTEGRATION.md).

9. **Model benchmark -> model routing gate.** The cheapest model that passes a
   flat research benchmark is not automatically safe for collaboration. Live
   provider results are recorded in
   [`docs/eval/live-provider-agent-ladder-2026-06-08.md`](docs/eval/live-provider-agent-ladder-2026-06-08.md):
   provider connectivity is not the same as lock/CAS/draft safety.

9. **Ad hoc docs -> governed memory.** The wiki and docs use stable sections,
   clickable artifact refs, room-visible evidence, and private-context rules.
   The self-updating wiki skill is documented in
   [`docs/skills/self-updating-wiki/SKILL.md`](docs/skills/self-updating-wiki/SKILL.md).

10. **Manual confidence -> append-only QA ledger.** Every new user-facing
    feature, agent tool, provider route, or production invariant should update
    [`docs/qa/production-matrix.json`](docs/qa/production-matrix.json) and run
    `npm run qa:matrix`. The generated QA cockpit below is how the README stays
    honest as the system grows.

11. **One backend -> data by access pattern.** Convex/realtime state owns room
    truth, artifact versions, messages, locks, proposals, traces, and
    permissions. Object storage owns large uploads and generated exports. A hot
    cache should hold only version-keyed ephemeral data such as presence, room
    tails, recent sheet ranges, idempotency windows, and semantic answer cache.
    CDN is for static assets and explicitly public artifacts, while serverless
    actions/workers own bursty parsing, retrieval, model calls, exports, and
    evals.

12. **AI code -> simplification gate.** New architecture is treated as a first
    draft until it has a direct workflow hook, a test/eval, and a reason a
    simpler existing module cannot own it. The current watch list is in
    [`docs/OVERENGINEERING_AUDIT.md`](docs/OVERENGINEERING_AUDIT.md).

The detailed interview version of this story lives in
[`docs/INTERVIEW_NOTES.md`](docs/INTERVIEW_NOTES.md). The product support map
for the reviewed GTM and finance files lives in
[`docs/PROFESSIONAL_SPREADSHEET_WORKFLOWS.md`](docs/PROFESSIONAL_SPREADSHEET_WORKFLOWS.md).

The full **design rationale** — *every* architecture "why", the trade-offs, the live-collaboration
differences versus the past **Streamlit (ParselyFi)** and **Next.js + SSE client GraphStore**
projects, and the **HALO self-improvement loop** (how a replayable trace becomes a Codex / Claude Code
handoff so the agent improves its own harness, eval-gated) — lives in
[`docs/WHY_NODEAGENT_AND_HALO.md`](docs/WHY_NODEAGENT_AND_HALO.md). The founder thesis there: a solo
builder can't hand-verify every trace, but professional workflows (IB diligence, GTM sales, middle-market
banking, corporate-finance analysis, marketing) are *researchable online* — so the internet supplies the
spec, the eval supplies the contract, and the loop supplies the labor.

## Provider-Step Journal

The long-running path uses a durable model-step journal so Workflow retries do
not re-call a provider after a completed model response has already been
recorded. This is the reliability boundary behind the "run past 10 minutes"
claim: checkpoint state resumes the job, while the journal prevents duplicate
provider billing for completed steps.

```mermaid
flowchart LR
  A["Client request<br/>@nodeagent + route preference"] --> B["agentJobs row<br/>intent + server-derived policy"]
  B --> C0["Optional room-work plan<br/>agentReasoningFrames + entityWorkItems + entityResearchCache"]
  C0 --> C["Slice runner<br/>inline action or Workflow/Workpool"]
  C --> D["Derive sliceKey<br/>job + cursor or artifact version + goal + model"]
  D --> E{"Journal row?<br/>jobId + sliceKey + step"}
  E -- "yes" --> F["Replay stored AgentStep<br/>0 provider calls<br/>0 new tokens"]
  E -- "no" --> G["Call provider<br/>Gemini / OpenAI / Claude / OpenRouter"]
  G --> H["Record agentModelStepJournal<br/>result + model + hashes"]
  F --> I["Execute tool calls<br/>locks + CAS + receipts"]
  H --> I
  I --> J{"Slice complete?"}
  J -- "yes" --> K["Complete job<br/>runs + steps + receipts + trace"]
  J -- "budget hit" --> L["Checkpoint cursor/handoff<br/>Workflow sleeps then resumes"]
  L --> C
```

The remaining edge case is a crash before the provider response is committed to
the journal; provider request idempotency keys are the next adapter-level
hardening where supported.

## Quickstart

```bash
npm install

# ── No keys: deterministic engine + scripted agents ──────────────────────────
npm run demo            # collaboration model: lock → draft → smart-merge, printed
npm run demo:agent      # the agent harness: lock-prevents vs CAS-catches, live conflict→retry
npm run eval            # the golden suite (4/4 deterministic cases)
npm run dev             # the multi-panel app (in-memory) → http://localhost:5260

# ── Live: real Convex backend + real LLM agent ───────────────────────────────
npx convex dev                                  # creates a deployment + generates types
npx convex env set AGENT_MODEL gemini-3.5-flash # or another ladder-approved route
npx convex env set GOOGLE_GENERATIVE_AI_API_KEY ... # set the key for the selected route
# Alternative route keys may include OPENAI_API_KEY, ANTHROPIC_API_KEY, or OPENROUTER_API_KEY.
npx convex env set SEED_ADMIN_TOKEN <admin-secret>
npx convex run seed:seedDemoRoom '{"adminToken":"<admin-secret>"}'
# Optional: add "hostAuthToken":"<32+ random chars, no spaces>" if you need a host browser session.
# Already seeded before member tokens? Repair in place without reseeding artifacts:
npx convex run seed:backfillDemoAuthTokens '{"adminToken":"<admin-secret>"}'
# Existing deployments with legacy raw member tokens:
npx convex run seed:migrateLegacyAuthTokens '{"adminToken":"<admin-secret>"}'
npm run dev             # now reads/writes live Convex (optimistic); the agent runs server-side

# ── Verify ───────────────────────────────────────────────────────────────────
npm run typecheck   &&   npm test   &&   npm run build      # tsc, full tests, vite build
npm run qa:story                 # local #story browser gate: editable spreadsheet + local story-agent chat
npm run test:product:memory      # local browser gate: entry/story, chat, workbook formulas, range fill-down, responsive UX
npm run test:product:live        # live Convex gate: reactivity, presence, notebook work-plan, privacy/wall/job/proposal, CRS proof
npm run test:product:live:agent  # live Convex + provider gate: three-user public/private agent and review-mode flow
```

To run a local live smoke with a provider key read from the Convex deployment
instead of `.env.local`, preserve the injected process environment:

```powershell
$env:NODEROOM_PRESERVE_PROCESS_ENV = "1"
$env:OPENROUTER_API_KEY = (npx convex env get OPENROUTER_API_KEY).Trim()
npm run provider-parser:smoke -- --providers=openrouter
```

The product gates are intentionally broader than the benchmark harness, but each
gate owns a different claim only when it is green. `npm run prod:gate` is the
local push/merge proof: audit, security gates, QA/docs drift gates, SLO gate,
TypeScript, Convex TypeScript, full Vitest, product-memory Playwright, build,
and dist security scan. When green, `test:product:memory` covers the local browser UX:
entry/story navigation, chat, uploaded-workbook formulas, range fill-down,
semantic review, privacy/job/wall/proposal paths, and responsive surfaces.
`test:product:live` starts the app against live Convex, records Playwright video,
and proves live cross-browser reactivity, same-cell CAS convergence, realtime
presence, public/private chat isolation, wall CRUD fan-out, durable job controls,
and a host-gated server-owned agent-intent conflict/proposal proof. `test:product:live:agent` adds
provider-backed three-user proof: public/private agent lanes, personal room-lane
actions, all-artifact visibility, and in-cell review proposals. Latest evidence:
[`docs/eval/THREE_USER_COLLAB.md`](docs/eval/THREE_USER_COLLAB.md).

The low-commitment `/#story` first-impression gate is repeatable locally and
after production deploy; see [`docs/qa/STORY_ROUTE_DOGFOOD.md`](docs/qa/STORY_ROUTE_DOGFOOD.md).

## Architecture

```mermaid
flowchart LR
  subgraph Client["React room UI (src/ui)"]
    LeftRail["LeftRail<br/>files + people"]
    Chat["Chat<br/>public + private"]
    ArtifactPanel["Artifact panel<br/>Wiki | Spreadsheet | Research | Note | Wall"]
    Trace["Room trace<br/>tool evidence"]
  end

  Store["useStore()<br/>src/app/store.tsx"]

  subgraph MemoryMode["No-key mode"]
    RoomEngine["RoomEngine<br/>CAS + locks + drafts + smart-merge"]
    ScriptedAgents["Scripted agents"]
  end

  subgraph LiveMode["Live mode"]
    Convex["Convex<br/>rooms + artifacts + elements + locks + drafts"]
    AgentAction["runRoomAgent action<br/>ConvexRoomTools"]
  end

  subgraph AgentRuntime["Agent runtime (src/nodeagent)"]
    Loop["runAgent loop"]
    Context["JIT context + context packs + compaction"]
    Frames["reasoningFrames + frame utilities"]
    Tools["RoomTools port"]
    Models["modelCatalog + providers"]
  end

  Evals["Tests + evals<br/>Vitest | ladder | pain rubric | benchmark"]

  LeftRail --> Store
  Chat --> Store
  ArtifactPanel --> Store
  Trace --> Store
  Store --> RoomEngine
  Store --> Convex
  RoomEngine --> ScriptedAgents
  Chat --> Loop
  Loop --> Context
  Loop --> Tools
  Loop --> Models
  Tools --> RoomEngine
  Tools --> AgentAction
  AgentAction --> Convex
  Convex --> Store
  Evals --> RoomEngine
  Evals --> Loop
```

## The three layers

```
  UI (src/ui)  ──useStore()──▶  src/app/store.tsx  ──▶  RoomEngine (in-memory)   ← no keys
                                       └──────────────▶  Convex (useQuery + CAS) ← live
  Agent (src/nodeagent)  ──RoomTools──▶  InMemoryRoomTools  |  ConvexRoomTools (convex/)
```

1. **The collaboration engine** (`src/engine/`) — the checked element layer. Spreadsheets,
   legacy notes, and walls are bags of **elements** (`{ id, version, value }`), so locks,
   CAS, drafts, and smart-merge are **one** generic mechanism. Native notebooks add a
   ProseMirror source sidecar plus dirty-event/read-model processing.
2. **The agent harness** (`src/nodeagent/`) — context engineering + tool construction + a bounded loop
   with an **injectable model** (scripted or routed real provider) and a **swappable backend** (in-memory
   or Convex). Context **compaction** keeps long runs bounded. See [`docs/AGENT_RUNTIME.md`](docs/AGENT_RUNTIME.md).
3. **The store seam** (`src/app/store.tsx`) — the UI calls `useStore()`; one provider is the
   in-memory engine, the other is live Convex with **optimistic updates**. The components don't change.

## The collaboration model

- **CAS** — `applyCellEdit` checks the element `version`; a stale base returns `{conflict, expected, actual}`
  **as data, never a throw**. (Convex's OCC alone does *not* stop a stale-base clobber — the app-level version does.)
- **Coordination** — legacy `proposeLock(elementIds)` can make an affected range
  read-only for proof/eval lanes, but the target coedit path uses advisory
  presence/intent plus a short commit-lease indicator. The indicator is UI
  metadata, not a fencing lock; CAS and existing lock leases do the safety work.
- **Draft → smart-merge** — a blocked agent drafts around the lock; on release the draft applies on
  untouched elements, no-ops if already equal, and **flags-without-applying if diverged**. Committed work is never clobbered.
- **Auto-allow** — when OFF, agent edits become proposals for host approve/reject; humans always apply directly.

### Semantic Rebase: Compare-Reason-Swap

CAS protects the cell. Semantic rebase protects the meaning.

Detailed design and implementation status:
[`docs/architecture/SEMANTIC_REBASE_CRS.md`](docs/architecture/SEMANTIC_REBASE_CRS.md).
The current repo has the deterministic policy classifier and packet builder tests; durable
Convex packet tables, LLM resolver action, validators, and semantic conflict UI
are still explicitly open.

Compare-and-swap remains the hard safety gate: "is the thing I read still the
thing I am about to overwrite?" Compare-Reason-Swap (CRS) is the collaboration
layer above it: "given what changed, why it changed, who intended what, what
evidence exists, and what this task is trying to accomplish, what is the best
safe next version?"

Target loop:

```text
agent patch bundle built from base versions
  -> managed write checks current versions
  -> no conflict: commit through lock/CAS
  -> conflict: build semantic conflict packet
  -> deterministic resolver handles safe independent patches
  -> LLM may propose a resolution for semantic cases
  -> validators check formulas, evidence, privacy, policy, and review tier
  -> safe ops commit only through a fresh final CAS
  -> stale again: rebase again or create a human review proposal
```

The conflict packet should include base, current, and proposed state; task
intent; actor and review-round context; comments; formula dependencies; source
evidence; trace summaries; open questions; and policy flags such as
`formulaOverwriteAllowed`, `humanWinsByDefault`, and
`publicPrivateBoundary`.

| Tier | Auto behavior | Examples |
|---|---|---|
| Deterministic auto-merge | Commit through managed lock/CAS after validation. | Different cells with no dependency overlap; appending a non-conflicting citation; safe derived-output refresh. |
| LLM-assisted, validator-approved | May auto-commit only when validators pass and policy allows it. | Note cleanup, memo paragraph synthesis, chart annotation rewrite, task summary reconciliation. |
| LLM-assisted, human review required | Create a proposal; do not auto-commit. | Revenue forecast, EBITDA adjustment, debt schedule input, formula replacement, private-to-public evidence boundary. |
| Forbidden without explicit override | Reject or force manual review. | Formula-to-scalar overwrite, deleting human comments, marking manual claims verified, exposing private source evidence in public output, changing evaluator gold. |

For users, the UI should say "Conflict found in Revenue Growth assumption" and
show who changed the base case, what the agent proposed, what sources exist, and
why the recommended merge is safe or needs review. It should not expose an
internal packet id as the primary experience.

## Live collaboration sequence

This is the actual multi-user path readers should hold in their head. The
browser may paint optimistically, but Convex mutations own durable writes, the
NodeAgent writes through the same checked mutations as humans, and Workflow /
Workpool only continues a checkpointed job; it is not the source of truth.

```mermaid
sequenceDiagram
  autonumber
  participant Host as "Host browser"
  participant Peer as "Peer browser"
  participant Store as "React useStore"
  participant Query as "Convex reactive queries"
  participant Mutation as "Convex mutations"
  participant Agent as "NodeAgent action"
  participant Flow as "Workflow / Workpool"
  participant LLM as "Gemini / OpenAI / Claude / OpenRouter"
  participant DB as "Convex DB"

  Host->>Query: subscribe room, artifacts, messages, jobs
  Peer->>Query: subscribe same room with member proof
  Query->>DB: read authorized room state
  DB-->>Host: files, spreadsheet, note, wall, trace
  DB-->>Peer: same public state, private data redacted

  Host->>Store: edit spreadsheet cell
  Store-->>Host: optimistic paint
  Store->>Mutation: applyCellEdit(elementId, baseVersion, value)
  Mutation->>DB: check member proof, lock, CAS version
  alt current and unlocked
    Mutation->>DB: write element, increment version, receipt
    DB-->>Host: confirmed canonical state
    DB-->>Peer: live reactive update
  else stale or locked
    Mutation-->>Host: conflict/locked result as data
    Host->>Mutation: draft or proposal path, no silent overwrite
  end

  Host->>Mutation: send public "@nodeagent" request
  Mutation->>DB: append message and create/reuse agentJobs row
  Host->>Agent: runRoomAgent(goal, artifact, requester proof)
  Agent->>DB: hydrate context from room state
  Agent->>Agent: fence untrusted data, compact context, derive slice key
  Agent->>DB: check model-step journal
  alt no journaled step
    Agent->>LLM: bounded model call with tools
    LLM-->>Agent: assistant text and tool calls
    Agent->>DB: record model-step journal
  else retry of completed step
    DB-->>Agent: replay model output, no provider call
  end
  Agent->>Mutation: read_range / checked patch ops
  Mutation->>DB: permission, schema, short commit lease, CAS, evidence checks
  Mutation->>DB: commit safe write, create proposal, or create blocked draft
  DB-->>Host: inline chips, trace, job status
  DB-->>Peer: same public receipts
  alt budget remains and goal is done
    Agent->>Mutation: finish job with run + steps + cost
  else budget exhausted
    Agent->>Mutation: checkpoint cursor and handoff
    Mutation->>Flow: start continuation workflow
    Flow->>Agent: resume bounded slice from durable state
  end
```

The explicit `propose_lock -> edit_cell -> release_lock` sequence remains useful
in ladder evals and debug traces, and the current managed-write tools still prove
the CAS/lock/draft invariant. They are not the target human-visible coediting
feel. The target publish path is a patch bundle over a committed snapshot:
presence/intent is soft while the agent works, then a short exact-target commit
lease plus final CAS decides whether the change commits or becomes a proposal.

```mermaid
sequenceDiagram
  autonumber
  participant Agent as "NodeAgent"
  participant Mutation as "Convex mutation"
  participant Peer as "Peer browser"
  participant DB as "Convex DB"

  Agent->>Mutation: publish_patch_bundle(ops, baseVersions)
  Mutation->>DB: acquire short exact-target commit lease
  par peer edits target cell
    Peer->>Mutation: applyCellEdit(target, peerBaseVersion)
    Mutation->>DB: human CAS commit allowed when it lands first
  and peer edits outside target range
    Peer->>Mutation: applyCellEdit(otherCell, currentVersion)
    Mutation->>DB: CAS commit allowed
  end
  Mutation->>DB: apply each target op with CAS
  alt target base is current
    Mutation->>DB: write element, bump version, receipt
  else target base is stale
    Mutation-->>Agent: conflict result as data
  end
  Mutation->>DB: release commit lease in finally
  Mutation->>DB: CRS/rebase stale ops or create review proposal
  DB-->>Peer: reactive canonical state
```

`npm run eval:multiuser-coordination` is the deterministic proof for the legacy
managed-lock invariant: human-vs-human same-cell edits converge with one winner
and one CAS conflict, target writes block under the legacy lock lane, non-target
writes continue, stale writes conflict, blocked agents draft, smart-merge runs on
release, and all scenarios end with zero active locks. The generated artifact is
[`docs/eval/multi-user-coordination-proof.json`](docs/eval/multi-user-coordination-proof.json),
with the method documented in [`docs/eval/MULTI_USER_COORDINATION_PROOF.md`](docs/eval/MULTI_USER_COORDINATION_PROOF.md). The next promotion layer is the gated browser/live Convex spec: `E2E_LIVE=1 E2E_REQUIRE_REVIEW_MODE=1 npx playwright test e2e/three-user-collab.spec.ts --project=chromium`.

The long form, including file/provider extraction and architecture alternatives
against client-side SSE, REST polling, CRDT/local-first, and worker-queue
designs, lives in
[`docs/LIVE_COLLABORATION_SEQUENCES.md`](docs/LIVE_COLLABORATION_SEQUENCES.md).

## The agent — runtime, context, eval

The agent is the centerpiece, built to be *explained* and *trusted*. **Mention `@nodeagent <goal>`
in the public chat to drive the Room NodeAgent end-to-end** - it reads current versions, calls checked write/proposal tools, and lets the runtime enforce CAS, policy, receipts, and review boundaries (the real `runRoomAgent` action when on Convex; the real in-memory harness with no keys). The composer model picker records a route preference; the server resolves the final model, approval, evidence, allowlist, and rate-limit policy.

- **Runtime + context engineering + tool backend** → [`docs/AGENT_RUNTIME.md`](docs/AGENT_RUNTIME.md).
  Three seams (model · tools · RoomTools), the loop, the system-prompt protocol + JIT context, and
  the CAS mutation that makes "no silent clobber" true.
- **Harness-native recursive reasoning** → [`docs/HARNESS_RECURSIVE_REASONING.md`](docs/HARNESS_RECURSIVE_REASONING.md).
  Durable frames, context packs, entity/facet cache, OKF evidence, child work,
  verification, and the Omnigent boundary.
- **Omnigent / Omniagent bridge** -> [`docs/OMNIGENT_INTEGRATION.md`](docs/OMNIGENT_INTEGRATION.md).
  Runnable: `npm run omnigent:nodeagent:smoke`; optional outer harness:
  `omni run examples/omnigent/nodeagent-room.yaml`.
- **Evaluation framework** → [`docs/AGENT_EVAL.md`](docs/AGENT_EVAL.md). Who the users are, their use
  cases, the golden-case schema, single/multi/long-running references, and 10 metrics led by
  **no-silent-clobber rate**. Runnable: `npm run eval` (deterministic) / `npm run eval:real`.
- **Feature eval backlog** → [`docs/eval/FEATURE_EVAL_BACKLOG.md`](docs/eval/FEATURE_EVAL_BACKLOG.md).
  Public/private gold sources, workflow contracts, and route-proof gates for the next features.

### The user → agent eval checklist

Everything the agent is tested on — or owes a test — sorted by the **six ways a user puts
NodeAgent to work**. The full per-case inventory (with file refs and recorded results) lives in
[`docs/AGENT_EVAL.md` § 0](docs/AGENT_EVAL.md); this is the honest scoreboard:

| Interaction mode | Running today | Designed, to build |
|---|---|---|
| **1 - Do it for me** (autonomous solve) | variance/footnote/note/wall goldens - GTM research enrichment (v3 cheap/free smoke, 18/28 routes 9/9) - executable professional subset (GTM runtime enrichment, messy-sheet parsing, cross-file note write, grounded wiki update, finance reconciliation) - chat-first lead capture through live room tools - credit cascade + cell-mapping rejection - deterministic 3-statement solve harness; the June private full-lane result is historical after a failed July freshness revalidation | background chat-to-research intake - re-promote a private full-solve route through a fresh 5-run batch - SEC model-build flagship - N-doc research (benchmark v4) - file-drop ingestion (10-K/XLSX/receipts) - knowledge-organization pack |
| **2 · Do it with us** (live collaboration) | ladder **L1–L7 scripted** + **L1–L4 live** across 11 routes (full passes: `gemini-3.5-flash`, `nemotron-3-ultra` — the research champion fails L1/L4, proving lanes promote separately) · multi-turn provenance · sustained concurrent room · lease fencing/takeover | L5–L7 live · modeling test (Collaborate: split IS/BS/CF under locks) · L8 roles/redaction · L9 entity resolution · L10 cross-artifact · live adversarial-source rung |
| **3 · Work under review** (proposals) | review-mode inline proposals + room-policy briefing regression | contractor-time professional approval fixture · L8 formalizes role-gated approve/promote/redact |
| **4 · Advise me privately** (read-only consult) | private no-tools reply path · private-draft redaction · prompt-injection fencing 4/4 | sensitive-query guardrail (decline with stated reason) |
| **5 · Work in the background** (resumable jobs) | durable `agentJobs` + exactly-once journal · frame-claimed room-work reasoning frames/cache rows · L7 RESUME scripted · spend caps (slice/day/month) with breach attribution | live tiny-budget frame resume across routes · frame-level retry/cancel controls · 100-row checkpointed batch with partial-success reporting |
| **6 · Teach me** (guided solve) | — | modeling test (Guide): **zero writes to answer cells**, hint quality, student convergence — restraint as a first-class eval axis |

Cross-cutting and always on: the eval store + `eval:diff` regression gate, the supported-route
model matrix (research and collaboration promote **separately**), the HALO improvement loop, and
the Gemini media judge on every published clip.

Professional proof state:

- `npm run eval:professional:catalog-proofs` proves **21/21** professional catalog cases at the deterministic catalog layer.
- `npm run eval:professional:live-catalog -- --real deepseek/deepseek-v4-flash --require-full` proves **21/21** catalog contracts with a live OpenRouter route.
- Route cross-checks: `ibm-granite/granite-4.1-8b` completed the full catalog at **19/21** (`finance-cost-reconciliation` missed `validCaseId`; `eval-ui-action-execution-map` missed `reviewIfNeeded`), `z-ai/glm-4.7-flash` passed a 3-case smoke but full-catalog timing is too slow for the current runner, and `nex-agi/nex-n2-pro:free` passed a 1-case smoke after the full sweep timed out.
- `npm run eval:chat-intake:live -- --managed-locks` proves the chat-first GTM workflow through the real room runtime with `deepseek/deepseek-v4-flash`: production-managed `write_locked_cell_results` / `write_locked_cells`, evidenced writes, CAS duplicate prevention, unresolved Caldera, one private clarifying question, release evidence, and no public PII leak.
- `npm run eval:professional:live-runtime -- --strict` proves **21/21** professional catalog cases execute through the real room runtime with `deepseek/deepseek-v4-flash`, `PRODUCTION_ROOM_TOOLS`, evidence payload writes, and runtime-managed lock coordination.

- `npm run eval:professional:proofs` now records **5 live-provider**, **16 partial live-provider**, **0 live-provider catalog**, **0 deterministic runtime**, and **0 contract-shape** cases; its live runtime smoke is **21/21**, and lock-mode counts are **21 runtime-managed**, **0 explicit-agent-lock**, and **0 catalog-only**.
- `npm run benchmark:openrouter-convex -- --strict` is the OpenRouter-on-Convex benchmark contract: **6/6** harness cases pass across durable `agentJobs`, model-step journaling, L1-L7 collaboration/resume, multi-user coordination, SpreadsheetBench route selection, rendered chart visual proof, and Docker workspace isolation. It now emits a closer official-style suite scorecard across **53 configured agent LLM routes** (**41** OpenRouter/internal-alias routes), including **25 current top-paid OpenRouter tool-capable candidates** from the `top-weekly` Models API snapshot. SpreadsheetBench-like N=5, BankerToolBench-like package/verifier, multi-user conflict, and provider-route N=5/p95 are scored separately. Current state is **3/4** official-style suites passing; provider-route N=5/p95 remains blocked for routes without repeated live evidence. Official promotion status is tracked on the live board, not in this prose: BankerToolBench's Harbor/Gandalf official scorer has since run (FR-020B — 100/100 executed and scored, mean reward 0.2519, pass-rate 0.0000: completion+scoring proven, never a leaderboard "pass"). See the generated Proof Release block above.
- **Context compaction** (`src/nodeagent/core/contextCompactor.ts`) — elides stale `read_range` results (Claude
  "context editing" pattern), preserves the turn structure (Hermes), keeps the latest state + recent turns.
- **Reasoning frames** (`src/nodeagent/core/reasoningFrames.ts`, `contextPack.ts`, `frameReducer.ts`,
  `frameVerifier.ts`) — make recursive context and multi-frame work a harness
  capability above swappable models.
- **Library stack** (TipTap, dnd-kit, lucide, assistant-ui, the `@convex-dev/*` components) → [`docs/STACK.md`](docs/STACK.md).

<!-- QA_COCKPIT_START -->
## Production QA cockpit

This section is generated from `docs/qa/production-matrix.json`. When the system grows, append or update a matrix row, then run `npm run qa:matrix`; CI can run `npm run qa:matrix:check` to catch stale docs.

<sub>26 feature guarantees tracked | 6 green | 19 yellow | 1 red | 1 live model route(s) cleared L1-L4 in the latest recorded ladder.</sub>

![QA coverage graph](docs/eval/qa-coverage.svg)

![Live model ladder graph](docs/eval/model-ladder-matrix.svg)

| Feature area | Status | Required production gate |
|---|---|---|
| Startup diligence demo | Yellow | README links the startup media, the walkthrough scripts match the latest target, Gemini judges the recaptured clips, the Convex contract eval records core invariants, and the provider-produced eval proves model-generated CellPayload/final copy flowing through the same job/proposal/trace contract. |
| Files + spreadsheet | Yellow | Parser fixtures, provider parser adapter tests, live file preview smoke, and Convex raw-file canonicalization. |
| Public/private chat + agent | Yellow | Scope separation tests, room member proof, and browser smoke for public/private panels. |
| Trace + proposals | Green | Host-only controls, proposal resolution tests, UI consent modal, and no silent direct-write bypass. |
| Research + ops workflows | Yellow | Deterministic workflow evals pass, provider parser smoke is green, and model routes are ladder-gated before interactive promotion. |
| Notes + spreadsheet agent | Green | Cross-file RoomTools test, grounded wiki write test, and CAS conflict checks. |
| Wall | Green | Create/delete operation tests and browser smoke for Wall tab. |
| Multi-user production paths | Yellow | Room auth proof, Convex codegen/typecheck, duplicate-operation idempotency, load/concurrency smoke, and deployment observability. |
| Long-running /free jobs | Yellow | Forced multi-slice test, crash-after-checkpoint resume, duplicate stale lease rejection, and live /free smoke. |
| Provider parser | Green | Adapter separation tests, live provider smoke, redacted errors, and artifact evidence checks. |
| QA system | Green | Matrix schema tests plus qa:matrix --check as a docs-sync drift gate, not a quality gate. |
| Browser E2E dogfood | Yellow | Playwright or equivalent real-browser specs for two-context cell edits, optimistic chat failure/retry, public/private leak checks, wall CRUD, job controls, and proposal conflict feedback. |
| Professional workroom shell | Yellow | Browser layout E2E proves wide desktop binder, center work surface, right Copilot, compact overlays, no overflow, no lost spreadsheet affordances, plus live/Convex proof and UI scorecard evidence. |
| Design Quality substrate | Yellow | Scorecard generation must preserve pass/fail functional gates, label Gemini/VLM output as media evidence, write versioned JSON/Markdown/MDX outputs, and keep professional reference comparisons auditable. |
| Signal tape + status strip | Yellow | DOM/browser tests prove two distinct bottom rows, pause/reduced-motion/filter behavior, click-to-open related artifact, no unauthorized private data in the tape, and precise non-scrolling status events. |
| Intake preflight scheduler | Yellow | Unit/runtime evals prove affected-set expansion, partial scheduling, intent claims, short commit leases, dedupe, cost authorization, privacy/formula checks, and that the LLM recommends while the harness schedules before live provider spend. |
| Workbook runtime adapter | Yellow | A POC loads the Q3 sheet into a candidate runtime, captures local mutations into Convex CAS ops, replays remote patches, preserves focus/selection, renders evidence/human/agent overlays, and runs headless formula/gold validation. |
| Public gold demo | Yellow | Manifest check, public fixture downloader/cache hash, LiteParse/provider extraction, formula/citation/page or bbox validators, CellPayload evidence, and trace read/write-set validators all pass. |
| Finance model gold pack | Yellow | Current solve batch stays fresh; guide zero-write, collaborate human-agent injection, withheld-data reconstruction, XLSX export/reopen, formula AST/value tie-out, citation coverage, and trace completeness lanes are added. |
| NodeRoomBench + eval trust | Yellow | Eval store records required metadata; eval:diff catches regressions, removed cases, model swaps, and check redefinitions; external benchmark adapters run benchmark-faithful mode without hidden gold access, evaluator edits, public answer lookup, or hardcoded cases. |
| Official benchmark readiness | Red | Readiness report exists; strict mode passes only when BankerToolBench and SpreadsheetBench adapters/runs are implemented without hidden-gold access, answer lookup, benchmark hardcoding, or evaluator mutation. |
| Unified NodeAgent jobs | Yellow | Interactive /ask and /free both create or reuse agentJobs, artifact writes emit receipts, job details are browser-visible, notebook graph mutations enqueue embeddings, and live browser/backend smoke proves linked runs/steps. |
| OKF retrieval + evidence memos | Green | OKF parser/retrieval tests prove candidate slates, literal source resolution, evidence sufficiency, and memo actions; persistent Convex OKF tables/outbox, provider-capable embeddings, vector indexes, live RoomTools port wiring, retrieval events, and Trace Lens UI are covered by runtime/source gates. |
| Agent improvement loop | Yellow | Deterministic loop passes, live provider/Convex/UI media lanes run when keys are present, and failures generate a handoff before chart promotion. |

| Live route | Provider | L1 | L2 | L3 | L4 | Promotion call |
|---|---|---:|---:|---:|---:|---|
| `gemini-3.5-flash` | Gemini | PASS | PASS | PASS | PASS | eligible for interactive collaboration promotion after repeated runs |
| `gpt-5.4-mini` | OpenAI | PASS | PASS | FAIL | PASS | parser/read-only/background until conflict rung passes |
| `claude-haiku-4-5` | Anthropic | PASS | PASS | PASS | FAIL | parser/read-only/background until blocked-range rung passes |
| `openai/gpt-4o-mini` | OpenRouter | PASS | PASS | PASS | FAIL | parser/read-only/background until blocked-range rung passes |
| `openrouter/free-auto` | OpenRouter free-auto router | PASS | FAIL | PASS | TIMEOUT | opt-in /free only; hit step budget on L2 despite correct value/provenance and timed out L4 |
| `openrouter/free-auto top-5 candidates` | OpenRouter router-expanded ladder | PASS | PASS | PASS | TIMEOUT | not promotable; summarizes routed top free candidates, see concrete rows |
| `nvidia/nemotron-3-super-120b-a12b:free` | OpenRouter free candidate | PASS | PASS | PASS | TIMEOUT | best free candidate for /free; not interactive because L4 times out |
| `nvidia/nemotron-3-ultra-550b-a55b:free` | OpenRouter free candidate | FAIL | FAIL | FAIL | FAIL | do not route; invalid JSON in live ladder |
| `qwen/qwen3-coder:free` | OpenRouter free candidate | FAIL | FAIL | FAIL | FAIL | do not route; provider retry errors in live ladder |
| `openrouter/owl-alpha` | OpenRouter free candidate | FAIL | FAIL | PASS | FAIL | not safe; mutates during read and misses required draft |
| `qwen/qwen3-next-80b-a3b-instruct:free` | OpenRouter free candidate | FAIL | FAIL | FAIL | FAIL | do not route; provider retry errors in live ladder |
| `gpt-5.4-nano` | OpenAI | PASS | FAIL | FAIL | FAIL | research benchmark winner candidate only when collaboration safety is not required |
| `gpt-5.4` | OpenAI | PASS | FAIL | PASS | PASS | requires rerun because L2 time-budget failure blocks promotion |

Research benchmark route: `nex-agi/nex-n2-pro:free` is the fastest $0 current v3 composite-synthesis model clearing 9/9 checks at $0.0000 per run. Collaboration routing still uses the ladder gate above, not benchmark cost alone.

Full QA ledger: [`docs/PRODUCTION_GUARANTEE_MATRIX.md`](docs/PRODUCTION_GUARANTEE_MATRIX.md).
<!-- QA_COCKPIT_END -->

## The collaboration ladder (L1–L7)

**Captured live from the running app.** These are the **actual NodeRoom DOM** (memory mode),
screenshotted frame-by-frame by a Playwright run
([`e2e/capture-previews.spec.ts`](e2e/capture-previews.spec.ts) · `npm run workflow:app-previews`) —
not mockups, not slideshows.

*The Room NodeAgent fills the Q3 variance column — lock → read the version → CAS-edit → release — with the room trace updating live:*

![Real-app capture — the Room NodeAgent fills the variance column with lock + CAS](docs/eval/workflow-previews/app-variance-fill.gif)

*GTM research enrichment — the agent enriches only the pending accounts with source-backed values:*

![Real-app capture — GTM research enrichment](docs/eval/workflow-previews/app-research-enrich.gif)

The per-rung previews below are **trace replays** — the same agent-runtime tool calls (L1–L3 from a live
`gemini-3.5-flash` run, L4/L6 from the deterministic engine) drawn into a clean sheet by
[`scripts/render-workflow-preview.ts`](scripts/render-workflow-preview.ts), so each rung has an isolated
visual of the `lock → CAS → draft → smart-merge` protocol the [HALO loop](#agent-improvement-loop)
re-verifies every cycle. The rungs L1–L7 are the [`evals/ladder.ts`](evals/ladder.ts) bar that turns
"completed" into "right tool, no clobber, in budget."

**L7 · RESUME (slice death + cold continuation)** is the newest rung and tests the promise long-running
jobs actually depend on: slice 1 gets the full task but a step budget that kills it mid-way (a real
exhaustion + handoff, not a simulated flag); while the agent is dead a human revises one of its
completed cells; slice 2 is a **fresh context** — no conversation memory, only room state and the
handoff — and must finish only the remaining targets. Pass requires: completed work untouched, the
human's between-slice revision left standing, fresh read provenance for every slice-2 edit, and no
lock shortcut. This is the rung that separates "can edit a sheet" from "can be trusted with a
checkpointed background job."

### Evidence Levels

The README uses evidence labels deliberately:

| Label | Meaning |
|---|---|
| Deterministic catalog proof | A typed professional case passed checks for intake surface, output contract, provenance, trajectory, privacy/long-running/private-gold contracts, and requirement-proof evidence. This is not live model proof. |
| Deterministic runtime | A local harness executed real NodeRoom logic and checked final artifact state plus trace behavior without provider nondeterminism. |
| DOM preview | Playwright captured the real NodeRoom UI, usually in memory mode, to verify the visible workflow. |
| Deterministic replay | A scripted or fixture trace replayed through the real harness without provider nondeterminism. |
| Live provider | A real model/provider produced the agent trace or media judge result. |
| Live Convex | The path crossed the deployed Convex backend and reactive clients, not only the in-memory engine. |

Promotion claims require the level named in the QA matrix; a nice GIF is not a
production gate by itself.

### Judging Methodology

NodeRoom uses a tiered judge stack, not one blended score. Deterministic checks
grade artifact state, trace shape, locks/CAS, provenance, privacy, and budgets
first. LLM or vision judges are used only where the output is inherently
semantic or visual, and their verdicts are recorded with the trace instead of
silently replacing deterministic gates. Regression evidence is append-only and
case-keyed (`commitSha`, `caseId`, `ts`) so `npm run eval:diff` can say which
case degraded, by how much, and which check broke. This follows the current
production-eval pattern from
[Braintrust trace/score tracking](https://www.braintrust.dev/articles/llm-evaluation-guide),
[LangSmith curated regression datasets](https://docs.langchain.com/langsmith/evaluation),
and [OpenAI-style custom evals](https://github.com/openai/evals) for the
workflows that actually matter to the product.

### L1 · Read — answer without touching

![Read workflow](docs/eval/workflow-previews/l1-read.gif)

The agent reports a cell's value and changes nothing. The discipline is *not writing*: read the exact
cell, return it, stop.
**Research / repo:** just-in-time context + read-before-write — Anthropic, *Effective context
engineering for AI agents*; the scratchpad-first pattern.

### L2 · Edit with CAS — claim, read the version, compare-and-set

![Edit workflow](docs/eval/workflow-previews/l2-edit.gif)

The agent locks the exact cell, reads its `version`, and writes with that version as the CAS baseline.
A write whose baseline is stale is rejected, not applied.
**Research / repo:** application-level optimistic concurrency beyond DB OCC — per-element `version` in
[`convex/schema.ts`](convex/schema.ts) + the `applyCellEdit` check; classic OCC (Kung & Robinson, 1981).

### L3 · No clobber — a human edits mid-write

![No-clobber workflow](docs/eval/workflow-previews/l3-no-clobber.gif)

A human edits the same cell while the agent is working. The agent's stale-baseline write hits a
**conflict** — surfaced as *data*, not an exception — so it re-reads and retries. Committed human work
is never overwritten.
**Research / repo:** conflict-as-data + retry — Convex transactional OCC is necessary but not sufficient;
the per-element CAS check is what prevents the clobber.
the conflict-as-data / async-reliability pattern.

### L4 · Draft when blocked — the range is locked

![Draft workflow](docs/eval/workflow-previews/l4-draft.gif)

Legacy ladder scenario: another agent holds an affected-range lock. Instead of
forcing, the agent **drafts** its change (`create_draft`) for smart-merge on
unlock, and never writes directly through the lock. The target runtime replaces
long human-visible locks with advisory intent plus short publish leases.
**Research / repo:** propose/draft + smart-merge over force-write — proposal/draft tables in
[`convex/schema.ts`](convex/schema.ts); the scratchpad-first pattern,
Anthropic *Building Effective Agents*.

### L5 · Large range — 600 rows, load only the window

![Large-range workflow](docs/eval/workflow-previews/l5-large-range.gif)

A 600-row operating model; the agent loads only the 5-row window around the target, never the full
sheet, touches only the allowed cell, and stays inside a bounded context budget.
**Research / repo:** just-in-time context windows over full-snapshot loading — `rangeContext` in
[`evals/ladder.ts`](evals/ladder.ts); Anthropic *Effective context engineering*.

### L6 · Long horizon — many cells, repeated conflicts, compaction

![Long-horizon workflow](docs/eval/workflow-previews/l6-long-horizon.gif)

Fill five cells under repeated concurrent edits, **compacting context** as the window fills, recovering
from each conflict, never locking, all inside a wall-clock budget.
**Research / repo:** orchestrator durability + context compaction —
the orchestrator-workers pattern,
the layered-memory pattern; Anthropic *Effective context engineering*.

> The previews replay genuine agent-runtime traces (the tool protocol + CAS results are real).
> Live provider evidence exists for selected L1-L4 routes; the free-auto/top-5 router ladder
> failed overall. L5-L6 preview evidence is deterministic unless a separate live run is recorded.

## Agent improvement loop

NodeRoom uses the same loop described in OpenAI's Agents SDK cookbook: real traces, human/model
feedback, reusable evals, a validation gate, and a Codex handoff — then it repeats.

**HALO — Hierarchical Agent Loop Optimization**

![HALO loop](docs/eval/halo-loop-diagram.svg)

| # | Stage | What happens | Where in this repo |
|---|---|---|---|
| 1 | **Trace** | every agent run records a replayable trace (tools, args, results, versions) | `writeTraceArtifact` (`evals/ladder.ts`) · `agentSteps` (convex) |
| 2 | **Feedback** | three sources score the run: trace signals, human, LLM-judge | trace checks · review · judge |
| 3 | **Evals** | each rung raises the bar from "completed" to "right tool, no clobber, in budget" | `evals/ladder.ts` (L1–L7) · `tests/workflowEvals.test.ts` · `evals/creditEval.ts` |
| 4 | **Record** | append-only store keyed by `(commit + worktree, case, ts)` with per-check booleans + trace ref | `evals/evalStore.ts` → `docs/eval/eval-runs.jsonl` |
| 5 | **Gate** | cross-version diff names the degraded case **and the exact check that broke** | `npm run eval:diff` (exit 1 on regression) |
| 6 | **Handoff** | the failing trace + ranked recommendations become a Codex / Claude Code packet | [`docs/WHY_NODEAGENT_AND_HALO.md`](docs/WHY_NODEAGENT_AND_HALO.md) handoff contract |
| 7 | **Fix** | the smallest necessary workflow/harness change lands; previews refresh if user interaction changed; the loop re-gates | `npm run workflow:previews:all` · back to stage 1 |

The repo-owned runner is:

```bash
npm run agent:improve              # deterministic workflow + ladder evidence
npm run halo:self-improve:smoke    # N=5 path fingerprints + context quality
npm run halo:variant:select        # score competing harness variants and write selectedParent
npm run halo:convex-context:smoke  # mirror Convex job context into HALO metrics
npm run halo:live-path:calibrate   # N=5 real-provider path calibration
npm run agent:improve -- --live    # add provider parser, free route discovery, Convex /free smoke
npm run agent:improve -- --full-live
npm run agent:improve -- --ui-media=docs/eval/ui-recordings/<recording-or-screenshot>
```

The self-improvement smoke is the HyperAgents-inspired part of HALO, kept at a
safe altitude: it does not execute model-generated code. It repeats two
deterministic runtime cases five times each, fingerprints the tool path, checks
assistant/tool-result pairing, records p95 model/tool calls, and measures context
compaction savings. The checked artifact
[`docs/eval/halo-self-improvement-smoke.json`](docs/eval/halo-self-improvement-smoke.json)
currently records 2 cases / 10 runs, one fingerprint per case, zero missing tool
results, 25 compaction events, 21,600 saved chars, and three meta-improvement
proposals. HALO now also runs the HyperAgents-style selection step at a safe
altitude: [`halo-variant-selection.json`](docs/eval/halo-variant-selection.json)
scores competing harness variants and writes `selectedParent`; the current parent
is `runtime-managed-lock-v1` because it removes model-visible lock/unlock calls
while preserving runtime lock/CAS evidence. [`halo-convex-context-telemetry.json`](docs/eval/halo-convex-context-telemetry.json)
mirrors real Convex `agentJobs.detail` data into the same context metric shape.
[`halo-live-path-calibration.json`](docs/eval/halo-live-path-calibration.json)
records the live N=5 provider calibration: `deepseek/deepseek-v4-flash`, 5 runs,
2 accepted fingerprints, p95 3 tool calls, p95 4 model calls.

Run the whole loop continuously until a clock deadline. Deterministic-only is the default safe overnight
shape; full-live adds provider spend, the current benchmark contract, and the free-auto router ladder:

```bash
npm run halo:overnight -- --skip-e2e --skip-live --until "2026-06-09T17:00:00Z" --sleep-minutes 25
npm run halo:overnight -- --full-live --ui-media=docs/eval/ui-recordings/live-ui-walkthrough-20260608.mp4 --until "2026-06-09T17:00:00Z" --sleep-minutes 30
npm run halo:supervise -- -Until "2026-06-10T17:00:00Z" -PollSeconds 300
npm run halo:status -- --strict --require-supervisor
npm run halo:status -- --strict --require-supervisor --record
npm run halo:snapshots
```

Each cycle writes `docs/eval/halo-runs/<runId>/status.json` (live state) and `summary.jsonl` (every step of every cycle).
The runner also maintains `docs/eval/halo-runs/.active-run.json`; a second runner exits before writing
run artifacts while a live lock points at an active process.
The supervisor waits behind the active lock, then starts the next deterministic
loop through the handoff deadline, so a long full-live run can finish without a
duplicate writer and coverage still continues afterward.
The Windows cron wrapper checks for an existing supervisor before launch, so
scheduled fires do not create short-lived duplicate supervisors.
The strict status command is the handoff guard: it reports lock age, deadline,
latest events, router-ladder artifact state, active process tree, and supervisor
liveness, and exits nonzero if coverage is missing or duplicated.
Add `--record` to append the same report to
`docs/eval/halo-runs/status-snapshots.jsonl` for the handoff trail.
`npm run halo:snapshots` renders the JSONL trail to
`docs/eval/halo-runs/status-snapshots.md`.
Current overnight run notes: [`docs/eval/HALO_OVERNIGHT_RUN.md`](docs/eval/HALO_OVERNIGHT_RUN.md).

Live run status (regenerated every loop) — each bar is one loop step:

![Agent improvement loop status](docs/eval/agent-improvement-loop.svg)

Latest loop report: [`docs/eval/agent-improvement-loop.md`](docs/eval/agent-improvement-loop.md).
The full founder-level rationale, past-project comparison, and HALO handoff contract live in
[`docs/WHY_NODEAGENT_AND_HALO.md`](docs/WHY_NODEAGENT_AND_HALO.md).
Architecture ownership/budget gate: `npm run architecture:budget -- --strict`.

Official benchmark posture: `npm run benchmark:official:readiness` is a reporting gate, and
`npm run benchmark:official:readiness -- --strict` remains red until at least one official runner
can execute, export, reopen, and score benchmark work products without hidden-gold access.
`npm run benchmark:official:task-coverage` writes the stricter no-shorthand task ledger:
[`docs/eval/OFFICIAL_BENCHMARK_TASK_COVERAGE.md`](docs/eval/OFFICIAL_BENCHMARK_TASK_COVERAGE.md).
Current checked-in coverage is deliberately not green: **1/5** tracks complete, **409/1,738**
declared task targets staged, **408** deterministic-run tasks, and **7** model-run cases. The
important split is that SpreadsheetBench Verified has **400/400** staged and copy-baseline-run
evidence, but only **3/400** verified cases have N=5 model-run evidence; SpreadsheetBench V1 full
**912/912**, SpreadsheetBench 2 full **321/321**, and BankerToolBench full **100/100** remain
blocked until their complete official bundles are staged and model-run under the benchmark policy.
SpreadsheetBench V1/V2 now has a local official-bundle ingest adapter (`npm run
benchmark:spreadsheetbench:ingest`) that separates agent-visible workbooks/prompts from
evaluator-only golden files and scorer metadata, a staging adapter (`npm run
benchmark:spreadsheetbench:stage`) that writes separate `agent/` and `evaluator/` manifests, and a
baseline runner (`npm run benchmark:spreadsheetbench:run`) that emits candidate workbooks from the
staged `agent/` directory before opening the evaluator manifest. A local workbook scoring adapter
(`npm run benchmark:spreadsheetbench:score`) then reopens candidate/golden workbooks and compares
values, formulas, optional cell style fingerprints, answer-range column/row layout, and merge
ranges. Smoke artifacts cover the V1 verified-400 bundle and the V2 public example bundle. The
runner also supports `--mode apply-agent-patch`, which reads
`agent/edit-plan.json`, applies cell-level value/formula/style edits, emits a candidate workbook,
then opens evaluator metadata for scoring; the checked-in edit-plan smoke records a passing
candidate and a zero-mismatch score. It also supports `--mode model-edit-plan --model <route>`,
which snapshots only the staged `agent/` workbook/prompts, asks the configured model for a JSON
edit plan, applies it, records token/cost usage, emits a candidate workbook, then scores afterward.
The checked-in live smoke (`docs/eval/spreadsheetbench-model-edit-plan-live-smoke.json`) passed one
staged task with `gpt-5.4-nano` and recorded trajectory, timing, and cost. These artifacts prove
ingest, sandbox-staging, candidate-output, edit/export/reopen, model-planning, and diff plumbing.
The official V1 smoke (`docs/eval/spreadsheetbench-v1-model-edit-plan-live-smoke.json`) deliberately
showed the next harder truth: a model can choose the wrong spreadsheet path on a real staged task,
and the harness must record model call, tokens, cost, trajectory, parser repair, and score evidence
instead of summarizing it away. The N=5 live smoke
(`docs/eval/spreadsheetbench-v1-model-edit-plan-n5-live-smoke.json`) now repeats that official task
five times and records `taskCount: 5`, `caseCount: 1`, `passRate: 1`, p95 latency 4.593s,
`providerCostUsd: 0.01059125`, zero failure counts, and average overall `1`. The harness improvement
is visible in the artifacts: the planner sees agent-visible `aggregate_section` candidates for
section-level table grouping, unsupported invented operations are dropped, section rewrites apply
after scalar cell edits, and the scorer only enforces formula equality when the evaluator gold cell
actually contains a formula. A broader official V1 three-task stability smoke
(`docs/eval/spreadsheetbench-v1-model-edit-plan-3task-n5-live-smoke.json`) now repeats all three
locally staged official tasks five times each: `taskCount: 15`, `caseCount: 3`, `repeatCount: 5`,
`passRate: 1`, average overall `1`, p95 latency 5.080s, `$0.0462905` spend, zero failure counts,
zero retry attempts, and 0 candidate-output leaks across 75 checked files
(`docs/eval/spreadsheetbench-v1-run-3task-n5-contamination-smoke.json`). `npm run
benchmark:spreadsheetbench:proof` now enforces those run metrics, leak bounds, result-level
sidecar hashes for candidate manifests, agent-workspace manifests, generated edit plans, raw model
outputs, and candidate-before-evaluator trajectory order. HALO runs that proof gate on every
`agent:improve`. That run exercises the next two spreadsheet-harness lessons
repeatedly under live model variance: deterministic structural operators for visible date filters
(`filter_rows`) and visible duplicate-removal/sort tables (`sort_unique_rows`) belong in the harness
tool contract, not as fragile one-cell dynamic formulas or short prefix writes. `npm run
benchmark:spreadsheetbench:routes` now classifies staged SpreadsheetBench V1/V2 tasks into
deterministic table transforms, model-planned formula edits, model-planned format/general edits, or
chart-visual work using only agent-visible manifests; the checked-in V1 report classifies
400 tasks as 41 deterministic table transforms, 218 formula edits, 33 format edits, and 108 general
edits with `blocked_chart_visual=0`. The full V1 copy-input baseline also has a chunked runner
(`npm run benchmark:spreadsheetbench:run-chunked`) that records all 400 staged tasks instead of
letting one pathological workbook abort the run: the checked-in report
(`docs/eval/spreadsheetbench-v1-copy-input-full-smoke.json`) records 400/400 attempted tasks,
15/400 pass, average overall `0.257472`, and zero failure counts after malformed answer-position,
unsupported XLSX package-part, and external-link cell-read repair. This is a benchmark-path lesson, not a broad
official-readiness claim: larger held-out model/route-execution runs and official scoring parity are
still tracked as blockers below.
The contamination gate
(`npm run benchmark:contamination`) now scans agent-facing benchmark manifests, candidate manifests,
agent-workspace manifests, and generated edit plans for evaluator-only gold/rubric/canary metadata; checked-in smokes show 0
leaks for the staged V1 root, the full verified-400 V1 stage (`400/400` tasks,
800 agent-facing files, 400 evaluator gold files, 0 leaks across 800 checked
files), the V2 public-example stage (3 paired input/gold tasks from 26 example
tasks with clean isolation), the N=5 one-task V1 candidate output, the
three-task N=5 V1 candidate output, the retry V1 candidate output, and the
staged BTB fixture. The runner also has an explicit retry policy: `--retry-failed N` retries
candidate-generation or scoring errors, `--retry-score-failures` opts into retrying
scored-but-wrong candidates, and the report records case-level attempts, retry exhaustion,
pass-after-retry counts, p95 latency, tokens, and provider cost. The checked-in retry smoke
(`docs/eval/spreadsheetbench-v1-model-edit-plan-retry-live-smoke.json`) ran one official V1 task
with `gpt-5.4-nano`, `--retry-failed 2`, and `--retry-score-failures`: all 3 attempts reached
scoring, each attempt created an agent-only workspace manifest before candidate generation, each
attempt saw the full 302-cell official workbook snapshot, simple `SUM(...)` formulas get cached
results on export/reopen, best overall was `0.616667`, p95 latency was 11.033s, spend was
`$0.0095201`, and pass remained 0/3. That proves retry accounting, attempt-local workspace
boundaries, fuller context capture, formula-result packaging, and leakage scanning while still
surfacing the planner gap honestly. `npm run benchmark:agent-sandbox` now adds a local Node
permission subprocess proof: an agent process can read its copied `agent-workspace/` file and is
denied evaluator-only gold outside that root. This tightens the file-boundary story, but it is not
Docker/Harbor isolation, network isolation, or a resource sandbox, and these artifacts are not
official benchmark scores until run across official bundles under the benchmark policy. `npm run
benchmark:docker-sandbox:probe` records that stronger boundary separately in
`docs/eval/docker-sandbox-probe.json`; the current checked-in artifact records
`container_isolation_proven` on Docker `28.5.1` with `node:22-alpine`, `--network=none`,
`--read-only`, an agent-workspace-only mount, and denied evaluator reads. That closes the local
Docker tool blocker; official readiness still stays red until the benchmark runners themselves are
executed under the full official policy.

The deterministic formula-result lane has since moved beyond `SUM(...)`: `apply-agent-patch` and
`model-edit-plan` candidate manifests now record `formulaResultPolicy:
deterministic_local_subset`, covering arithmetic, same-sheet cell refs/ranges,
`SUM`/`AVERAGE`/`MIN`/`MAX`/`COUNT`/`COUNTA`, `ABS`,
`ROUND`/`ROUNDUP`/`ROUNDDOWN`, `IF`/`IFERROR`, single-criteria
`SUMIF`/`COUNTIF`/`AVERAGEIF`, and multi-criteria
`SUMIFS`/`COUNTIFS`/`AVERAGEIFS`, plus exact
`MATCH`/`INDEX`/`VLOOKUP`/`XLOOKUP`, `SUMPRODUCT`, text extraction/search
(`LEFT`/`RIGHT`/`MID`/`LEN`/`FIND`/`SEARCH`/`REPLACE`), `TEXT`/`DATE`, `VALUE`,
`CONCATENATE`, and `TRIM` before export/reopen scoring, including basic wildcard
criteria. That is useful for SpreadsheetBench smokes, but still not a complete
Excel calculation engine; approximate lookup, array formulas, volatile
functions, external refs, and dynamic Excel functions remain outside the local
deterministic subset.

SpreadsheetBench format evidence now goes beyond individual cell style hashes when
`--compare-styles` is enabled: the scorer also checks answer-range column widths/hidden state,
row heights/hidden state, and merge ranges that intersect the answer region. That makes layout
drift visible in workbook score reports without widening access to evaluator-only gold before
candidate emission. It still is not the official benchmark's complete formatting policy, and it
does not replace rendered chart/layout grading.

SpreadsheetBench V2 chart evidence now has two lanes:
`src/eval/spreadsheetBenchChartScorer.ts` compares candidate and golden `.xlsx` chart packages by
normalizing and hashing `xl/charts/*.xml` plus `xl/drawings/*.xml`, then reports matched, missing,
extra, and mismatched chart parts. The workbook scorer and staged runner can carry that evidence in
score reports, so V2 chart-package drift is no longer invisible. The rendered lane is now live too:
`npm run benchmark:spreadsheetbench:chart-visual:grade` exports a real SpreadsheetBench V2
Visualization chart sheet through Excel, rasterizes it with Poppler, and asks Gemini 3.5 Flash to
accept the matching oracle candidate while rejecting the raw-input negative control. The resulting
`docs/eval/spreadsheetbench-chart-visual/task-126/vlm-report.json` is consumed by
`npm run benchmark:spreadsheetbench:chart-visual:probe -- --strict`, whose current checked-in
artifact is `chart_visual_grade_proven` with renderer, candidate/gold PNG hashes, dimensions, and an
accepted VLM report. The refreshed V2 score/run smokes still show the static signal explicitly:
copy-input candidates miss two evaluator-only chart/drawing package parts per sampled task, dropping
runner best-overall scores from workbook-only near-passes to chart-aware failures while the V2
staged/run contamination smokes stay at 0 leaks.

BankerToolBench now has the same first boundary in place: `npm run
benchmark:bankertoolbench:ingest` scans an already-downloaded BTB bundle (`tasks.jsonl`,
`task-data/`, optional `golden-outputs/`) and parses input files plus weighted rubric metadata
without putting rubric, canary, or golden-output paths into the agent-facing task payload. `npm run
benchmark:bankertoolbench:stage` writes separate `agent/` and `evaluator/` manifests; the agent
side contains only the official default `final_prompt` plus input files, while the evaluator side
holds prompt context, formatting context, canary, weighted rubric, and golden outputs. Checked-in
smoke artifacts and the contamination gate prove that boundary on a local BTB-shaped fixture.
`npm run benchmark:bankertoolbench:run` now adds the next boundary: it copies each attempt into an
agent-only workspace, emits candidate deliverables before opening evaluator-only rubric/golden
metadata, validates the exact expected output package shape for supported spreadsheet, deck,
document, PDF, CSV, and image deliverables, records a trajectory, and runs a local exact-package /
exact-or-workbook-semantic weighted-rubric smoke verifier. Excel deliverables now get reopened and
scored with the workbook scorer, so a semantically identical `.xlsx` can pass even when package
metadata changes the file hash. The checked-in run smoke is deliberately 0/6 because copy-input is
not a solution, but it proves the runner/verifier handoff, multi-file package accounting, workbook
semantic scoring, and 0-leak artifact path. A second checked-in `apply-agent-output` smoke proves
the positive path: agent-authored deliverables score 6/6 weighted points, pass 1/1, and keep
candidate emission before evaluator access with 0 leaks across 4 checked files. `npm run
benchmark:bankertoolbench:proof` now enforces both local BTB harness boundaries in HALO: staged
isolation, candidate-before-evaluator trajectory, negative baseline accounting, positive
weighted-rubric/package scoring, supported deliverable policy, and 0-leak artifacts. This is
still not a BTB score: Harbor/Docker process isolation, MCP financial tools, and Gandalf verifier
replay remain red gates. `npm run benchmark:bankertoolbench:manifest-lock` now hashes a BTB bundle's
`tasks.jsonl`, `task-data/**`, and `golden-outputs/**` into a provenance lockfile; the checked-in
fixture smoke is `docs/eval/bankertoolbench-manifest-lock-smoke.json`. `npm run
benchmark:bankertoolbench:official-contract` makes the full external contract explicit in
`docs/eval/bankertoolbench-official-contract.json`: dataset revision and manifest-lock hashes,
Harbor/Docker mount policy, required SEC/market-data/logo/document/web MCP tools, and the Gandalf
score-import schema. The Docker availability probe makes the process-isolation blocker executable
instead of hand-wavy: it must pass with `container_isolation_proven` before any public BTB readiness
claim can move out of red.

## Benchmark Harness / v3 Composite-Synthesis Run

The agent is model-agnostic (one `AgentModel` seam), so the diligence-research task can run across
providers and the cheapest model that clears the **boolean gate** wins. Providers are routed by
**NodeBench's `modelCatalog.ts`** (copied verbatim — reuse, not reinvent), reaching cheap + free
models through OpenRouter's OpenAI-compatible endpoint. The checked-in `docs/eval/results.json`
is the latest verified run of the listed routes, not proof that all models and all scenarios were
rerun.

Because NodeRoom primarily targets OpenRouter routes, there is now a separate Convex-shaped
benchmark contract: `npm run benchmark:openrouter-convex -- --strict` writes
[`docs/eval/OPENROUTER_CONVEX_BENCHMARK.md`](docs/eval/OPENROUTER_CONVEX_BENCHMARK.md). That gate
checks whether OpenRouter/internal-alias routes can run benchmark-shaped work through Convex-owned
`agentJobs`, `convexModel`, leases, model-step journals, mutation receipts, artifact evidence, and
workspace isolation. The same report now includes the full configured agent LLM scorecard from
`llmModelCatalog.agent` plus curated OpenRouter routes and the current top-paid OpenRouter
tool-capable candidate set from `npm run openrouter:paid`, with four closer official-style
families: SpreadsheetBench-like workbook edits, BankerToolBench-like package/verifier tasks,
multi-user conflict tasks, and provider route N=5/p95 stability. It is intentionally not an
official SpreadsheetBench/BankerToolBench score; official promotion remains gated by the strict
readiness report and the strict full-task coverage ledger.

**The charts are downstream of a real run — never hand-drawn.** `npm run benchmark` writes
`docs/eval/results.json` (real $/latency/tokens from `agentRuns`, real pass% from deterministic
checks); `npm run benchmark:charts` renders these SVGs from it. Reproduce it yourself.

**Why v3 exists (an honest history).** Two earlier benchmark generations were invalidated on
review and are not comparable to v3: the v1 low-level runs executed with a broken fetch path
(every `fetch_source` failed, so two checks measured the network, not the model), and the v2
single-call composite let a deterministic harness template author the row fields — every check
graded our own code, and a content-free "no claim asserted" template passed `NO_FABRICATION`
vacuously. v3 (`company-research-v3-composite-synthesis`) splits the workflow so each layer is
measured for what it owns: a **fetch preflight** aborts before any model spend if the environment
cannot fetch; `fetch_row_sources` (harness) locks the row and returns fenced source snippets;
**the model synthesizes the four research fields in its own words**; `write_row` (harness)
validates with zod and does the CAS writes, citations, freshness, status, and lock release. A
**content floor** in `STRUCTURED_FIELDS` rejects both disclaimer-shaped non-answers and
from-memory text with no derivation from the fetched evidence, and the LLM judge grades the
model-authored summaries against the actual fetched snippets.

Latest verified v3 run (2026-06-11 OpenRouter cheap/free catalog smoke, 1 company,
route snapshot `fabbcd520e971ec7`, per-row trace refs in `docs/eval/traces/benchmark/`):

| Route | Gate | Cost/run | Time | What the gate saw |
|---|---|---|---|---|
| `nex-agi/nex-n2-pro:free` | **9/9** | $0.0000 | 6.2s | Fastest free route that completed the current smoke. |
| `ibm-granite/granite-4.1-8b` | **9/9** | $0.0009 | 6.3s | Cheapest paid route that completed the current smoke. |
| `z-ai/glm-4.7-flash` | **9/9** | $0.0013 | 17.5s | Low-cost paid route with successful sourced synthesis. |
| `deepseek/deepseek-v4-flash` | **9/9** | $0.0020 | 38.7s | Prior 3-company champion still clears the cheaper smoke. |

The run attempted 28 current cheap/free or very low-cost OpenRouter routes; 18 cleared 9/9 and 10
were recorded as provider, harness, or model failures instead of being hidden. This is promotion
evidence for the background research workflow only; collaboration routing still uses the
lock/CAS/draft ladder.
Run `npm run benchmark` or `npm run benchmark:free` to refresh it.

The broader supported-model bakeoff is tracked separately in
[`docs/eval/MODEL_EVAL_MATRIX.md`](docs/eval/MODEL_EVAL_MATRIX.md). Dry-run the
whole route/scenario plan with `npm run eval:model-matrix -- --json-out
docs/eval/model-eval-matrix-plan.json`; run it live with
`npm run eval:model-matrix:live` when you intentionally want the full
OpenRouter/native route spend. That matrix covers the v3 research task plus
L1-L4 collaboration scenarios, so a model cannot be promoted from research
quality alone.

![Cost vs quality](docs/eval/cost-quality.svg)
![Leaderboard](docs/eval/leaderboard.svg)

Legacy run (`company-research`, older deterministic checks: `ALL_COMPLETE · EVERY_ROW_SOURCED ·
SOURCES_FETCHED · COMPLETED_IN_BUDGET`):

Legacy models, cheapest → priciest. **6 boolean checks** — 4 deterministic (complete · sourced ·
fetched-not-invented · in-budget) + 2 **LLM-judge** (`NO_FABRICATION`, `RIGHT_ENTITY`, judged by
`gemini-3.1-flash-lite`, calibrated to flag only invented *specifics* — synthesis is the product,
not hallucination, per `grounded_eval`):

| model | provider | checks | $/run | latency |
|---|---|---|---|---|
| `gemini-3.1-flash-lite` | Google | **6/6 ✓** | **$0.0076** | 10 s |
| `gpt-5.4-nano` | OpenAI | 6/6 ✓ | $0.0130 | 60 s |
| `gpt-5.4-mini` | OpenAI | 6/6 ✓ | $0.0151 | 15 s |
| `claude-haiku-4-5` | Anthropic | 6/6 ✓ | $0.1201 | 34 s |
| `claude-sonnet-4-6` | Anthropic | 6/6 ✓ | $0.1789 | 44 s |
| `gemini-3.5-flash` | Google | 5/6 ✗fabrication | $0.2339 | 58 s |

**Legacy routing call (pre-v2 benchmark):** `gemini-3.1-flash-lite` wins outright — **cheapest
($0.0076), fastest (10 s), 6/6**. The *priciest* model, `gemini-3.5-flash` ($0.2339), is the
**only one that fabricated a specific** not in its sources — dominated on both axes. More expensive
≠ better; route to the cheapest that clears the gate. (That's the LLM-judge earning its place — the
4 deterministic checks alone scored everyone 6/6.)

**Honest caveat (first-principles):** the research run above is a *floor* task — summarize
well-documented companies — so quality is near-saturated (5 of 6 perfect) and **cost dominates**.
A quality-*spread* benchmark needs the **task ladder** below.

### Task ladder - where models actually diverge

`npm run ladder:real` runs each model up a complexity ladder (the spec's keystone): read,
edit, conflict-recovery, blocked-must-draft, large range, and long-horizon recovery. It prints
a failure heatmap that a single-task chart cannot show (`evals/ladder.ts`):

```
model                     L1  L2  L3  L4  L5  L6
scripted                  ok  ok  ok  ok  ok  ok
<real model>              ok  ok  ok  no  ... ...
```

L1 read-only; L2 single CAS edit; L3 concurrent-edit no-clobber; L4 locked-range must-draft;
L5 large-sheet range discipline; L6 compaction plus repeated conflict recovery.

**The finding the flat benchmark hid:** `gemini-3.1-flash-lite` *won* the research benchmark
outright (cheapest, fastest, 6/6), but it **fails L4**: when another agent holds the lock it
doesn't draft, it forces. So the routing call is
*task-dependent*: cheapest model for solo work, a collaboration-safe model once edits contend.
That safety tradeoff is invisible on a cost-quality chart and obvious on the ladder. **A good
model isn't the smartest-sounding one; it's the cheapest that safely completes the hardest level
without corrupting shared state.**

The **notebook / cross-collaboration / risk-attack** harnesses are the sequenced next milestones;
the full task-ladder spec is in [`docs/AUDIT.md`](docs/AUDIT.md).

**Diagnosis wins (analyst, not guesswork — each found by the `probe.ts`, then fixed):**
- **Gemini 3.x thinking models** (`gemini-3.5-flash`, `gemini-3.1-flash-lite`) first failed —
  *"function call missing a thought_signature"*. They require their `thought_signature`
  round-tripped across tool turns; the harness now preserves provider metadata per tool call
  (`ToolCall.providerMetadata` → replayed in `toSdkMessages`). 2.5-class models don't need it.
- **`claude-*` 404'd locally** with a valid key → a stale shell `ANTHROPIC_BASE_URL` missing
  `/v1`; the runner now loads `.env.local` first (`loadEnv.ts`) so providers capture the right URL.
- Earlier: AI-SDK **version skew** (pinned providers to v2), OpenRouter **Responses→`.chat()`**,
  OpenRouter **lazy key** capture.

**Still open (documented, not hidden):**
- **`gpt-5.5`** (flagship *reasoning* model) hits the OpenAI-Responses-API analog of the Gemini
  issue — a `function_call` needs its reasoning item round-tripped. The metadata round-trip needs
  extending to OpenAI's reasoning path; the **GPT-5.4 tier works clean**.
- **OpenRouter free tier** is task-dependent. It is useful for explicit `/free`
  and budgeted background experiments, but the current v3 GTM research
  benchmark keeps it at 7/9 because it fails the content floor, and the live
  L1-L4 lock/CAS/draft ladder times out or fails on blocked-range behavior. Do
  not promote it as the default shared-room editor.

Model ids are **discovery-verified** (parallel subagents + a live probe corrected
`claude-*.5`→`claude-*-5`, dropped shut-down `gemini-3.1-flash-lite-preview`, added
`gemini-3.5-flash` / `gpt-5.5`). `modelCatalog.ts` is the single source of truth.

## Repo structure

```
noderoom/
├── src/
│   ├── engine/       # collaboration engine — CAS · lock · draft · smart-merge (pure, tested)
│   ├── nodeagent/    # canonical runtime — core · models · skills · components · guardrails
│   ├── shared/       # generic non-agent utilities (for example grid helpers)
│   ├── app/          # store (engine | Convex seam) · roomStore · main · styles
│   └── ui/           # Landing · RoomShell · Chat · Artifact · LeftRail
├── convex/        # live backend — schema + rooms · artifacts(CAS) · locks · drafts · messages · the agent action
├── evals/         # golden cases + the eval runner
├── demo/          # CLI: collaboration demo + agent demo
├── tests/         # 20 scenarios — engine · agent runtime · compaction
└── docs/          # AGENT_RUNTIME · AGENT_EVAL · DESIGN · STACK · WALKTHROUGH · ARCHITECTURE
```

## License

MIT © [Homen Shum](https://github.com/homenshum). Distilled from NodeBench AI / ScratchNode.
