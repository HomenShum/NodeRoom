import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { encodeArtifactRefLine } from "../src/ui/artifactRefs";
import { publicChat } from "./fixtures";

function loopback(value: string | undefined) {
  if (!value) throw new Error("This test requires a disposable local server");
  const url = new URL(value);
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Expected a loopback HTTP origin");
  }
  return url.origin;
}

test.use({ serviceWorkers: "block", viewport: { width: 1440, height: 900 } });

test("an owner's confirmed Draft edit does not undo a later Approved citation click", async ({ page, context, baseURL }) => {
  test.skip(process.env.WORKBOOK_REVIEW_ISOLATED_BACKEND !== "1", "Requires a disposable loopback Convex backend");
  const backend = loopback(process.env.E2E_CONVEX_URL);
  expect(backend).toBe(loopback(process.env.VITE_CONVEX_URL));
  const local = new Set([backend, loopback(baseURL)]);
  await context.route(url => !local.has(url.origin), route => route.abort());

  // Buffer real server replies so the edit confirmation arrives after navigation.
  let pending = false;
  const replies: Array<() => void> = [];
  await context.routeWebSocket(/.*/, socket => {
    if (new URL(socket.url()).origin.replace(/^ws:/, "http:") !== backend) return socket.close();
    socket.connectToServer().onMessage(data => {
      if (pending) replies.push(() => socket.send(data));
      else socket.send(data);
    });
  });
  await page.goto("/?surface=desktop&layout=workspace");
  await page.getByTestId("create-room").click();
  await page.getByTestId("create-display-name").fill("Workbook author");
  await page.getByTestId("create-room-submit").click();
  await expect(page.getByText(/live convex/i)).toBeVisible();
  await expect(page.getByTestId("focus-mode-status")).toHaveAttribute("data-on", "true");

  const binder = page.getByTestId("left-rail");
  if (!(await binder.isVisible())) await page.getByRole("button", { name: "Toggle Room Binder panel" }).click();
  const book = new ExcelJS.Workbook();
  book.addWorksheet("Draft").getCell("F7").value = 177;
  book.addWorksheet("Approved").getCell("F7").value = 189;
  await page.locator(".r-file-input").setInputFiles({
    name: "review.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(await book.xlsx.writeBuffer()),
  });
  const sheet = (name: string) => binder.locator('[data-testid="binder-artifact"][data-artifact-title="review.xlsx / ' + name + '"]').first();
  const approved = sheet("Approved");
  await expect(approved).toBeVisible();
  await expect(binder.locator("button.r-upload")).toHaveAttribute("aria-busy", "false");
  const id = await approved.getAttribute("data-artifact-id");
  expect(id).toBeTruthy();
  const chat = publicChat(page);
  const reference = encodeArtifactRefLine([{ id: id!, kind: "sheet", title: "Approved!F7", elementId: "F7" }]);
  await chat.getByTestId("chat-composer").fill(reference);
  await chat.getByTestId("chat-send").click();
  const chip = chat.locator(".r-msg-ref").filter({ hasText: "Approved" });
  await expect(chip).toBeVisible();
  await sheet("Draft").click();

  const panel = page.getByTestId("artifact-panel");
  const tab = panel.locator('[data-testid="artifact-filetab"][data-active="true"]');
  const grid = panel.locator('table[data-sheet-kind="generic"]');
  const cell = grid.locator('[data-testid="sheet-cell"][data-cell-key="F7"]');
  await expect(tab).toHaveAttribute("title", /\/ Draft\b/);
  await expect(cell.locator(".r-cell-value")).toHaveText("177");
  await cell.locator(".r-cell-value").dblclick();
  await expect(cell.getByTestId("cell-editor")).toBeVisible();
  await cell.getByTestId("cell-editor").fill("178");
  pending = true;
  await cell.getByTestId("cell-editor").press("Enter");
  await expect(cell.locator(".r-cell-value")).toHaveText("178");

  // Below the split-view breakpoint, the chat link replaces the primary sheet.
  await page.setViewportSize({ width: 1180, height: 900 });
  await chip.click();
  await expect(grid).toHaveAttribute("data-artifact-id", id!);
  await expect(cell.locator(".r-cell-value")).toHaveText("189");
  await expect(cell).toHaveAttribute("style", /box-shadow:[^;]*inset/);
  await expect.poll(() => replies.length).toBeGreaterThan(0);
  pending = false;
  for (const deliver of replies.splice(0)) deliver();

  const status = page.getByTestId("status-open");
  await expect(status).toContainText("Workbook author set F7");
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(tab).toHaveAttribute("title", /\/ Approved\b/);
  await expect(grid).toHaveAttribute("data-artifact-id", id!);
  await expect(cell.locator(".r-cell-value")).toHaveText("189");

  // The confirmation stays actionable even though it no longer takes focus.
  await page.setViewportSize({ width: 1440, height: 900 });
  if (await page.locator('.r-app[data-layout="chat"]').isVisible()) {
    await page.getByTestId("room-settings-btn").click();
    await page.getByTestId("chat-layout-switch").click();
    await page.getByRole("button", { name: "Close tweaks" }).click();
  }
  await expect(status).toBeVisible();
  await status.click();
  await expect(tab).toHaveAttribute("title", /\/ Draft\b/);
  await expect(cell.locator(".r-cell-value")).toHaveText("178");
});
