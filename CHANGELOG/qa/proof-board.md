# Proof board (scripts/proof-board.mjs)

## 2026-11-29 — Render a results board from the proof release receipt

Add a script that draws one row per benchmark lane from
`docs/release/noderoom-proof-release.json` in light and dark. A bar appears only
where the scale is definitional, a proxy judge is labelled as not official, and
nothing is summed across lanes. The images are not yet referenced from the README.

**Commit**: `f80427c`, fixed by `0b74d3b`. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/proofBoard.test.ts`, `node scripts/proof-board.mjs --check`
