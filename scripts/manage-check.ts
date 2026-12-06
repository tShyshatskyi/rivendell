// Live check of moving, renaming, deleting and restoring courses on Home (temporary library).
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-manage-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
for (const t of ["Microeconomics", "Statistics II", "Actuarial Mathematics"])
  await fetch(`${srv.url}/api/library/courses`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: t }) });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1300, height: 850 } });
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
const titles = () => page.$$eval(".course-card .course-title", (els) => els.map((e) => e.textContent));

await page.goto(srv.url);
await page.waitForSelector(".course-card");
console.log("start:", await titles());
// drag the last card onto the first
const h = await page.locator(".drag-handle").nth(2).boundingBox();
const first = await page.locator(".course-card").nth(0).boundingBox();
await page.mouse.move(h!.x + 5, h!.y + 20);
await page.mouse.down();
await page.mouse.move(first!.x + 100, first!.y + 40, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);
console.log("after drag:", await titles());
await page.reload();
await page.waitForSelector(".course-card");
console.log("after reload:", await titles());

await page.locator(".course-more").nth(0).click();
await page.click("text=Rename");
await page.fill(".course-overlay input", "Actuarial Maths");
await page.click(".course-overlay button[type=submit]");
await page.waitForTimeout(300);
console.log("after rename:", await titles());

await page.locator(".course-more").nth(1).click();
await page.click("text=Delete…");
await page.screenshot({ path: `${out}/m1-delete-warning.png` });
console.log("warning:", (await page.textContent(".course-overlay"))?.slice(0, 80));
await page.click(".danger-btn");
await page.waitForTimeout(300);
console.log("after delete:", await titles());
await page.click(".trash summary");
await page.screenshot({ path: `${out}/m2-trash.png` });
await page.click(".trash >> text=Restore");
await page.waitForTimeout(300);
console.log("after restore:", await titles());

await page.locator(".course-open").nth(0).click();
await page.click(".course-page-title .pencil");
await page.fill(".rename-inline input", "Actuarial Mathematics I");
await page.click(".rename-inline button[type=submit]");
await page.waitForTimeout(300);
console.log("course page title:", await page.textContent(".course-page-title"));
await browser.close();
await srv.close();
