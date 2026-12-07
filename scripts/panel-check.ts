// Live check (tablet as the board): the tutor's tab, the panel with the task, the pen hiding it.
// `npx tsx scripts/panel-check.ts [out dir]`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-panel-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const pc = await (await browser.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
const padCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const pad = await padCtx.newPage();
await pc.goto(srv.url);
await pc.fill(".topbar input", "Tax incidence");
await pc.click(".topbar button.primary");
await pc.waitForSelector(".board canvas.interactive");
await pad.goto(`${srv.url}/?board`);
await pad.waitForSelector(".board-rail");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "task", title: "Who pays the tax?", statement: "Qd = 30 − P, Qs = 2P − 6, a tax t = 6 per unit.", parts: ["Find the price buyers pay", "Find the buyer's share of the tax"] } });
await pad.waitForTimeout(1200);
console.log("tab:", await pad.locator(".tutor-tab").count(), "| panel:", await pad.locator(".tutor-panel").count(), "| old banner:", await pad.locator(".rail-words").count());
await pad.click(".tutor-tab");
await pad.waitForTimeout(400);
console.log("panel open:", await pad.locator(".tutor-panel").count(), "| task in it:", (await pad.locator(".tutor-panel .task-card").innerText()).replace(/\s+/g, " ").slice(0, 120));
await pad.screenshot({ path: path.join(out, "panel-open.png") });
console.log("PC card shows the statement:", await pc.locator(".task-card .task-statement").count(), "(0 = brief: it stands on the board)");
// the pen touches the board: the panel steps out
const cdp = await padCtx.newCDPSession(pad);
await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 700, y: 500, button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: 0.5 });
await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 740, y: 520, button: "left", buttons: 1, pointerType: "pen", force: 0.5 });
await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 740, y: 520, button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
await pad.waitForTimeout(400);
console.log("after the pen: panel", await pad.locator(".tutor-panel").count(), "| tab", await pad.locator(".tutor-tab").count());
// a quick question opens itself? (it marks the tab)
await tutor.callTool({ name: "ask_choice", arguments: { question: "If demand is steeper, who pays more?", options: ["Buyers", "Sellers", "Half each"] } });
await pad.waitForTimeout(800);
console.log("choice: tab marked", await pad.locator(".tutor-tab.unread").count());
await pad.screenshot({ path: path.join(out, "panel-closed.png") });
// both on one side: the tab and the lesson buttons
const box = async (sel: string) => (await pad.locator(sel).first().boundingBox())!;
const tab = await box(".tutor-tab");
const rail = await box(".board-rail");
console.log("tab x", Math.round(tab.x), "| buttons x", Math.round(rail.x), Math.abs(tab.x + tab.width - (rail.x + rail.width)) < 40 ? "OK same side" : "FAIL different sides");
// the pen menu drops from the pencil
await pad.click('.ToolIcon:has([data-testid="toolbar-freedraw"])');
await pad.waitForTimeout(300);
console.log("pen menu:", await pad.locator(".pen-menu").count(), "| Excalidraw style panel visible:", await pad.locator(".selected-shape-actions:visible").count());
await pad.click(".pen-menu .pen-marker");
const st = await pad.evaluate(`(() => { const s = window.__rivendellBoard.getAppState(); return s.currentItemOpacity + "/" + s.currentItemStrokeWidth; })()`);
console.log("marker picked: opacity/width", st);
await pad.screenshot({ path: path.join(out, "pen-menu.png") });
await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 500, y: 600, button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: 0.5 });
await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 500, y: 600, button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
await pad.waitForTimeout(200);
console.log("after writing: pen menu", await pad.locator(".pen-menu").count());
// ask from the tablet: it reaches the conversation
await pad.click(".tutor-tab");
await pad.fill(".tutor-panel-ask input", "Why is the buyer's price higher?");
await pad.click(".tutor-panel-ask button");
await pc.waitForTimeout(800);
console.log("asked from the tablet, PC chat has it:", await pc.locator(".chat :text(\"Why is the buyer's price higher?\")").count());
await browser.close();
await srv.close();
