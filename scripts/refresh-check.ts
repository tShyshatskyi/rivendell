// Live check: changing the materials folder in Settings updates the open course page at once (no reload), and a
// linked course can be linked to another folder. `npx tsx scripts/refresh-check.ts OUT_DIR`
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-refresh-live-"));
const mat = mkdtempSync(path.join(tmpdir(), "rv-refresh-mat-"));
for (const c of ["Macroeconomics I", "Microeconomics I"]) mkdirSync(path.join(mat, c, "Lectures"), { recursive: true });
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1300, height: 860 } })).newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
const options = () => page.locator(".materials-box select option").allInnerTexts();

await page.goto(srv.url);
await page.click("text=+ New course");
await page.fill(".new-course input", "Econ");
await page.click(".new-course button.primary");
await page.waitForSelector(".materials-box");
console.log("1. before:", await options());

await page.click('button[aria-label="Settings"]');
await page.locator(".settings .field input").nth(1).fill(mat);
await page.click('.settings button:has-text("Save")');
await page.waitForSelector(".settings .ok-text");
await page.click('.settings button[aria-label="Close"]');
await page.waitForTimeout(600);
console.log("2. after Save, no reload:", await options());

await page.selectOption(".materials-box select", "Macroeconomics I");
await page.click('.materials-box button:has-text("Link")');
await page.waitForSelector(".materials-box button.link-button");
console.log("3. linked:", (await page.locator(".materials-box .hint").first().innerText()).split("·")[0].trim());
await page.click(".materials-box button.link-button");
await page.selectOption(".materials-box select", "Microeconomics I");
await page.screenshot({ path: path.join(out, "relink.png") });
await page.click('.materials-box button:has-text("Link")');
await page.waitForSelector(".materials-box button.link-button");
console.log("4. relinked:", (await page.locator(".materials-box .hint").first().innerText()).split("·")[0].trim());

await browser.close();
await srv.close();
