// Cold-visitor probe against production: a fresh browser with no storage walks the visible funnel
// up to the GitHub login page and stops there. No credentials are typed.
// usage: node cold-probe.mjs <worktree> <evidenceDir>
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const [worktree, evidenceDir] = process.argv.slice(2);
const { chromium } = createRequire(resolve(worktree, "package.json"))("playwright");
mkdirSync(evidenceDir, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const log = (step, detail) => console.log(`${new Date().toISOString()} ${step}: ${detail}`);
const shot = (name) => page.screenshot({ path: resolve(evidenceDir, name) });
try {
  await page.goto("https://noderoom.live/", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => undefined);
  log("landing", `${page.url()} | title: ${await page.title()} | h1: ${(await page.locator("h1").first().textContent().catch(() => "")).trim().slice(0, 80)}`);
  await shot("cold-landing.png");

  const sample = page.getByText(/try a sample room/i).first();
  await sample.waitFor({ timeout: 20000 });
  await sample.click();
  await page.waitForTimeout(1200);
  const dialogText = (await page.getByRole("dialog").first().innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
  log("sample dialog", dialogText || "(no dialog role found)");
  await shot("cold-sample-dialog.png");

  const start = page.getByRole("dialog").getByText(/start sample room/i).first();
  await start.waitFor({ timeout: 15000 });
  await start.click();
  await page.waitForTimeout(2000);
  const gate = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const gateMatch = /sign in to start a sample room/i.exec(gate);
  log("sign-in gate", gateMatch ? `shown: "${gate.slice(Math.max(0, gateMatch.index - 20), gateMatch.index + 160)}"` : "NOT FOUND");
  await shot("cold-signin-gate.png");

  const github = page.getByText(/continue with github/i).first();
  await github.waitFor({ timeout: 15000 });
  const requests = [];
  page.on("request", (request) => { if (/github\.com\/login|convex\.site/.test(request.url())) requests.push(request.url()); });
  await github.click();
  await page.waitForURL(/github\.com/, { timeout: 30000 });
  await page.waitForLoadState("domcontentloaded");
  const body = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const url = new URL(page.url());
  const returnTo = url.searchParams.get("return_to") ?? "";
  const redirect = /redirect_uri=([^&]+)/.exec(decodeURIComponent(returnTo))?.[1] ?? /redirect_uri=([^&]+)/.exec(requests.join(" "))?.[1] ?? "";
  log("github", `${url.origin}${url.pathname}`);
  log("github page says", (/to continue to [^.]{0,60}/i.exec(body)?.[0] ?? "(no 'to continue to' text)"));
  log("oauth callback host", redirect ? new URL(decodeURIComponent(redirect)).host : "(not found in the redirect)");
  await shot("github-redirect.png");
} catch (error) {
  log("FAILED", String(error).slice(0, 400));
  await shot("cold-failure.png").catch(() => undefined);
  process.exitCode = 1;
} finally {
  await browser.close();
}
