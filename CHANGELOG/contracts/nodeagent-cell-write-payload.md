# NodeAgent cell write payload (src/nodeagent/skills/spreadsheet/cellMutator.ts)

## 2026-12-04 — Keep a null value blank when a write also sets formatting

When an agent wrote a blank cell together with a number format or font color
(`{ value: null, numFmt }`), the write tools stored an empty string instead of
null. Post-write verification reads null as "expected blank", so it flagged the
agent's correct write as `value_mismatch` and asked for a repair. The same write
in the nested form (`value: { value: null, numFmt }`) was worse: the payload
itself was stored, so the output workbook held its JSON as text while
verification passed. A null value now stays null; formula results keep their
own empty-string fallback.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/spreadsheetBenchNodeAgentBridge.test.ts`: "formats a blank
input cell and keeps it blank through verification" (single-cell and batch
tools, flat and nested value) and `tests/managedWriteAliases.test.ts`: "sends a
blanked, formatted cell to the room as null" fail on the code before this
change. "keeps a nested value, or its result, when a write also sets
formatting" passes before and after; it pins the nested values this change
must not alter.
