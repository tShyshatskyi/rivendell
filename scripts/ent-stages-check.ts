// Live check: the Ent at all seven stages on Home's course cards, and in the strip above the chat.
// `npx tsx scripts/ent-stages-check.ts OUT_DIR`
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
const home = mkdtempSync(path.join(tmpdir(), "rv-ents-"));
process.env.RIVENDELL_HOME = home;
const { startServer } = await import("../src/server/index");
const { coursesDir } = await import("../src/server/courses");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const names = ["Acorn", "Sprout", "Sapling", "Young", "Ent", "Elder", "Ancient"];
for (const [i, title] of names.entries()) {
  const r = await fetch(`${srv.url}/api/library/courses`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title }) });
  const { slug } = (await r.json()) as { slug: string };
  writeFileSync(path.join(coursesDir(), slug, "ent.json"), JSON.stringify({ stage: i + 1, lastSeen: new Date().toISOString() }));
}
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await page.goto(srv.url);
await page.waitForSelector(".course-ent");
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(out, "ents-home.png") });
for (const name of ["Ent", "Ancient"]) {
  await page.locator(".course-title", { hasText: new RegExp(`^${name}$`) }).click();
  await page.waitForSelector('input[placeholder^="Add a topic"]');
  await page.locator('input[placeholder^="Add a topic"]').fill("Elasticity");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  await page.locator('.home button:has-text("Start lesson")').last().click();
  await page.waitForSelector(".ent-strip");
  await page.waitForTimeout(1200);
  await page.locator(".chat").screenshot({ path: path.join(out, `ents-strip-${name}.png`) });
  await page.click(".logo");
  await page.waitForSelector(".course-ent");
}
await browser.close();
await srv.close();
