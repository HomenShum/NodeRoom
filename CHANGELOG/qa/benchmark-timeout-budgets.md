# Benchmark timeout budgets

## 2026-12-04 — Give the Docker probe test the time its own probe allows

`tests/dockerSandboxProbe.test.ts` ran under Vitest's default 5,000 ms while the
probe it calls allows each of its three docker commands 30,000 ms. On a CI
runner with Docker installed the container step really runs, and the test timed
out once on 2026-12-04. The test now has 95,000 ms. Its assertions are unchanged.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/dockerSandboxProbe.test.ts`

**Touches**: `components/RoomShell.md`

## 2026-07-30 — Budget measured full-matrix scenarios

Give the 5,416-attempt ProofLoop planner and 321-candidate SpreadsheetBench V2
projection scenarios workload-specific Vitest budgets. Their assertions and
runtime behavior stay unchanged while the full two-worker production gate no
longer reports contention-driven false negatives.

**Commit**: `0973e699`. **Author**: Codex.

**Evidence**: `.tmp/nodekit-v2-gates.log` (384 test files, 2,706 tests, 29
product-memory journeys, final dist security gate).
