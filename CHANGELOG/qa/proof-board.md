# Proof board (scripts/proof-board.mjs)

## 2026-12-04 — Add the FinMR panel to the FinAuditing image

The FinAuditing image gains a third panel for FinMR: a no-model control, the
no-filing control and the agent with the whole filing. Under it the image says
that in 128 of 332 cases no fact of the item asked about carries the reference
value in what the agent is shown,
that the agent answered zero in all of them (drawn only while the receipt
checks say so), and that no judge model was called. The footer no longer says
FinMR was not run. The root README's paragraph and alt text follow.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/proofBoard.test.ts`, `node scripts/proof-board.mjs --check`, `docs/release/media/finauditing-controls-{light,dark}.svg`

## 2026-12-02 — Add a FinAuditing image that draws controls beside agent runs

Add a third exploration image, drawn from the receipts and the dataset audit in
`docs/eval/public-lanes/finauditing/`. Each task is a panel; control rows (no
filing, or no model at all) are grey and agent rows are in colour, so a reader
sees at a glance when a control scores as high as the agent. The sentence under
each panel is built from the receipts, and the FinRE sentence only says the
rule wins if it does. No motion. The existing images are unchanged.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/proofBoard.test.ts`, `node scripts/proof-board.mjs --check`

## 2026-11-29 — Mark the lanes that scored a baseline, not an agent run

The board showed FinAuditing, MBABench and Finch as plain "official scorer"
rows. Their own output manifests under `docs/eval/proofloop-official-outputs/`
say the scored outputs were a baseline with no agent. The board now reads that
through each score receipt and marks the three rows, the subtitle and the
footer. The README sentence under the board says the same.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/proofBoard.test.ts`, `node scripts/proof-board.mjs --check`

## 2026-11-29 — Add a case gallery for each exploration lane

Draw one image per exploration receipt: a cell for every case in the run, then
every missed case in full with its question, the reference answer and what the
agent said, both in the same unit. Nothing is picked by hand. The README shows
the FinQA gallery under the exploration board. The certified lanes have no
gallery: their per-task files are not kept in this repository.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/proofBoard.test.ts`, `node scripts/proof-board.mjs --check`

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
