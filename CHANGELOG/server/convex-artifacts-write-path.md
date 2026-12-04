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
`baseVersion` matched, and otherwise became a review proposal that could only
replace it. Such a create is now flagged on the draft with no proposal filed; a
create whose value is already there counts as merged.

How the refusal reaches people and agents: the host's review messages
(`proposalReviewFeedbackMessage` in `src/ui/workArtifacts/ProposalReviewCenter.tsx`
and `proposalErrMsg` in `src/ui/panels/Artifact.tsx`) say the proposal would
replace an existing item and should be rejected, instead of "try again", which
could never succeed. A person's refused edit reads "That item already exists, so
nothing was replaced." The `edit_cell` and `write_cell_result` agent tool
descriptions (`src/nodeagent/skills/spreadsheet/cellMutator.ts`) tell the agent
not to retry the same create and to pick a fresh id or edit with `set`.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/convexSemanticRebase.test.ts` ("Convex create never overwrites an existing element",
including "refuses a blocked draft's creates on an existing cell when the lock lifts, and files no proposal"),
`tests/artifactEditBundle.test.ts`, `tests/optimisticCellEdit.test.ts`, `tests/workArtifacts.test.ts`
("keeps proposal review feedback honest about conflicts and host gates")

**Touches**: `components/DeckStoryboardWorkbench.md`, `server/hmda-underwriting-executor.md`
