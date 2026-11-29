# RoomShell

## 2026-11-29 — Add an opt-in chat-first layout

Add a second arrangement of the desktop room: the conversation is the one centred
column, and the binder and work surface open only when asked. Turn it on with
`?layout=chat` or the "Chat-first layout" switch in Room controls. The default
three-panel workspace is unchanged. On the sample room at 1440x900 the first
screen goes from 75 shown controls to 16 and the composer from 311px to 781px.

**Commit**: `96afe10`, fixed by `0b74d3b`. **Author**: Claude Code session for Homen Shum.

**Evidence**: `e2e/chat-layout.spec.ts`, `tests/shellLayout.test.ts`

**Touches**: `CHANGELOG/qa/chat-native-reference-set.md`

## 2026-07-30 — Move usage out of the passive status strip

Remove the always-visible credit chip from the workspace footer and expose the
same honest enforced/demo balance under the top-right room controls. This
keeps operational usage reachable while preserving the footer for passive
room and agent state.

**Evidence**: `e2e/credit-load.spec.ts`
