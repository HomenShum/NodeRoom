# Convex artifacts write path

## 2026-12-04 — Refuse a create for an element that already exists

A `create` sent for an id that already exists is now refused as `duplicate` in
`applyCellEditCore` (before the version check) and in `applyApprovedProposal`,
as the in-memory engine already did. Before, the live engine accepted such a
create whenever its `baseVersion` matched and replaced the existing value: a
member's stale create, an agent retrying at the current version, or the approval
of a rebased agent proposal could each overwrite a person's note. The optimistic
layer in `src/app/store.tsx` (`applyCellToElements`) mirrors the rule so a refused
create no longer paints over the note while the server answers. Wall captures
were not affected; they always send version 0, which was already refused as a
version conflict.

Merging a blocked draft (`convex/drafts.ts` `mergeBlockedDrafts`, run when a lock
lifts) had the same hole: a draft's create replaced an existing element when its
`baseVersion` matched. Otherwise, unless its value was already there or the draft
was private, it became a review proposal that could only replace the element; the
same happened when another member held a lock on that element. Such a create is
now flagged on the draft with no proposal filed, checked before the lock. A draft
whose only flags are such refusals gets the verdict `refused` instead of
`needs_review`, so the host is not sent to an empty review queue; its activity row
still shows as an error, since the create was refused. The merge trace puts the
count beside the verdict ("Smart-merge (refused, N already existed): …"), so it
stays within the first 69 characters at any count; the room activity panel cuts a
summary longer than 72 characters to those 69. A create whose value is already
there, or an edit whose value someone else wrote while the draft waited, counts
as merged without writing anything, so it no longer bumps the artifact version.
An edit at the current version that repeats the current value is still written,
as before.

How the refusal reaches people and agents: the host's review messages
(`proposalReviewFeedbackMessage` in `src/ui/workArtifacts/ProposalReviewCenter.tsx`
and `proposalErrMsg` in `src/ui/panels/Artifact.tsx`) say the proposal would
replace an existing item and should be rejected, instead of "try again", which
could never succeed. "Accept all" in the room activity panel counts these
separately and says to reject them, instead of "Re-run the agent". A person's
refused edit, including an undo, reads "That item already exists, so nothing was
replaced." Every agent write tool that can create says what the refusal means:
do not retry the same create; pick a fresh id or edit with `set`. That covers
`edit_cell` and `write_cell_result`, and the four `write_locked_cell*` tools the
live room's agent actually uses (`src/nodeagent/skills/spreadsheet/cellMutator.ts`).

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/convexSemanticRebase.test.ts` ("Convex create never overwrites an existing element",
including "refuses a blocked draft's creates on an existing cell when the lock lifts, and files no proposal",
"still sends a draft to review when a real conflict sits beside a refused create",
"keeps the refusal readable in the activity panel when a large draft's counts have two digits"
and "leaves the artifact version alone when a blocked draft's edit matches what the lock holder wrote"),
`tests/artifactEditBundle.test.ts`, `tests/optimisticCellEdit.test.ts`, `tests/workArtifacts.test.ts`
("keeps proposal review feedback honest about conflicts and host gates"), `tests/cellHistoryUi.test.tsx`
("TraceStrip — proposals that would replace an existing item"), `tests/managedLockTools.test.ts`
("tells a production agent what a duplicate refusal means on every write tool it can create with")

**Touches**: `components/DeckStoryboardWorkbench.md`, `server/hmda-underwriting-executor.md`
