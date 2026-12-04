# Deck storyboard workbench

## 2026-12-04 — Treat a duplicate-object refusal as a collaborator change

When a save's create meets a deck object another person created first, the room
engine now answers `duplicate:<id>` instead of overwriting it. The save banner
treats that like `conflict:<id>`: it explains that a collaborator changed the
deck and offers "Reload latest". Bundle-validation reasons such as
`duplicate_op_id` are not treated as a collaborator change.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/deckCollaborationUi.test.tsx` ("treats a duplicate-object refusal as a collaborator change and offers a reload")

**Touches**: `server/convex-artifacts-write-path.md`
