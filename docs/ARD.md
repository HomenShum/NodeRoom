# NodeRoom · Agent Requirement Document

**Bottom line:** Let analysts delegate work inside a live shared room without silently overwriting a teammate’s edit or presenting an unsupported result as ready.

**Baseline:** implementation at `c53c8e5` (Dec. 2, 2026). **Status:** requirements and evidence map, not release sign-off. **Source of method:** [Anthropic’s FDE playbook](https://claude.com/resources/articles/how-anthropics-engineers-turn-ideas-into-ai-agents), especially discovery, acceptance, shadow operation, and sustain. [Start here](START_HERE.md) · [Source architecture](ARCHITECTURE.md) · [Visual atlas: PNG, editable SVG and draw.io](diagrams/README.md).

## 1. Problem, users, and baseline

Primary user: an analyst or deal-team collaborator who reads a shared artifact, checks a source, and changes a durable cell or notebook block while teammates work. Reviewer: a human accountable for deciding whether a conflicted or unsupported result becomes trusted work. An observer needs to reconstruct what changed, who or what changed it, and why.

**Manual comparator:** open the room, locate the source, compute or review the result, update the target, and inspect or reconcile concurrent edits yourself. Product discovery should measure elapsed time to a verified result, active review minutes, rework/conflict rate, and false-ready output. No measured manual baseline or customer ROI is asserted here.

**Why an agent:** combining ambiguous instructions, current room context, and evidence may require multi-step judgment. **Why not everywhere:** for a known formula, exact lookup, typed payload validation, permission check, scoring comparator, or versioned commit, deterministic code is easier to bound and verify. The model proposes; it does not own write authority. Use a normal editor or deterministic command when the workflow does not need judgment.

## 2. Context, triggers, and scope

- **Trigger:** a human's visible room instruction, such as `@nodeagent recompute the Q3 variance column`; use a read-only request as the first live acceptance slice.
- **Inputs:** authorized room snapshot, room/actor identity, instruction, artifact and element IDs, base versions, available sources, and bounded tool scope. Human approval for a plan, where used, binds to its structured plan hash.
- **Outputs:** answer or bounded change proposal, evidence references and trace, checked mutation or explicit conflict/recovery state. Scope is spreadsheet cells, supported notebook paths, and sticky elements; notebook ProseMirror and legacy paths are distinct. Do not assume full spreadsheet or design-tool parity.
- **Out of scope:** unreviewed publication, unrestricted browsing or credentials, unrelated cross-room access, authoritative financial advice, claims of all-benchmark or full-deck parity.
- **Runtime modes:** the keyless scripted memory demo proves deterministic product behavior only; the live path uses Convex and a resolved model/provider. Never label memory mode as live or a model-backed success.

```mermaid
flowchart LR
    U["Analyst and teammate"] --> UI["Room UI: chat and artifacts"]
    H["Human reviewer"] <--> UI
    UI -->|"Mode selection"| D["Keyless demo: in-memory engine"]
    UI <-->|"Authenticated shared state"| C["Convex: durable room ledger"]
    C --> A["NodeAgent: bounded reasoning and tools"]
    A --> M["Configured model"]
    A --> R["RoomTools: authorized reads and checked writes"]
    R --> C
    C --> T["Trace Lens and review surfaces"]
    T --> UI
```

## 3. Execution, permissions, and failure handling

[Agent runtime](AGENT_RUNTIME.md) defines model, tool, and backend seams. [Architecture](ARCHITECTURE.md) defines no-clobber behavior. Presence is advisory, not permission; client route preference is not a security control. Server-side role checks and compare-and-swap (CAS) own persistent effects. Apply the existing review policy, not a new blanket promise that all actions require approval.

| Action | Authority and expected failure behavior |
|---|---|
| List/read room artifacts | Authorized actor and room scope only. On missing or wrong-kind data, return an explicit failure or narrow the lookup; never invent a citation. |
| Draft or propose a mutation | Bound proposal to target and snapshot/version. Preserve visible review state; keep a staged draft separate from committed state. |
| Apply a permitted mutation | Server checks policy and current base version. A stale/divergent change must not overwrite newer human state. Re-read or present review according to the applicable path. |
| Synthesize evidence | Trace must distinguish references from validated claims, attempted tool calls from edits, and actual outcomes from proposals. |
| Provider/tool failure or budget limit | Stop or take only a configured bounded recovery path; surface failure or partial result rather than asserting completion. |

```mermaid
flowchart TD
    S["Room request"] --> P["Resolve actor, room and route"]
    P --> Q{"Allowed?"}
    Q -- No --> X["Stop with an explicit reason"]
    Q -- Yes --> A["Read permitted context and relevant evidence"]
    A --> W{"State change needed?"}
    W -- No --> R["Answer with sources and trace"]
    W -- Yes --> D["Draft edit against current base version"]
    D --> G{"Policy permits immediate write?"}
    G -- No --> H["Queue review proposal"]
    G -- Yes --> C{"Version and server checks pass?"}
    H -->|"Approved and rechecked"| C
    H -->|"Rejected"| X
    C -- Yes --> E["Commit once and record the resulting version"]
    C -- No --> F["Keep newer state; report conflict or route to review"]
```

## 4. Evaluation, acceptance and proof

| Gate | Evidence required | Status at this baseline |
|---|---|---|
| Deterministic safety | Scripted demo plus stale edit, duplicate/idempotency, rejected/unauthorized write, and missing data controls. Require no silent overwrite in this acceptance set. | Existing architecture and test entry points; not re-run for this document. |
| Component contract | Check router/tool arguments, actual permission scope, version state, and trace; verify a rejected mutation makes no persistent changes. | See `npm run prod:gate` in [package.json](../package.json); recent PR results do not certify current main. |
| Live read path | New visitor reaches sign-in, authorized human opens a room, one read-only run returns exact evidence with zero committed changes. | [Dec. 2 vertical receipt](eval/NODEROOM_FRESH_USER_VERTICAL_PROOF.md): 2 reads, five cited block IDs, zero observed changes; a mutation counter and proof/trace surfaces disagree, and the resolved model was not displayed. One historical run, not sustained reliability. |
| Live write and artifact truth | Compare against a manual or deterministic baseline on a holdout; prove concurrent edit, stale write and safe retry; independently reopen the emitted workbook and compare values **and types**. Include legitimate blank and scalar controls. | Proposed next gate; a successful write receipt or browser download alone does not prove the emitted file. |
| External benchmark claims | Record dataset and split, runner, model, official scorer, coverage and actual score separately. | [Certification gates](eval/CERTIFICATION_GATES.md) govern claims. Fixture, proxy, live evidence and official results are distinct. |

Gate sequence: agree thresholds before sampling → compare manual/deterministic baseline → run same task pack on held-out cases → read-only shadow with human review → approve a bounded live write slice → independently check UI and exported artifact. Measure task success and critical-error frequency before latency or cost. Metrics to capture: median/p95 time to first useful result, cost per passed case, abstentions, false-ready rate and review minutes. Thresholds beyond the no-clobber invariants are **not set** until baseline and sign-off.

```mermaid
flowchart LR
    P["Task and expected output"] --> B["Manual or deterministic baseline"]
    P --> A["Agent candidate in read-only shadow"]
    B --> J["Compare accuracy, review time and failure modes"]
    A --> J
    J -->|"Miss or missing evidence"| O["Hold and fix"]
    J -->|"Meets agreed bar"| W["Human approves bounded write trial"]
    W --> I["Independent reader opens the actual output"]
    I --> K{"Value, type and evidence agree?"}
    K -- No --> O
    K -- Yes --> T["Record dated pass and monitor"]
```

## 5. Ownership, rollout, and maintenance

- **Product/workflow owner:** confirm the smallest analyst journey and the manual baseline. **Runtime owner:** collect source/version/route receipts and maintain the permission and budget gates. **Independent reviewer:** decide whether evidence supports promotion. These are proposed role assignments, not named sign-offs.
- **Risk register:** overwrite → server CAS; false-ready claim → evidence/independent artifact checks; privacy or spend drift → scope, route and budget controls; trace contradiction → reconcile UI receipt with authoritative state, don't infer success from presentation alone.
- **Rollout:** agree acceptance criteria; run keyless fixture and single representative live read; compare in documented shadow; expand approved writes only after independent proof. No release dates or parameters are approved by this document.
- **Recovery:** pause the affected agent route or write workflow, retain traces and committed state, return work to the human, and rerun the failing case before reopening access. Operational controls and owners must be validated for the target deployment.
- **Refresh:** update this ARD when tool authority, model routing, canonical state, or release acceptance changes. Keep existing source architecture, diagrams, and evidence docs authoritative for detailed mechanics; record main SHA and distinguish what was inspected vs re-executed.
