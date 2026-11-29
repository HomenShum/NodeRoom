import { describe, expect, it } from "vitest";
import { SHELL_LAYOUT_PREF_KEY, initialPanels, persistShellLayout, readShellLayout } from "../src/ui/shellLayout";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), data };
}

// Persona: a returning analyst who switched to the chat layout last week, a teammate who opens a
// shared `?layout=chat` link, and everyone else, who must keep getting the workspace they know.
describe("room shell layout preference", () => {
  it("defaults to the workspace for someone who never chose", () => {
    expect(readShellLayout("?mode=memory", memoryStorage())).toBe("workspace");
  });

  it("remembers a choice across visits", () => {
    const storage = memoryStorage();
    persistShellLayout("chat", storage);
    expect(storage.data.get(SHELL_LAYOUT_PREF_KEY)).toBe("chat");
    expect(readShellLayout("", storage)).toBe("chat");
  });

  it("lets a link override what the browser remembers, in both directions", () => {
    expect(readShellLayout("?layout=chat", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "workspace" }))).toBe("chat");
    expect(readShellLayout("?layout=workspace", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "chat" }))).toBe("workspace");
  });

  it("ignores values it does not know, from a link or from storage", () => {
    expect(readShellLayout("?layout=zen", memoryStorage())).toBe("workspace");
    expect(readShellLayout("?layout=<script>", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "chat" }))).toBe("chat");
    expect(readShellLayout("", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "{\"chat\":true}" }))).toBe("workspace");
  });

  it("falls back to the workspace when storage is blocked", () => {
    const blocked = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("SecurityError"); } };
    expect(readShellLayout("", blocked)).toBe("workspace");
    expect(() => persistShellLayout("chat", blocked)).not.toThrow();
  });

  it("opens the chat layout on the conversation alone, and leaves every other case as it was", () => {
    expect(initialPanels("chat", { isCompact: false, isMid: false })).toEqual({ left: false, stage: false, copilot: true });
    expect(initialPanels("chat", { isCompact: false, isMid: true })).toEqual({ left: false, stage: false, copilot: true });
    // The pre-existing rule, unchanged: wide shows all three, the mid band floats the binder, compact is single-pane.
    expect(initialPanels("workspace", { isCompact: false, isMid: false })).toEqual({ left: true, stage: true, copilot: true });
    expect(initialPanels("workspace", { isCompact: false, isMid: true })).toEqual({ left: false, stage: true, copilot: true });
    expect(initialPanels("workspace", { isCompact: true, isMid: false })).toEqual({ left: false, stage: true, copilot: false });
    expect(initialPanels("chat", { isCompact: true, isMid: false })).toEqual(initialPanels("workspace", { isCompact: true, isMid: false }));
  });
});
