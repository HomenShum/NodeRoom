# Proof board (scripts/proof-board.mjs)

## 2026-11-29 — Add an exploration-lanes board and show both boards on the README

Add a second image, titled "Exploration lanes, unofficial", drawn from receipts in
`docs/eval/public-lanes/`, with a 95% Wilson interval beside each score. The
README gains a "Results at a glance" section above the generated proof-release
block that shows the certified board and the exploration board separately.

**Commit**: `25437fa`. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/proofBoard.test.ts`, `node scripts/proof-board.mjs --check`

**Touches**: `CHANGELOG/qa/public-lane-finqa.md`

## 2026-11-29 — Render a results board from the proof release receipt

Add a script that draws one row per benchmark lane from
`docs/release/noderoom-proof-release.json` in light and dark. A bar appears only
where the scale is definitional, a proxy judge is labelled as not official, and
nothing is summed across lanes. The images are not yet referenced from the README.

**Commit**: `f80427c`, fixed by `0b74d3b`. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/proofBoard.test.ts`, `node scripts/proof-board.mjs --check`
