/**
 * Chat-first layout: the default above 980px, also reachable with `?layout=chat`.
 *
 * Persona: an analyst who came to ask the room's agent a question. In the full workspace they
 * meet a binder, a tab strip, a tour dock and a status rail before they find the composer. In the
 * chat layout the conversation is the page; the binder and the work surface open only when asked.
 *
 * Memory mode, no backend, no keys. The full workspace must stay exactly as it was behind
 * `?layout=workspace` or the Room controls switch: the UI contract and most other specs pin it.
 */
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

// Focus Mode is forced ON under webdriver (src/ui/focusMode.ts), and Focus Mode opens the artifact
// the agent last worked on. These layout scenarios pin it off so that what opens the work surface is
// the reader's own action; one scenario below turns it on to cover the two features together.
const ROOM = "/?mode=memory&surface=desktop&demo=1&name=Homen&focusMode=0";

async function openRoom(page: Page, extraQuery = "", room = ROOM): Promise<void> {
  await page.addInitScript(() => {
    try { localStorage.setItem("noderoom:tour:v1", "done"); } catch { /* ignore */ }
  });
  await page.goto(`${room}${extraQuery}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".r-app")).toBeVisible({ timeout: 30_000 });
}

async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(scrollWidth, `${label}: no horizontal overflow`).toBeLessThanOrEqual(innerWidth + 1);
}

test.describe("chat-first layout", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("opens on the conversation alone: one centred column, composer ready, no side chrome", async ({ page }) => {
    await openRoom(page, "&layout=chat");

    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "chat");
    const chat = page.getByTestId("copilot-panel");
    const box = (await chat.boundingBox())!;
    expect(box.width, "conversation is a reading column, not a rail").toBeGreaterThanOrEqual(600);
    expect(box.width).toBeLessThanOrEqual(821);
    expect(Math.abs(box.x + box.width / 2 - 720), "conversation is centred in the viewport").toBeLessThanOrEqual(8);

    const composer = page.getByTestId("chat-composer");
    await expect(composer).toBeVisible();
    expect((await composer.boundingBox())!.width, "composer spans the column").toBeGreaterThanOrEqual(560);

    for (const testId of ["left-rail", "artifact-panel", "shell-bottom", "walkthrough-dock", "live-graph-rail-toggle"]) {
      await expect(page.getByTestId(testId), `${testId} rests until asked for`).toBeHidden();
    }
    // Was one group of two on the right. Navigation now sits at the left edge, beside the panel
    // it opens, which leaves three controls on the right of the bar.
    await expect(page.getByTestId("chat-layout-toggles").locator("button"), "the detail-surface toggle stays on the right").toHaveCount(1);
    const binderToggle = (await page.getByTestId("chat-binder-toggle").boundingBox())!;
    expect(binderToggle.x, "the binder toggle sits at the left edge of the bar").toBeLessThan(80);
    const rightControls = await page.locator(".r-top").locator("button").evaluateAll((buttons) => buttons.filter((b) => b.getBoundingClientRect().left > window.innerWidth / 2 && b.getClientRects().length > 0).map((b) => b.getAttribute("aria-label")));
    expect(rightControls, "three controls on the right of the bar: work surface, people, room controls").toHaveLength(3);
    await expect(page.locator(".r-composer-suggestions button"), "three suggestion chips under the composer").toHaveCount(3);
    await expectNoHorizontalOverflow(page, "chat layout");
  });

  test("is the default: a first-time visitor with no link parameter and no stored choice lands on the conversation", async ({ page }) => {
    // No openRoom() here: that helper marks the tour as seen. A first visit has no flags at all.
    await page.goto(ROOM, { waitUntil: "domcontentloaded" });
    await expect(page.locator(".r-app")).toBeVisible({ timeout: 30_000 });

    expect(await page.evaluate(() => [localStorage.getItem("noderoom:shellLayout:v1"), localStorage.getItem("noderoom:tour:v1")]), "nothing was chosen or seen beforehand").toEqual([null, null]);
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "chat");
    await expect(page.getByTestId("chat-composer"), "the composer is usable straight away").toBeVisible();
    for (const testId of ["left-rail", "artifact-panel", "shell-bottom", "walkthrough-dock", "guided-tour"]) {
      await expect(page.getByTestId(testId), `${testId} does not greet a first visit`).toBeHidden();
    }
    await expect(page.getByTestId("chat-layout-toggles").locator("button")).toHaveCount(1); // was 2: the binder toggle moved to the left edge
    await expect(page.getByTestId("chat-binder-toggle")).toBeVisible();
  });

  // Persona: someone opening a room for the first time. The walkthrough dock does not exist in the
  // chat layout, so without this line they are never told that files and the work surface exist.
  test("a first visit gets one dismissible line of orientation, and it never comes back once dismissed", async ({ page }) => {
    await page.goto(ROOM, { waitUntil: "domcontentloaded" });
    const hint = page.getByTestId("chat-first-hint");
    await expect(hint).toBeVisible({ timeout: 30_000 });
    await expect(hint).toContainText("Files open from the button at the top left, the work surface from the top right");

    // It sits in the conversation's column and does not cover the composer or the thread.
    const hintBox = (await hint.boundingBox())!;
    const chatBox = (await page.getByTestId("copilot-panel").boundingBox())!;
    expect(hintBox.y + hintBox.height, "the hint ends above the conversation panel").toBeLessThanOrEqual(chatBox.y + 1);
    expect(Math.abs(hintBox.x - chatBox.x), "the hint shares the conversation's left edge").toBeLessThanOrEqual(2);
    await page.getByTestId("chat-composer").fill("Is the hint in my way?");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByRole("log").getByText("Is the hint in my way?"), "a message can be sent with the hint still showing").toBeVisible();
    await expectNoHorizontalOverflow(page, "first visit with the hint");

    await page.getByTestId("chat-first-hint-dismiss").click();
    await expect(hint).toHaveCount(0);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("chat-composer")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("chat-first-hint"), "dismissed once, gone on the next visit").toHaveCount(0);
  });

  test("the first-visit line offers the tour, which opens the full set of panels", async ({ page }) => {
    await page.goto(ROOM, { waitUntil: "domcontentloaded" });
    await page.getByTestId("chat-first-hint").getByRole("button", { name: "Show me around" }).click();
    await expect(page.getByTestId("chat-first-hint")).toHaveCount(0);
    await expect(page.getByTestId("guided-tour")).toBeVisible();
    for (const testId of ["left-rail", "artifact-panel", "copilot-panel"]) {
      await expect(page.getByTestId(testId), `${testId} is open for the tour to point at`).toBeVisible();
    }
  });

  test("a returning visitor and the full workspace never see the first-visit line", async ({ page }) => {
    await openRoom(page); // openRoom marks the tour as seen, as a returning visitor's browser would
    await expect(page.getByTestId("chat-composer")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("chat-first-hint")).toHaveCount(0);
  });

  test("leaves the full workspace untouched behind ?layout=workspace", async ({ page }) => {
    await openRoom(page, "&layout=workspace");

    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "workspace");
    for (const testId of ["left-rail", "artifact-panel", "copilot-panel", "shell-bottom"]) {
      await expect(page.getByTestId(testId)).toBeVisible();
    }
    await expect(page.getByTestId("chat-layout-toggles")).toHaveCount(0);
    await expect(page.locator(".r-top .r-toggle-group"), "wide workspace bar still carries no panel toggles").toHaveCount(0);
  });

  test("opens the work surface beside the conversation, conversation first in reading order", async ({ page }) => {
    await openRoom(page, "&layout=chat");
    await page.getByRole("button", { name: "Toggle Work Surface panel" }).click();

    const chat = page.getByTestId("copilot-panel");
    const work = page.getByTestId("artifact-panel");
    await expect(work).toBeVisible();
    const chatBox = (await chat.boundingBox())!;
    const workBox = (await work.boundingBox())!;
    expect(chatBox.x, "conversation sits left of the work surface").toBeLessThan(workBox.x);
    expect(workBox.width, "the work surface gets the larger share").toBeGreaterThan(chatBox.width);
    // The reference set (design-dna rule 8) puts the conversation at 26-28% beside a canvas. Until
    // 2026-11-29 an older !important panel rule held it at 350px (24%) and no assertion noticed.
    const share = chatBox.width / 1440;
    expect(share, `conversation keeps about 28% beside the work surface (was 24%), got ${(share * 100).toFixed(1)}%`).toBeGreaterThanOrEqual(0.26);
    expect(share).toBeLessThanOrEqual(0.3);
    const order = await page.locator(".r-workspace > [data-testid]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-testid")));
    expect(order, "DOM order matches what is on screen").toEqual(["copilot-panel", "work-surface"]);
    await expect(page.getByTestId("chat-composer"), "composer stays available beside the artifact").toBeVisible();
    await expectNoHorizontalOverflow(page, "chat layout with work surface");

    await page.getByRole("button", { name: "Toggle Work Surface panel" }).click();
    await expect(work, "the same toggle closes it again").toBeHidden();
  });

  test("the binder is navigation: it opens alone, and picking a file opens the work surface", async ({ page }) => {
    await openRoom(page, "&layout=chat");
    await page.getByRole("button", { name: "Toggle Room Binder panel" }).click();

    const binder = page.getByTestId("left-rail");
    await expect(binder).toBeVisible();
    await expect(page.getByTestId("artifact-panel"), "opening the binder does not drag the work surface open").toBeHidden();

    await binder.getByText("Company research").first().click();
    await expect(page.getByTestId("artifact-panel"), "choosing a file is what opens the work surface").toBeVisible();
    await expectNoHorizontalOverflow(page, "chat layout with binder and work surface");
  });

  test("with Focus Mode on, the agent's latest work opens beside the conversation without being asked", async ({ page }) => {
    await openRoom(page, "&layout=chat", ROOM.replace("focusMode=0", "focusMode=1"));
    const chat = page.getByTestId("copilot-panel");
    const work = page.getByTestId("artifact-panel");
    await expect(work, "Focus Mode follows the agent onto the work surface").toBeVisible();
    expect((await chat.boundingBox())!.x, "and the conversation stays first").toBeLessThan((await work.boundingBox())!.x);
    await expectNoHorizontalOverflow(page, "chat layout with Focus Mode");
  });

  test("a message sent from the chat layout lands in the room", async ({ page }) => {
    await openRoom(page, "&layout=chat");
    const composer = page.getByTestId("chat-composer");
    await composer.fill("Which Q3 variance still needs a source?");
    await composer.press("Enter");
    await expect(page.getByRole("log").getByText("Which Q3 variance still needs a source?")).toBeVisible();
  });

  test("the switch in Room controls turns the default off, and either choice is remembered", async ({ page }) => {
    // Was: started from a workspace default and switched chat on first. The default is chat now, so
    // the same switch is exercised off-then-on, with a reload after each to prove it is remembered.
    await openRoom(page);
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "chat");
    await expect(page.getByTestId("left-rail")).toBeHidden();

    await page.getByTestId("room-settings-btn").click();
    await page.getByTestId("chat-layout-switch").click();
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "workspace");
    for (const testId of ["left-rail", "artifact-panel", "shell-bottom"]) {
      await expect(page.getByTestId(testId), `${testId} returns with the workspace`).toBeVisible();
    }

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("copilot-panel")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".r-app"), "switching off survives a reload without the URL parameter").toHaveAttribute("data-layout", "workspace");
    for (const testId of ["left-rail", "artifact-panel", "shell-bottom"]) {
      await expect(page.getByTestId(testId), `${testId} is still there after the reload`).toBeVisible();
    }

    await page.getByTestId("room-settings-btn").click();
    await page.getByTestId("chat-layout-switch").click();
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "chat");
    await expect(page.getByTestId("left-rail")).toBeHidden();

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("copilot-panel")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".r-app"), "remembered across a reload without the URL parameter").toHaveAttribute("data-layout", "chat");
  });
});

// Each scenario below reproduces a defect an independent review found in the first version.
test.describe("chat-first layout: the conversation can never be lost", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("Room controls offers no way to hide the conversation, and names each control once", async ({ page }) => {
    await openRoom(page, "&layout=chat");
    await page.getByTestId("room-settings-btn").click();
    await expect(page.getByTestId("chat-layout-switch")).toBeVisible();
    await expect(page.getByRole("button", { name: "Toggle Copilot panel" }), "hiding the conversation would leave a blank page").toHaveCount(0);
    await expect(page.getByRole("button", { name: "Toggle Room Binder panel" }), "one binder toggle, not two with the same name").toHaveCount(1);
  });

  test("pressing / focuses the composer without opening the work surface", async ({ page }) => {
    await openRoom(page, "&layout=chat");
    await page.locator("body").press("/");
    await expect(page.getByTestId("chat-composer")).toBeFocused();
    await expect(page.getByTestId("artifact-panel")).toBeHidden();
    expect((await page.getByTestId("copilot-panel").boundingBox())!.width, "the conversation keeps its reading width").toBeGreaterThanOrEqual(600);
  });

  test("switching the layout off wins over a ?layout=chat link on the next reload", async ({ page }) => {
    await openRoom(page, "&layout=chat");
    await page.getByTestId("room-settings-btn").click();
    await page.getByTestId("chat-layout-switch").click();
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "workspace");
    expect(new URL(page.url()).searchParams.has("layout"), "the link parameter is dropped with the switch").toBe(false);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator(".r-app")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "workspace");
  });

  test("a room opened narrow and then widened still shows the conversation", async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 800 });
    await openRoom(page, "&layout=chat");
    await page.setViewportSize({ width: 1440, height: 900 });
    // The shell reads the viewport when it renders; opening Room controls is an ordinary re-render.
    await page.getByTestId("room-settings-btn").click();
    await page.getByTestId("room-settings-btn").click();
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "chat");
    await expect(page.getByTestId("copilot-panel")).toBeVisible();
    await expect(page.getByTestId("chat-composer")).toBeVisible();
  });
});

test.describe("chat-first layout across widths", () => {
  test("at 1100px the binder and the work surface take turns and never cover the composer", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await openRoom(page, "&layout=chat");
    const composerIsReachable = () => page.evaluate(() => {
      const composer = document.querySelector('[data-testid="chat-composer"]')!;
      const box = composer.getBoundingClientRect();
      return [0.1, 0.5, 0.9].every((share) => {
        const hit = document.elementFromPoint(box.left + box.width * share, box.top + box.height / 2);
        return !!hit && !!hit.closest('[data-testid="copilot-panel"]');
      });
    });

    await page.getByRole("button", { name: "Toggle Work Surface panel" }).click();
    await expect(page.getByTestId("artifact-panel")).toBeVisible();
    await page.getByRole("button", { name: "Toggle Room Binder panel" }).click();
    await expect(page.getByTestId("left-rail")).toBeVisible();
    await expect(page.getByTestId("artifact-panel"), "opening the binder closes the work surface at this width").toBeHidden();
    expect(await composerIsReachable(), "binder open: every part of the composer is clickable").toBe(true);

    await page.getByTestId("left-rail").getByText("Company research").first().click();
    await expect(page.getByTestId("artifact-panel")).toBeVisible();
    await expect(page.getByTestId("left-rail"), "picking a file closes the binder at this width").toBeHidden();
    expect(await composerIsReachable(), "work surface open: every part of the composer is clickable").toBe(true);
    await expectNoHorizontalOverflow(page, "chat layout at 1100 after binder and file");
  });

  test("holds at the 1100px band without overflow", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await openRoom(page, "&layout=chat");
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "chat");
    await expectNoHorizontalOverflow(page, "chat layout at 1100");
    await page.getByRole("button", { name: "Toggle Work Surface panel" }).click();
    await expect(page.getByTestId("artifact-panel")).toBeVisible();
    await expectNoHorizontalOverflow(page, "chat layout at 1100 with work surface");
  });

  test("does not apply at 980px or below, where the shell keeps its own single-pane rule", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await openRoom(page, "&layout=chat");
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "workspace");
    await expect(page.getByTestId("chat-layout-toggles")).toHaveCount(0);

    // Same for the default: with no parameter a compact screen still gets its single-pane shell.
    await openRoom(page);
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "workspace");
    await expect(page.getByTestId("chat-layout-toggles")).toHaveCount(0);
    await expect(page.getByTestId("artifact-panel"), "the work surface is the compact pane, as before").toBeVisible();
  });
});
