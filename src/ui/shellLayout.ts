/**
 * Which arrangement the desktop room shell uses.
 *
 * "workspace" is the long-standing three-panel room: binder, work surface, Copilot rail.
 * "chat" puts the conversation in the middle as the one primary column. The binder starts closed
 * and the work surface opens beside the conversation only when someone opens an artifact.
 *
 * The default is "chat": with no `layout` URL parameter and no stored choice, a room above 980px
 * opens on the conversation. The full workspace is reached with `?layout=workspace` (which also
 * makes a shareable link) or by turning off the "Chat-first layout" switch in Room controls; the
 * choice is remembered per browser. The UI contract's stable regions, the guided tour dock and the
 * workspace browser specs are written against "workspace" and pin it explicitly. Screens at 980px
 * or below never use the chat layout (see `initialPanels` and RoomShell's `chatLayout`).
 */
export type ShellLayout = "workspace" | "chat";

export const SHELL_LAYOUT_PREF_KEY = "noderoom:shellLayout:v1";

function parseShellLayout(value: string | null | undefined): ShellLayout | undefined {
  return value === "chat" || value === "workspace" ? value : undefined;
}

export function readShellLayout(
  search: string = typeof window !== "undefined" ? window.location.search : "",
  storage: Pick<Storage, "getItem"> | undefined = typeof window !== "undefined" ? window.localStorage : undefined,
): ShellLayout {
  const forced = parseShellLayout(new URLSearchParams(search).get("layout"));
  if (forced) return forced;
  try {
    return parseShellLayout(storage?.getItem(SHELL_LAYOUT_PREF_KEY)) ?? "chat";
  } catch {
    return "chat"; // storage can be unavailable in privacy-restricted contexts
  }
}

export function persistShellLayout(
  layout: ShellLayout,
  storage: Pick<Storage, "setItem"> | undefined = typeof window !== "undefined" ? window.localStorage : undefined,
): void {
  try { storage?.setItem(SHELL_LAYOUT_PREF_KEY, layout); } catch { /* ignore */ }
}

/** Panels a room opens with in each layout. The chat layout applies above 980px; compact screens keep their own single-pane rule. */
export function initialPanels(layout: ShellLayout, viewport: { isCompact: boolean; isMid: boolean }): { left: boolean; stage: boolean; copilot: boolean } {
  if (layout === "chat" && !viewport.isCompact) return { left: false, stage: false, copilot: true };
  return { left: !viewport.isCompact && !viewport.isMid, stage: true, copilot: !viewport.isCompact };
}
