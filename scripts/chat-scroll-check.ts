// Live check: the chat follows the tutor's new text only while the student is at the end; scrolled up to read, it
// stays put and offers "↓ New". `npx tsx scripts/chat-scroll-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page, type WebSocketRoute } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-scroll-"));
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
  return {
    status: (agent: string) => route?.send(JSON.stringify({ t: "status", agent })),
    say: (id: string, text: string) => route?.send(JSON.stringify({ t: "chat", event: { kind: "agent_text", id, text } })),
  };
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

const long = "Aggregate demand adds up what households, firms, the state and the rest of the world want to buy. ".repeat(6);
for (let i = 0; i < 8; i++) pcWs.say(`m${i}`, `Step ${i}. ${long}`);
await pc.waitForTimeout(500);
const gap = () => pc.$eval(".chat-list", (l) => l.scrollHeight - l.scrollTop - l.clientHeight);
expect((await gap()) < 40, "at the end, the chat follows new text");
await pc.$eval(".chat-list", (l) => (l.scrollTop = 100));
await pc.waitForTimeout(200);
for (let i = 0; i < 5; i++) {
  pcWs.say("m7", ` More words ${i}. ${long}`); // the tutor's text keeps streaming
  await pc.waitForTimeout(100);
}
pcWs.say("m8", "A new message.");
await pc.waitForTimeout(400);
const top = await pc.$eval(".chat-list", (l) => l.scrollTop);
expect(Math.abs(top - 100) < 2, `scrolled up, the chat stays put (scrollTop ${top})`);
expect(await pc.isVisible(".chat-new"), "it offers ↓ New");
await pc.screenshot({ path: `${out}/chat-scroll.png` });
await pc.click(".chat-new");
await pc.waitForTimeout(200);
expect((await gap()) < 40 && !(await pc.isVisible(".chat-new")), "↓ New goes to the end");
await pc.$eval(".chat-list", (l) => (l.scrollTop = 0));
await pc.fill(".composer textarea", "Why does it add up?");
await pc.press(".composer textarea", "Enter");
await pc.waitForTimeout(500);
expect((await gap()) < 40, "the student's own message brings them to the end");

await browser.close();
await srv.close();
console.log(ok ? "ALL PASS" : "SOME FAILED");
process.exit(ok ? 0 : 1);
