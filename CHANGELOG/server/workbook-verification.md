# Workbook verification

## 2026-12-09 — Fail post-write verification for a cell the workbook would save as JSON text

An agent asked to put 42 in a spreadsheet cell can hand the write tool an object
instead of the plain value: a blank-with-format payload nested inside another
(`{ value: { value: null, numFmt } }`), a bare object such as `{ amount: 42 }`, or
a payload wrapped twice. The cell then holds that object, and the exported
workbook saves it as JSON text such as `{"value":42}`. Post-write verification
read through it anyway: it unwrapped the stored payload a second time
(`unwrapCellValue` in `verifyWorkbookValues`) and compared the inner 42 or null
with what the agent asked for, so it reported passed. On `main`, the
SpreadsheetBench bridge then marked all four scripted cases completed with
`finalVerificationStatus: "passed"` and JSON text in the output cell.

Now verification judges what is left after unwrapping the stored payload once:
an object that is not a formula, rich text, hyperlink or error (the rule ExcelJS
uses to decide what it saves as JSON, `isJsonTextCellValue`) fails with
`json_text_value` and is reported as that object. The bridge also reads such a
cell back inside a payload (`roomCellValue`, `roomCellScalar`), so `{ value: 42 }`
or `{ result: 42 }` in a cell can no longer pass as a payload around 42. Scalar,
date, formula, rich-text, hyperlink and error cells verify as before. The
production `write_locked_cell_result` tool does wrap a payload-shaped value a
second time (it stores `{ value: { value: "+24%" }, status, evidence }`); that
write is unchanged here, but verifying it now fails instead of passing.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/spreadsheetBenchNodeAgentBridge.test.ts` (four bridge
scenarios: verification passes exactly when the saved cell is not JSON text) and
`tests/verifyWorkbookJsonTextValue.test.ts` (the ExcelJS type table, and
`write_locked_cell_result` followed by `verify_workbook` in an in-memory room).
All six fail on `main`.
