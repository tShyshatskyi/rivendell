// Live check: hiding the top bar leaves a way back on every screen (lesson, Home, a course), and it brings it back.
// `npx tsx scripts/bar-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-bar-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const { slug } = (await fetch(`${srv.url}/api/library/courses`, { method: "POST", body: JSON.stringify({ title: "Microeconomics" }) }).then((r) => r.json())) as { slug: string };
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
let ok = true;
const expect = (cond: boolean, what: string) => {
  console.log(`${cond ? "PASS" : "FAIL"}: ${what}`);
  ok &&= cond;
};

await page.goto(srv.url);
await page.waitForSelector(".course-card");
expect(await page.isVisible("text=Hide bar"), "the button says what it does");
await page.click("text=Hide bar");
expect(!(await page.isVisible(".topbar")), "the bar is hidden");
expect(await page.isVisible(".bar-tab"), "Home: the way back is there");
await page.screenshot({ path: path.join(out, "bar-1-home-hidden.png") });
await page.click(`.course-card[data-slug="${slug}"] .course-open`);
await page.waitForSelector(".course-hero");
expect(await page.isVisible(".bar-tab"), "a course page: the way back is there");
await page.reload();
await page.waitForSelector(".course-card, .course-hero");
expect(await page.isVisible(".bar-tab"), "after a reload: still hidden, and the way back is there");
await page.click(".brand").catch(() => {});
await page.fill(".quick-lesson input", "Elasticity");
await page.click(".quick-lesson button.primary");
await page.waitForSelector(".board canvas.interactive");
expect(await page.isVisible(".bar-tab"), "a lesson: the way back is there");
await page.screenshot({ path: path.join(out, "bar-2-lesson-hidden.png") });
await page.click(".bar-tab");
expect(await page.isVisible(".topbar"), "the tab brings the bar back");
expect(!(await page.isVisible(".bar-tab")), "and goes away");
await browser.close();
await srv.close();
process.exit(ok ? 0 : 1);
