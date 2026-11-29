/**
 * Chat-first layout (`?layout=chat` or the switch in Room controls).
 *
 * Persona: an analyst who came to ask the room's agent a question. In the default workspace they
 * meet a binder, a tab strip, a tour dock and a status rail before they find the composer. In the
 * chat layout the conversation is the page; the binder and the work surface open only when asked.
 *
 * Memory mode, no backend, no keys. The default layout must stay exactly as it was: the UI contract
 * and most other specs are written against it.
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
    await expect(page.getByTestId("chat-layout-toggles").locator("button"), "two toggles: navigation and the detail surface").toHaveCount(2);
    await expectNoHorizontalOverflow(page, "chat layout");
  });

  test("leaves the default workspace untouched when nobody asks for it", async ({ page }) => {
    await openRoom(page);

    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "workspace");
    for (const testId of ["left-rail", "artifact-panel", "copilot-panel", "shell-bottom"]) {
      await expect(page.getByTestId(testId)).toBeVisible();
    }
    await expect(page.getByTestId("chat-layout-toggles")).toHaveCount(0);
    await expect(page.locator(".r-top .r-toggle-group"), "wide default bar still carries no panel toggles").toHaveCount(0);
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

  test("the choice is remembered, and the switch in Room controls turns it back off", async ({ page }) => {
    await openRoom(page);
    await page.getByTestId("room-settings-btn").click();
    await page.getByTestId("chat-layout-switch").click();
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "chat");
    await expect(page.getByTestId("left-rail")).toBeHidden();

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("copilot-panel")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".r-app"), "remembered across a reload without the URL parameter").toHaveAttribute("data-layout", "chat");

    await page.getByTestId("room-settings-btn").click();
    await page.getByTestId("chat-layout-switch").click();
    await expect(page.locator(".r-app")).toHaveAttribute("data-layout", "workspace");
    for (const testId of ["left-rail", "artifact-panel", "shell-bottom"]) {
      await expect(page.getByTestId(testId), `${testId} returns with the workspace`).toBeVisible();
    }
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
  });
});
