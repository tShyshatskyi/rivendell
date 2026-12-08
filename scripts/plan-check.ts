// Live check with the real tutor: Start lesson opens the window; pick the depth; the tutor makes only the plan; untick
// a part; Start; the tutor begins with its opening questions and leaves the unticked part out.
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
let ok = true;
const expect = (cond: boolean, what: string) => {
  log(`${cond ? "PASS" : "FAIL"}: ${what}`);
  ok &&= cond;
};
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", (e) => log("PAGE ERROR", e.message));
await page.goto(srv.url);
await page.click(".course-open");
await page.click(".topic-list li:has-text('IS curve') button:has-text('Start lesson')");
await page.waitForSelector(".start-dialog");
await page.click(".start-depth:has-text('Overview')");
await page.screenshot({ path: `${out}/s1-depth.png` });
await page.click(".start-foot button:has-text('Continue')");
await page.waitForSelector(".start-wait");
await page.screenshot({ path: `${out}/s2-waiting.png` });
log("waiting for the plan");
await page.waitForSelector(".start-parts", { timeout: 180_000 });
await page.waitForFunction(() => document.querySelector(".status")?.textContent !== "Working", null, { timeout: 120_000 }).catch(() => {});
await page.waitForTimeout(1500);
const parts = await page.$$eval(".start-parts label", (els) => els.map((e) => e.textContent ?? ""));
log("parts:", parts);
expect(parts.length >= 3, "the window shows what the lesson goes through");
const frames = await page.evaluate(() => document.querySelectorAll(".board").length);
const agentMsgs = await page.$$eval(".msg.agent", (els) => els.map((e) => e.textContent ?? ""));
log("tutor before Start:", agentMsgs);
expect(!agentMsgs.join(" ").includes("?"), "before Start the tutor asks nothing yet");
void frames;
await page.locator(".start-parts input").nth(2).click();
await page.waitForSelector(".start-parts label.off");
const skipped = (await page.textContent(".start-parts label.off .start-part-title")) ?? "";
log("unticked:", skipped);
await page.screenshot({ path: `${out}/s3-plan.png` });
await page.click(".start-foot button:has-text('Start')");
await page.waitForSelector(".start-dialog", { state: "detached" });
const before = agentMsgs.length;
await page.waitForFunction((n) => document.querySelectorAll(".msg.agent").length > n, before, { timeout: 180_000 });
await page.waitForFunction(() => document.querySelector(".status")?.textContent !== "Working", null, { timeout: 180_000 }).catch(() => {});
await page.waitForTimeout(1500);
const after = await page.$$eval(".msg.agent", (els) => els.map((e) => e.textContent ?? ""));
log("tutor after Start:", after.slice(before));
expect(after.slice(before).join(" ").includes("?") || (await page.isVisible(".task-card, .choice")), "after Start the tutor asks its opening questions");
expect(await page.isVisible(".plan-items li.skipped"), "the unticked part stays unticked in the plan above the chat");
await page.screenshot({ path: `${out}/s4-started.png` });
await browser.close();
await srv.close();
process.exit(ok ? 0 : 1);
