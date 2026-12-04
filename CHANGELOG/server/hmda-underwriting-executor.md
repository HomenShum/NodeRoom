# HMDA underwriting executor

## 2026-12-04 — Recover from a refused create the same way as from a conflict

If the job's first read of Sheet 1 missed a cell that someone created afterwards,
its create for that cell was refused: as a version conflict by the live room (the
create is sent at version 0) and, when the agent may write without review, as
`duplicate` by the in-memory engine. The live
room now answers `duplicate` as well (see `server/convex-artifacts-write-path.md`).
The executor now treats `duplicate` like a conflict: it re-reads the sheet and
writes the cell as an edit, instead of stopping with `hmda_write_failed`. On the
live room this keeps the recovery it already had; on the in-memory engine the
recovery is new.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/hmdaUnderwritingExecutor.test.ts` ("recovers when its create meets a cell someone created after its snapshot")

**Touches**: `server/convex-artifacts-write-path.md`
