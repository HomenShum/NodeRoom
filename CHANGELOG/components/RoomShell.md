# RoomShell

## 2026-12-04 — One id function for both capture paths, and corrections after an independent check

Both capture paths now call `newWallNoteId` (exported from `panels/Artifact.tsx`), so the
20,000-capture test pins the wall's Capture button too; before, that button copied the id
expression and no test covered it. The button builds the id inside its `try` again, so a
failure still shows in the wall's error line instead of disappearing.

Corrected wording from the entry below: "the engine refuses a create against an id that
exists" holds for a capture, which is a version-0 create, in both engines. When this was
written, the live Convex engine accepted a create sent at an existing element's current
version and overwrote it. That is older than this change; pull request #276 refuses such a
create as `duplicate` (see `server/convex-artifacts-write-path.md` once it lands).

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/captureThought.test.ts` ("keeps ids apart when thousands of captures share one millisecond")

**Touches**: `qa/benchmark-timeout-budgets.md`

## 2026-12-04 — Stop wall captures made in the same millisecond from sharing an id

A wall capture's id ended in 4 random base-36 characters. Captures made in the
same millisecond could draw the same id, and the engine refuses a create against
an id that exists, so the second thought never landed. The id now ends in 12 hex
characters of a UUID, in the palette action and in the wall's own Capture button.
With the clock held still, 20,000 captures lost 112 to 136 notes before (three
runs) and none after.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `tests/captureThought.test.ts` ("keeps ids apart when thousands of captures share one millisecond")

**Touches**: `qa/benchmark-timeout-budgets.md`

## 2026-11-29 — Move the binder toggle to the left edge and offer a third suggestion chip

In the chat-first layout the binder toggle now sits at the left edge of the top
bar, beside the panel it opens. That leaves three controls on the right (work
surface, people, room controls), the count the reference set shows. The composer
lists up to three suggestion chips: the prompts for what is open, then the
general ones not already listed. The chat-first score receipt is re-captured at
5 of 5 (it was 3 of 5 earlier the same day).

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `e2e/chat-layout.spec.ts`, `design-dna/score-receipts/score-chat-first-layout-2026-11-29.json`, `evidence/chat-first-layout/`

**Touches**: `src/ui/Chat.tsx`

## 2026-11-29 — Give the conversation 28% beside the work surface, and orient a first visit

Two changes to the chat-first layout, both measured against the Mobbin reference
set in `design-dna/`:

- Beside an open work surface the conversation was 350px of 1440 (24%). The
  references give it 26 to 28%. The width meant to do that was an inline style
  that an older `!important` panel rule overrode, so it never applied. The rule
  now lives in `styles.css`; measured 403px (28%).
- A first visit in the chat layout got no orientation, because the walkthrough
  dock belongs to the full workspace. It now gets one dismissible line saying
  where files and the work surface are, with a button that starts the tour.

Scored against five cited reference facts: 3 of 5. The two misses are recorded,
not fixed: two suggestion chips where the references show three to five, and
five header controls where they show two or three.

**Commit**: this commit. **Author**: Claude Code session for Homen Shum.

**Evidence**: `e2e/chat-layout.spec.ts`, `design-dna/score-receipts/score-chat-first-layout-2026-11-29.json`, `evidence/chat-first-layout/`

**Touches**: `CHANGELOG/qa/chat-native-reference-set.md`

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
