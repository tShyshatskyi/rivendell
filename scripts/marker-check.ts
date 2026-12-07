// Live check: the highlighter writes wide and see-through, and the pen comes back as it was; the Ent is small when a
// lesson starts. `npx tsx scripts/marker-check.ts`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-marker-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
await page.goto(srv.url);
console.log("Ent before the lesson:", (await page.locator(".ent-strip").getAttribute("class")) ?? "none");
await page.fill(".topbar input", "Elasticity");
await page.click(".topbar button.primary");
await page.waitForSelector(".board canvas.interactive");
await page.waitForTimeout(600);
console.log("Ent in the lesson:    ", await page.locator(".ent-strip").getAttribute("class"));
async function draw(y: number) {
  await page.mouse.move(800, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(800 + i * 15, y + (i % 2) * 8);
  await page.mouse.up();
}
const last = () => page.evaluate(`(() => { const e = window.__rivendellBoard.getSceneElements().filter((e) => e.type === "freedraw").at(-1); return "opacity " + e.opacity + ", width " + e.strokeWidth; })()`);
await page.click(".marker-toggle");
await draw(400);
console.log("marker stroke:", await last(), "| button", await page.locator(".marker-toggle").getAttribute("aria-pressed"));
await page.click(".marker-toggle");
await draw(500);
console.log("pen stroke:   ", await last(), "| button", await page.locator(".marker-toggle").getAttribute("aria-pressed"));
await browser.close();
await srv.close();
