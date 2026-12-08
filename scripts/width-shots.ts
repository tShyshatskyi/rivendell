// Screenshots of the top bar and a lesson at several window widths (laptops with display scaling are narrow), with a
// long course and topic name. `npx tsx scripts/width-shots.ts OUT_DIR [prefix]`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
const pre = process.argv[3] ?? "w";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-width-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const { slug } = (await fetch(`${srv.url}/api/library/courses`, { method: "POST", body: JSON.stringify({ title: "ECON202 Intermediate Macroeconomics I" }) }).then((r) => r.json())) as { slug: string };
await fetch(`${srv.url}/api/library/courses/${slug}/topics`, { method: "POST", body: JSON.stringify({ title: "The IS-LM model and fiscal policy in the short run" }) });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await page.goto(`${srv.url}/`);
await page.waitForSelector(".course-card");
await page.click(`.course-card[data-slug="${slug}"] .course-open`);
await page.waitForSelector(".course-hero");
await page.click(".topic-row button.primary, button:has-text('Start lesson')");
await page.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
await tutor.callTool({ name: "plan_set", arguments: { items: [{ title: "What you remember about the goods market", minutes: 5, kind: "warmup" }, { title: "The IS curve: where it comes from", minutes: 15, kind: "explain" }] } });
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "task", title: "A tax cut", statement: "C = 100 + 0.8(Y − T), I = 200, G = 300, T = 250. Find the equilibrium Y.", parts: ["Find Y*", "Find the multiplier"] } });
await page.waitForTimeout(1000);
for (const w of [1366, 1280, 1100, 1024, 900]) {
  await page.setViewportSize({ width: w, height: 760 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, `${pre}-${w}.png`) });
}
await page.setViewportSize({ width: 1100, height: 760 });
await page.click(".brand");
await page.waitForSelector(".course-card");
await page.screenshot({ path: path.join(out, `${pre}-home-1100.png`) });
await browser.close();
await srv.close();
