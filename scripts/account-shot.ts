// Screenshot of Settings → Claude account with this computer's real Claude logins (read only).
// `npx tsx scripts/account-shot.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-accshot-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, remoteHost: null, startAgent: false });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
await page.goto(srv.url);
await page.click("button[title*='Settings'], button[aria-label*='Settings']");
await page.waitForSelector(".account-list");
await page.locator("text=Claude account").scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/account-settings.png` });
await browser.close();
await srv.close();
