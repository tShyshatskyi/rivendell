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
expect((await page.getAttribute(".bar-hide", "title"))!.includes("Hide the bar"), "the button says what it does");
// nothing in the bar overlaps anything else, down to a narrow laptop window (texts and buttons, each one's own box)
for (const w of [1366, 1100, 900, 760]) {
  await page.setViewportSize({ width: w, height: 760 });
  await page.waitForTimeout(200);
  const clash = await page.evaluate(() => {
    const kids = [...document.querySelectorAll(".topbar > *, .topbar .where-now > *")].filter((e) => (e as HTMLElement).offsetWidth > 0 && !e.classList.contains("topbar-where"));
    const boxes = kids.map((e) => ({ name: e.className || e.tagName, r: e.getBoundingClientRect() }));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].r, b = boxes[j].r;
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) return `${boxes[i].name} / ${boxes[j].name}`;
      }
    const bar = document.querySelector(".topbar")!.getBoundingClientRect();
    const out = kids.find((e) => e.getBoundingClientRect().right > bar.right + 1);
    return out ? `${out.className} sticks out` : null;
  });
  expect(!clash, `${w}px wide: nothing in the bar overlaps${clash ? ` (${clash})` : ""}`);
}
await page.setViewportSize({ width: 1366, height: 760 });
await page.keyboard.press("Control+Shift+F");
await page.waitForTimeout(150);
expect(await page.isVisible(".bar-show"), "Ctrl+Shift+F hides the bar");
await page.keyboard.press("Control+Shift+F");
await page.waitForTimeout(150);
expect(await page.isVisible(".topbar"), "and shows it again");
await page.click(".bar-hide");
expect(!(await page.isVisible(".topbar")), "the bar is hidden");
expect(await page.isVisible(".bar-show"), "Home: the way back is there");
await page.screenshot({ path: path.join(out, "bar-1-home-hidden.png") });
await page.click(`.course-card[data-slug="${slug}"] .course-open`);
await page.waitForSelector(".course-hero");
expect(await page.isVisible(".bar-show"), "a course page: the way back is there");
await page.reload();
await page.waitForSelector(".course-card, .course-hero");
expect(await page.isVisible(".bar-show"), "after a reload: still hidden, and the way back is there");
await page.click(".brand").catch(() => {});
await page.fill(".quick-lesson input", "Elasticity");
await page.click(".quick-lesson button.primary");
await page.waitForSelector(".board canvas.interactive");
expect(await page.isVisible(".bar-show"), "a lesson: the way back is there");
await page.screenshot({ path: path.join(out, "bar-2-lesson-hidden.png") });
await page.click(".bar-show");
expect(await page.isVisible(".topbar"), "the tab brings the bar back");
expect(!(await page.isVisible(".bar-show")), "and goes away");
await browser.close();
await srv.close();
process.exit(ok ? 0 : 1);
