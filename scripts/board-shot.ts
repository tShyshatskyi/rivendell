// Draws a typical explanation through the tutor's MCP tools (no agent) and screenshots the board.
// `npx tsx scripts/board-shot.ts OUT.png`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { startServer } from "../src/server/index";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-board-"));
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto(srv.url);
await page.waitForSelector(".ent-strip");
await page.fill(".topic input", "why some goods are cheaper");
await page.click("text=Start lesson");
await page.waitForTimeout(800);
const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
let id = 0;
const call = async (name: string, args: unknown) => {
  const r = await fetch(`${srv.url}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }) });
  return r.text();
};
await fetch(`${srv.url}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "shot", version: "0" } } }) });
const frame = await call("board_new_frame", { kind: "explain", title: "Supply and demand" });
const frameId = /"(f\d+)"/.exec(frame)?.[1] ?? /f\d+/.exec(frame)?.[0];
await call("board_text", { frameId, text: "WHY ARE SOME GOODS CHEAPER? SUPPLY, DEMAND AND THE MARKET PRICE", size: "l" });
await call("board_text", { frameId, text: "Чому одні товари дешевші за інші: попит, пропозиція і ринкова ціна", size: "l" });
console.log("PLOT", (await call("board_plot", {
  frameId, spec: {
  xRange: [0, 10], yRange: [0, 10], xLabel: "Quantity (Q)", yLabel: "Price (P)", title: "Market for apples",
  curves: [
    { expr: "9 - 0.8*x", label: "Demand (D)" },
    { expr: "1 + 0.8*x", label: "Supply (S)" },
    { expr: "2.5 + 0.8*x", label: "Supply after a bad harvest (S')", dashed: true },
  ],
  points: [{ x: 5, y: 5, label: "E (equilibrium)", guides: true }, { x: 4.06, y: 5.75, label: "E'", guides: true }],
  shade: [{ between: ["9 - 0.8*x", "5"], from: 0, to: 5, label: "Consumer surplus" }],
}})).slice(0, 400));
await page.waitForTimeout(2500);
console.log("ELS", JSON.stringify(await page.evaluate(() => { const a = (window as any).__rivendellBoard; return a.getSceneElements().map((e: any) => [e.type, Math.round(e.x), Math.round(e.y), Math.round(e.width), Math.round(e.height), e.fontFamily, e.text?.slice(0, 20)]); })));
await page.screenshot({ path: process.argv[2] ?? "board.png" });
await browser.close();
await srv.close();
