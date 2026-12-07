// Live check with the real tutor: plan a session on the course page, answer its first questions, see the plan.
// `npx tsx scripts/plan-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-plan-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, remoteHost: null });
const j = (p: string, body: unknown) => fetch(`${srv.url}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const { slug } = await j("/api/library/courses", { title: "Macroeconomics I" });
for (const t of ["Aggregate demand", "IS curve", "LM curve"]) await j(`/api/library/courses/${slug}/topics`, { title: t });

const t0 = Date.now();
const log = (...a: unknown[]) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on("pageerror", (e) => log("PAGE ERROR", e.message));
await page.goto(srv.url);
await page.click(".course-open");
await page.click("text=Plan a session");
await page.click(".topic-list li >> nth=1");
await page.click(".topic-list li >> nth=2");
await page.click(".depth-picker button:has-text(\"Overview\")");
await page.screenshot({ path: `${out}/p1-planning.png` });
await page.click("text=Start session");
log("session started");
await page.waitForSelector(".msg.agent", { timeout: 90_000 });
await page.waitForFunction(() => !document.querySelector(".chat")?.textContent?.includes("…") || true);
await page.waitForTimeout(6000);
log("tutor:", (await page.locator(".msg.agent").last().textContent())?.slice(0, 200));
await page.fill(".chat textarea, .chat input[type=text]", "I know what aggregate demand is, but not how the IS curve is derived.");
await page.keyboard.press("Enter");
log("answered");
try {
  await page.waitForSelector(".plan", { timeout: 150_000 });
  log("plan shown:", await page.textContent(".plan-head"));
  await page.waitForTimeout(1500);
  log("items:", await page.$$eval(".plan-items li", (els) => els.map((e) => e.textContent)));
} catch {
  log("NO PLAN after 150 s");
}
await page.screenshot({ path: `${out}/p2-plan.png` });
await browser.close();
await srv.close();
process.exit(0);
