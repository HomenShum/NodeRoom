# HMDA underwriting executor

## 2026-12-04 — Recover from a refused create the same way as from a conflict

If the job's first read of Sheet 1 missed a cell that someone created afterwards,
its create for that cell is now refused as `duplicate` rather than overwriting
it. The executor re-reads the sheet and writes the cell as an edit, as it already
did for a version conflict, instead of stopping with `hmda_write_failed`.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/hmdaUnderwritingExecutor.test.ts` ("recovers when its create meets a cell someone created after its snapshot")

**Touches**: `server/convex-artifacts-write-path.md`
