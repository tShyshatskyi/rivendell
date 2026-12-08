// Live check: the tutor sets a plan, the student unticks a part in the browser, the tutor reads it as skipped.
// `npx tsx scripts/plan-skip-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-skip-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await page.goto(srv.url);
await page.waitForSelector(".quick-lesson input");
await page.fill(".quick-lesson input", "Elasticity");
await page.click(".quick-lesson button.primary");
await page.waitForSelector(".board canvas.interactive");

const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
await tutor.callTool({
  name: "plan_set",
  arguments: {
    items: [
      { title: "What you remember about demand", minutes: 5, kind: "warmup" },
      { title: "Price elasticity of demand", minutes: 15, kind: "explain" },
      { title: "Elasticity along a linear demand curve", minutes: 15, kind: "explain" },
      { title: "Practice: total revenue", minutes: 15, kind: "practice" },
      { title: "Wrap-up", minutes: 5, kind: "wrapup" },
    ],
  },
});
await page.waitForSelector(".plan-check input");
await page.screenshot({ path: path.join(out, "skip-1-plan.png") });
// a click, not uncheck(): the box changes when the server sends the plan back, a moment later
await page.locator(".plan-check input").nth(2).click();
await page.waitForSelector(".plan-items li.skipped");
await page.screenshot({ path: path.join(out, "skip-2-unticked.png") });
const got = (await tutor.callTool({ name: "plan_get", arguments: {} })) as { content: { text: string }[] };
const text = got.content[0].text;
console.log(text);
const ok = /3\. ✗ .*linear demand curve.*skip/.test(text);
console.log(ok ? "PASS: the tutor sees item 3 as skipped" : "FAIL");
await browser.close();
await srv.close();
process.exit(ok ? 0 : 1);
