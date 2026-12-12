import { test, expect, enterDemoRoom } from "./fixtures";

test("status click-through opens and pulses the referenced spreadsheet cell", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await enterDemoRoom(page);
  // Use the Sheets entry, since Q3 variance also appears under Pinned.
  const sheet = (title: string) => page.getByTestId("left-rail").locator(
    `[data-testid="binder-artifact"][data-level="2"][data-artifact-title="${title}"]`,
  );
  await sheet("Q3 variance").click();
  const changedCell = page.locator('[data-cell-key="r_rev__variance"]');
  const shadow = () => changedCell.evaluate((node) => (node as HTMLElement).style.boxShadow);
  const statusOpen = page.getByTestId("status-open");
  await expect(changedCell).toBeVisible({ timeout: 10_000 });
  await expect(statusOpen).toContainText("reconciled Q3 variance");

  await page.evaluate(() => (window as any).__runCollab());
  await expect(statusOpen).toBeVisible({ timeout: 10_000 });
  await expect(changedCell).toContainText("+24%");
  // A pulse from automatic focus must not count as the result of the click.
  await expect.poll(shadow).toBe("");
  await sheet("Company research").click();
  await expect(changedCell).toHaveCount(0);

  await statusOpen.click();
  await expect(changedCell).toBeVisible();
  await expect.poll(shadow).toContain("var(--accent-primary)");
  await expect(changedCell).toContainText("+24%");
  await expect(statusOpen).toContainText("released lock");
  await expect.poll(shadow).toBe("");
});
