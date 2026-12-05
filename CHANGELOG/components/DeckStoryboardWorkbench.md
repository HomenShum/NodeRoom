# Deck storyboard workbench

## 2026-12-04 — Treat a duplicate-object refusal as a collaborator change

A save whose create meets a deck object another person created first was refused
as `conflict:<id>` by the live room (the create is sent at version 0) and as
`duplicate` by the in-memory engine. The live room now answers `duplicate:<id>`
as well (see `server/convex-artifacts-write-path.md`). The save banner treats a
`duplicate` reason like `conflict:<id>`: it explains that a collaborator changed
the deck and offers "Reload latest", so the live room keeps the banner it showed
before and the in-memory engine gets it for the first time. Convex
bundle-validation reasons such as `duplicate_op_id` are not treated as a
collaborator change.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/deckCollaborationUi.test.tsx` ("treats a duplicate-object refusal as a collaborator change and offers a reload")

**Touches**: `server/convex-artifacts-write-path.md`
