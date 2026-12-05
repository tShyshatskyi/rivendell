// Renders a lecture slide on the board without an agent: calls the MCP tool directly.
// Usage: npx tsx scripts/check-slide.ts "<course folder>" "<file from materials_list>" <page>
import { chromium } from "playwright-core";
import { startServer } from "../src/server/index";

const [course, file, page] = process.argv.slice(2);
const chrome = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";

const srv = await startServer({ port: 4748, dev: false, startAgent: false });
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const p = await browser.newPage({ viewport: { width: 1500, height: 950 } });
p.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 200)));
await p.goto(srv.url);
await p.waitForSelector(".topic select");
await p.selectOption(".topic select", course);
await p.fill(".topic input", "slide check");
await p.click(".topic button");
await p.waitForTimeout(500);

const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
const rpc = async (id: number, method: string, params: unknown) =>
  (await fetch(`${srv.url}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) })).text();
await rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "check", version: "0" } });
console.log((await rpc(2, "tools/call", { name: "board_slide", arguments: { file, page: Number(page) } })).slice(0, 300));
await p.waitForTimeout(1500);
await p.screenshot({ path: ".superpowers/e2e/slide.png" });
await browser.close();
await srv.close();
process.exit(0);
