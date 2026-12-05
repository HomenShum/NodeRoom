# SpreadsheetBench agent bridge (src/eval/spreadsheetBenchNodeAgentBridge.ts)

## 2026-12-04 — Refuse a create on a filled cell as a duplicate, not a conflict

When an agent in a SpreadsheetBench run asked to create a cell that already held
a value, the bridge answered with a version conflict. Re-reading the version and
retrying gave the same conflict again (expected 1, actual 1), so no retry could
clear it. A cell the agent had cleared could never be created again either,
because clearing keeps its version number and the old rule refused any create
on a cell whose version was not 0. The bridge now follows the room engine
adapter: a create on a cell that holds a value is answered
`{ ok: false, error: "duplicate" }` and leaves the cell alone, and a create on
an empty cell is written without a version check because there is nothing to
overwrite. Edits and deletes keep their version check. The batch write tool
checks every version before it writes, so its first attempt still gets a
conflict it can act on; its retry at the version read back now gets the
duplicate answer.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/spreadsheetBenchNodeAgentBridge.test.ts` ("refuses a create
on a filled cell as a duplicate, so retrying at the re-read version cannot
loop", "creates a cell again after the agent cleared it, without a version
conflict"; both fail on the code before this change), and "still creates a
cell nobody has written, at version 0", which passes before and after.
