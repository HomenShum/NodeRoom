# SpreadsheetBench agent bridge (src/eval/spreadsheetBenchNodeAgentBridge.ts)

## 2026-12-04 — Refuse a create on a filled cell as a duplicate, not a conflict

When an agent in a SpreadsheetBench run asked to create a cell that already held
a value, the bridge answered with a version conflict. Re-reading the version and
retrying gave the same conflict again (expected 1, actual 1), so no retry could
clear it. A cell the agent had cleared could not be created again either:
clearing does not reset a cell's version to 0 (it went from 1 to 2), and the old
rule refused any create on a cell whose version was not 0, even at the version
read back (expected 2, actual 2). The bridge now answers a create on a cell that
holds a value with `{ ok: false, error: "duplicate" }`, the answer the in-memory
room adapter gives, and leaves the cell alone. A create on an empty cell still
needs the version the agent read, like every other write, so a cleared cell is
created again after one re-read, through either write tool. Edits and deletes
are unchanged.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/spreadsheetBenchNodeAgentBridge.test.ts`: "refuses a create
on a filled cell as a duplicate, so retrying at the re-read version cannot
loop" and "creates a cell again after the agent cleared it, once it re-reads the
version" (run for both write tools) fail on the code before this change;
"creates a cell nobody has written only at version 0, and refuses a second
create even when it holds 0" fails on it at the second create. "keeps versions
per cell and decides filled by value while an agent lays out new cells" fails on
it at the repeated creates; it also fails if the bridge takes a cell's version from
other cells, or counts an empty string or `false` as an empty cell.
