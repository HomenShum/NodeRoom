# NodeRoom · unified chat-first UI

## Decision
**Chat is the page. Work is a destination. Evidence is a composer action.** The default room must not open a sheet, binder, or analytics rail. Keep one chat instance mounted even when a phone-width work view temporarily takes the screen.

## Reference audit
| Product / primary reference | What we take | What we don't take |
| --- | --- | --- |
| [T3 Chat](https://t3.chat/) and [T3 Code composer docs](https://t3.codes/docs/composer) | Thread-centered page; deliberate model choice and compact actions in the composer. | No new provider picker when local demo mode has no provider connection. Existing live model picker stays and isn't claimed as signed-in QA. |
| [ChatGPT Canvas](https://openai.com/index/introducing-canvas/) | Open the work surface alongside the conversation on request. | Do not make the canvas steal default focus or the majority of the desktop split. |
| [Claude Artifacts](https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them) | Give a finished document a readable title and a real view. | No new artifact schema in this UI pass; keep NodeRoom source/revision handling. |
| [assistant-ui Composer](https://www.assistant-ui.com/docs/primitives/composer) | One composer; visible capability-aware attach/send/stop behavior; keyboard-safe controls. | No runtime rewrite; existing NodeRoom composer owns that state. |
| [NodeRoom TraceFlow](https://github.com/HomenShum/NodeRoom/blob/35d21902ebce11abca5b25a4268bed2040fc5e1e/src/ui/panels/TraceFlow.tsx) | Keep provenance discoverable outside the default thread. Use stage/receipt types for a future real module flow. | No dashboard or animated progress on initial render; this patch is not the Module 1 state adapter. |

## Interaction contract
- **Desktop:** conversation is centered and readable; own messages form compact bubbles, agent and other participants keep attribution. Show binder or work only on demand. With work open, chat remains the larger pane; the composer remains usable.
- **Phone-width web room:** starts on the same chat. Work can temporarily take the full pane, and the header returns to chat. The composer remains mounted and its unsent draft survives. This patch does not replace the separate native-style mobile shell.
- **Composer:** keep existing attachment, model (when backed by a runtime), and send/stop. Keep existing room Context in the same toolbar. The opt-in local Evidence inspector was tested separately and is not included in production.
- **Workspace preference:** explicit workspace remains available. Explicit Focus Mode can follow work. The test browser's implicit Focus Mode default cannot force artifacts open on entry to chat. This was the cause of the work-first desktop recording even when the shell was already in chat layout.

## Implementation / proof
- RoomShell + shellLayout + responsive styles own the room layout, not the retrieval service.
- The existing chat component keeps thread and composer state. Release uses the existing hosted room context tool.
- Update responsive assertions in the existing chat-layout suite for default chat, the on-demand work surface, and retained draft.
- The local proof companion had a separate SQLite service. The production candidate intentionally excludes it.
