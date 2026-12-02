# Temporal diligence reference (examples/temporal-diligence-reference)

## 2026-11-29 — Land the keyless L0/L1/L2 reference on the frame runner

Add a fixture-only example that answers "what changed since our August
liquidity-covenant decision?" through `runReasoningFrame`, refuses the answer
unless the observed tool outputs match a fresh read of the source of record, and
refuses any request the room's intake classifies as mutating. No ticket, task
board, room chat or real model is involved; the example's README lists the limits.

**Commit**: `fb6c9c7`, fixed by `0b74d3b`. **Author**: Claude Code session for Homen Shum, from a ChatGPT session's draft.

**Evidence**: `tests/temporalDiligenceReference.test.ts`, `examples/temporal-diligence-reference/reference-core.test.mjs`
