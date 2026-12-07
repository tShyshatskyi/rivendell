// Live check: course progress on Home and the course page (the Ent grows with it), the depth picker, and the
// tutor's summary on a session page. `npx tsx scripts/progress-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-progress-"));
const { startServer } = await import("../src/server/index");
const { SessionRecorder, saveSummary } = await import("../src/server/courses");
const srv = await startServer({ port: 0, remoteHost: null });
const j = (p: string, body: unknown) => fetch(`${srv.url}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const { slug } = (await j("/api/library/courses", { title: "Microeconomics" })) as { slug: string };
for (const t of ["Elasticity", "Tax incidence", "Consumer surplus", "Price controls"]) await j(`/api/library/courses/${slug}/topics`, { title: t });
const fresh = (await j("/api/library/courses", { title: "Macroeconomics" })) as { slug: string };
await j(`/api/library/courses/${fresh.slug}/topics`, { title: "IS-LM" });

const rec = new SessionRecorder(slug, "Elasticity, Tax incidence");
rec.flush();
saveSummary(slug, rec.meta.id, {
  notes: "## Elasticity\n- **E = %ΔQ / %ΔP**; |E| > 1 elastic.\n- Midpoint formula: ΔQ/Q̄ ÷ ΔP/P̄.\n\n## Tax incidence\nThe less elastic side pays more of the tax.",
  topics: [
    { title: "Elasticity", level: "mastered" },
    { title: "Tax incidence", level: "practised", weak: ["the buyer's share", "where the wedge sits"] },
  ],
  notCovered: ["cross-price elasticity"],
  at: new Date().toISOString(),
});

const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await page.goto(srv.url);
await page.waitForSelector(".course-card");
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/pr1-home.png` });
console.log("home bars:", await page.$$eval(".course-card .progress-pct", (els) => els.map((e) => e.textContent)));
await page.click(`.course-card[data-slug="${slug}"] .course-open`);
await page.waitForSelector(".course-hero");
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/pr2-course.png`, fullPage: true });
console.log("course %:", await page.textContent(".course-hero .progress-pct"));
console.log("levels:", await page.$$eval(".topic-list .level", (els) => els.map((e) => e.textContent)));
console.log("depth picker:", await page.$$eval(".depth-picker button", (els) => els.map((e) => `${e.textContent}${e.getAttribute("aria-checked") === "true" ? "*" : ""}`)));
await page.click(".depth-picker button:has-text('Deep')");
console.log("deep remembered:", await page.evaluate(() => localStorage.getItem("rivendell.depth")));
await page.click("text=Review");
await page.waitForSelector(".review-summary");
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/pr3-review.png` });
console.log("summary topics:", await page.$$eval(".review-topics li", (els) => els.map((e) => e.textContent)));
await browser.close();
await srv.close();
