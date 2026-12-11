// Live check: the verdict of an answered quick question stays on screen when the tutor goes on at once (its next
// frame replaces the card), until the student presses Next. On the PC and on the tablet.
// `npx tsx scripts/ask-verdict-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page, type WebSocketRoute } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-ask-"));
delete process.env.RIVENDELL_MATERIALS;
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const api = (p: string, body: unknown) => fetch(`${srv.url}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const { slug } = (await api("/api/library/courses", { title: "Macro" })) as { slug: string };
await api(`/api/library/courses/${slug}/topics`, { title: "Aggregates" });

let ok = true;
const expect = (cond: boolean, what: string) => {
  console.log(`${cond ? "PASS" : "FAIL"}: ${what}`);
  ok &&= cond;
};
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
async function open(page: Page, url: string) {
  let route: WebSocketRoute | null = null;
  await page.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => ws.send(m));
    route = ws;
  });
  page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
  await page.goto(url);
  return { status: (agent: string) => route?.send(JSON.stringify({ t: "status", agent })) };
}

const pc = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const pcWs = await open(pc, srv.url);
await pc.click(".course-open");
await pc.click(".topic-list li >> text=Start lesson");
if (await pc.waitForSelector(".start-dialog", { timeout: 3000 }).catch(() => null)) {
  await pc.click(".start-depth >> nth=0");
  await pc.click(".start-foot button:has-text('Continue')");
}
const tutor = new Client({ name: "check", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
const tool = (name: string, args: Record<string, unknown>) => tutor.callTool({ name, arguments: args });
await tool("plan_set", { items: [{ title: "Macro vs micro", minutes: 10, kind: "explain" }, { title: "Mixed review", minutes: 10, kind: "review" }] });
await pc.waitForSelector(".start-parts");
await pc.click(".start-foot button:has-text('Start')");
await pc.waitForSelector(".start-dialog", { state: "detached" });
pcWs.status("ready");

// round 1, on the PC
await tool("ask_choice", { question: "Which is a macro aggregate?", options: ["The price of flour", "The average price level"], answer: 1, why: "It adds up all prices." });
await pc.click(".ask-pill");
await pc.click(".ask-pop .task-choices button >> nth=0");
await pc.waitForSelector(".ask-pop .choice-verdict");
// the tutor goes on at once: a new frame replaces the card
await tool("board_new_frame", { kind: "explain", title: "Crises" });
await pc.waitForTimeout(800);
expect(await pc.isVisible(".ask-pop .choice-verdict"), "PC: the verdict stays after the tutor's next frame");
await pc.screenshot({ path: `${out}/ask-verdict-pc.png` });
await pc.click(".ask-pop .choice-verdict button:has-text('Next')");
expect(!(await pc.isVisible(".ask-pop")), "PC: Next closes it");

// round 2, on the tablet
const tab = await (await browser.newContext({ viewport: { width: 1024, height: 768 } })).newPage();
await open(tab, `${srv.url}/?board`);
await tab.waitForTimeout(1500);
await tool("ask_choice", { question: "Is unemployment micro or macro?", options: ["Micro", "Macro"], answer: 1, why: "It is a rate for the whole economy." });
await tab.waitForTimeout(500);
if (await tab.isVisible(".tutor-tab")) await tab.click(".tutor-tab");
await tab.click(".tutor-panel .task-choices button >> nth=1");
await tab.waitForSelector(".tutor-panel .choice-verdict");
await tool("board_new_frame", { kind: "explain", title: "The 2008 crisis" });
await tab.waitForTimeout(800);
expect(await tab.isVisible(".tutor-panel .choice-verdict"), "tablet: the verdict stays after the tutor's next frame");
await tab.screenshot({ path: `${out}/ask-verdict-tablet.png` });
await tab.click(".tutor-panel .choice-verdict button:has-text('Next')");
await tab.waitForTimeout(300);
expect(!(await tab.isVisible(".tutor-panel .choice-verdict")), "tablet: Next closes it");

await browser.close();
await srv.close();
console.log(ok ? "ALL PASS" : "SOME FAILED");
process.exit(ok ? 0 : 1);
