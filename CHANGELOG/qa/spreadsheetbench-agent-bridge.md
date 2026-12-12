# SpreadsheetBench agent bridge (src/eval/spreadsheetBenchNodeAgentBridge.ts)

## 2026-12-09 — Refuse a value written to a merged cell that is not the range's top-left

When an agent in a SpreadsheetBench run set a value in a merged range through a
cell other than its top-left (I1 in a merged H1:I1), the bridge reported the
write as done, verified and counted, but the emitted workbook did not hold the
value: ExcelJS put it in H1 in memory, while the bridge recorded and patched
I1, which merge-aware readers (ExcelJS, and openpyxl in the official evaluator)
ignore. The bridge now refuses any write that would change the value of such a
cell, with `{ ok: false, error: "merged_cell_not_top_left: ..." }` naming the
top-left cell to write instead, and leaves the workbook untouched. A write that
only formats such a cell still applies, because formatting stays with each cell.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/spreadsheetBenchNodeAgentBridge.test.ts`: "refuses a set /
create / formatted set on a merged cell that is not the range's top-left, so no
receipt claims a value the file lacks" fail on the code before this change (the
write returned `ok: true` and the receipt said `completed`, one changed cell,
`passed`, while the emitted H1 and I1 read empty). They also fail if the bridge
leaves the refused value or formatting in memory. "still formats a merged cell
that is not the range's top-left when its value stays the same" fails if every
write to such a cell is refused.
