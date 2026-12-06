// Live check of Home → course → lesson → review in a temporary library (no agent).
// `npx tsx scripts/library-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-libcheck-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1300, height: 850 } });
const log = (...a: unknown[]) => console.log(...a);
page.on("pageerror", (e) => log("PAGE ERROR", e.message));

await page.goto(srv.url);
await page.waitForSelector(".home");
log("opens on Home:", await page.isVisible(".stat-row"), "| empty hint:", (await page.textContent(".home .hint"))?.slice(0, 40));
await page.screenshot({ path: `${out}/1-home-empty.png` });

await page.click("text=+ New course");
await page.fill(".new-course input", "Macroeconomics I");
await page.click(".new-course button[type=submit]");
await page.waitForSelector(".course-page-title");
log("course page:", await page.textContent(".course-page-title"));
await page.fill(".add-topic input", "IS-LM model");
await page.click(".add-topic button");
await page.waitForSelector(".topic-list li");
await page.click(".topic-list li >> text=Start lesson");
await page.waitForFunction(() => !document.querySelector(".screen"));
log("in lesson, screen gone");

// draw a stroke with the pen
await page.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "freedraw" }));
const b = (await page.locator(".board canvas.interactive").boundingBox())!;
await page.mouse.move(b.x + 400, b.y + 300);
await page.mouse.down();
for (let i = 0; i < 20; i++) await page.mouse.move(b.x + 400 + i * 10, b.y + 300 + Math.sin(i / 3) * 40);
await page.mouse.up();
await page.waitForTimeout(3800); // board saves 3 s after the last change

await page.click("button.brand");
await page.waitForSelector(".continue-card");
log("home after lesson:", await page.textContent(".continue-card"), "|", await page.textContent(".course-card .course-meta"));
await page.screenshot({ path: `${out}/2-home.png` });

await page.click(".course-card");
await page.waitForSelector(".practice-list li");
log("practice:", await page.textContent(".practice-list li"));
await page.screenshot({ path: `${out}/3-course.png` });
await page.click(".practice-list li >> text=Review");
await page.waitForSelector(".review-board .excalidraw", { timeout: 10000 }).catch(() => log("no board in review"));
await page.waitForTimeout(1200);
log("review empty note:", await page.isVisible(".review-empty"));
await page.screenshot({ path: `${out}/4-review.png` });
await page.click("text=← Back to the course");
await page.click("text=← All courses");
await page.click(".continue-card");
log("back in lesson:", !(await page.isVisible(".screen")));
await page.reload();
await page.waitForSelector(".board canvas.interactive");
await page.waitForTimeout(800);
log("reload during a lesson opens the lesson:", !(await page.isVisible(".screen")));
await browser.close();
await srv.close();
