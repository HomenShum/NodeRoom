import { describe, expect, it } from "vitest";
import { SHELL_LAYOUT_PREF_KEY, initialPanels, persistShellLayout, readShellLayout } from "../src/ui/shellLayout";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), data };
}

// Persona: a first-time visitor who never chose (they get the chat layout), a returning analyst who
// switched back to the full workspace last week, and a teammate who opens a shared `?layout=...` link.
// The default changed from "workspace" to "chat" on 2026-11-29 (owner decision: open chat-first).
// Expectations that were "workspace" only because it was the default are marked `was "workspace"`.
describe("room shell layout preference", () => {
  it("defaults to the chat layout for someone who never chose", () => {
    expect(readShellLayout("?mode=memory", memoryStorage())).toBe("chat"); // was "workspace"
    expect(readShellLayout("", memoryStorage())).toBe("chat");
  });

  it("remembers a choice across visits", () => {
    const storage = memoryStorage();
    persistShellLayout("chat", storage);
    expect(storage.data.get(SHELL_LAYOUT_PREF_KEY)).toBe("chat");
    expect(readShellLayout("", storage)).toBe("chat");
    // "chat" is also the default now, so the non-default choice is what proves storage is read.
    persistShellLayout("workspace", storage);
    expect(storage.data.get(SHELL_LAYOUT_PREF_KEY)).toBe("workspace");
    expect(readShellLayout("", storage)).toBe("workspace");
  });

  it("lets a link override what the browser remembers, in both directions", () => {
    expect(readShellLayout("?layout=chat", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "workspace" }))).toBe("chat");
    expect(readShellLayout("?layout=workspace", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "chat" }))).toBe("workspace");
  });

  it("ignores values it does not know, from a link or from storage", () => {
    expect(readShellLayout("?layout=zen", memoryStorage())).toBe("chat"); // was "workspace": unknown link value, nothing stored, so the default
    expect(readShellLayout("?layout=<script>", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "chat" }))).toBe("chat");
    // An unknown link value falls through to what is stored, not straight to the default.
    expect(readShellLayout("?layout=zen", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "workspace" }))).toBe("workspace");
    expect(readShellLayout("", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "{\"chat\":true}" }))).toBe("chat"); // was "workspace": unreadable stored value, so the default
    expect(readShellLayout("", memoryStorage({ [SHELL_LAYOUT_PREF_KEY]: "{\"workspace\":true}" }))).toBe("chat");
  });

  it("falls back to the default chat layout when storage is blocked, and a link still wins", () => {
    const blocked = { getItem: () => { throw new Error("SecurityError"); }, setItem: () => { throw new Error("SecurityError"); } };
    expect(readShellLayout("", blocked)).toBe("chat"); // was "workspace"
    expect(readShellLayout("?layout=workspace", blocked)).toBe("workspace");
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
