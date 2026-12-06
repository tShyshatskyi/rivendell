// Live check with the real course agent on a real KSE folder (writes only to a temporary library).
// `npx tsx scripts/materials-check.ts "<KSE course name>" OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const [kse, out = "."] = process.argv.slice(2);
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-matcheck-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, remoteHost: null });
const t0 = Date.now();
const log = (...a: unknown[]) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s]`, ...a);
const { slug } = await (await fetch(`${srv.url}/api/library/courses`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: kse, kseCourse: kse }) })).json();
log("before:", JSON.stringify((await (await fetch(`${srv.url}/api/library/courses/${slug}/materials`)).json()).pending));

const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
await page.goto(srv.url);
await page.click(".course-open");
await page.waitForSelector(".materials-box button:not([disabled])");
await page.click("text=Build topics from the materials");
await page.waitForSelector(".materials-running");
await page.screenshot({ path: `${out}/c1-running.png` });
log("check started");
await page.waitForSelector(".materials-summary, .materials-box .error-text", { timeout: 9 * 60_000 });
log("summary:", await page.textContent(".materials-box"));
log("topics:", await page.$$eval(".topic-list li .topic-title", (els) => els.map((e) => e.textContent)));
await page.screenshot({ path: `${out}/c2-done.png`, fullPage: true });
await browser.close();
await srv.close();
process.exit(0);
