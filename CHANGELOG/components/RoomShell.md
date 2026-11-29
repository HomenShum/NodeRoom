# RoomShell

## 2026-11-29 — Open rooms chat-first by default

Make the chat-first layout the default above 980px: a room with no `layout` link
parameter and no stored choice now opens on the conversation. The full workspace
is one switch away ("Chat-first layout" in Room controls) or `?layout=workspace`,
and either choice is remembered per browser. Specs and the UI contract that
describe the full workspace now pin `layout=workspace` explicitly.

One defect surfaced and is fixed: in a lending room the fixed proof bar covered
Send, attach and voice once the status rail it used to float over was hidden. The
chat layout now ends its panels above the bar.

Known gaps: the first-run walkthrough dock does not appear in the chat layout,
and the lending bar's "Approve the sequential review proposal" has no direct
route there (Binder, then Review queue).

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `e2e/chat-layout.spec.ts`, `e2e/smb-lending-golden-slice.spec.ts`, `tests/shellLayout.test.ts`

**Touches**: `docs/design/UI_CONTRACT.md`, `src/design/uiContract.ts`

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
