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
were not affected; they always send version 0, which was already refused.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/convexSemanticRebase.test.ts` ("Convex create never overwrites an existing element"),
`tests/artifactEditBundle.test.ts`, `tests/optimisticCellEdit.test.ts`

**Touches**: `components/DeckStoryboardWorkbench.md`, `server/hmda-underwriting-executor.md`
