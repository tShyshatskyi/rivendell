// Live check: Check sends the task frame when the student wrote in it, and the loose work when they wrote elsewhere.
// `npx tsx scripts/check-where-check.ts`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-where-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const actions: string[] = [];
page.on("websocket", (ws) =>
  ws.on("framesent", (f) => {
    const m = JSON.parse(String(f.payload));
    if (m.t === "action") actions.push(`frameId=${m.frameId ?? "-"} region=${m.region ? "yes" : "-"}`);
  }),
);
await page.goto(srv.url);
await page.fill(".topbar input", "Elasticity");
await page.click(".topbar button.primary");
await page.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "explain", title: "Welcome" } });
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "task", title: "Task" } });
await page.waitForTimeout(800);

/** The student writes a line at a spot relative to a frame (text stands in for handwriting). */
const write = (frameName: string, dx: number, dy: number, id: string) =>
  page.evaluate(`(() => {
    const a = window.__rivendellBoard;
    const f = a.getSceneElements().find((e) => e.type === "frame" && e.name === ${JSON.stringify(frameName)});
    const el = { id: ${JSON.stringify(id)}, type: "text", x: f.x + ${dx}, y: f.y + ${dy}, width: 300, height: 40, text: "E = -0.2", originalText: "E = -0.2",
      fontSize: 32, fontFamily: 5, strokeColor: "#1e40af", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid",
      roughness: 0, opacity: 100, angle: 0, seed: 1, version: 1, versionNonce: 1, isDeleted: false, groupIds: [], frameId: null, boundElements: null,
      updated: Date.now(), link: null, locked: false, textAlign: "left", verticalAlign: "top", containerId: null, autoResize: true, lineHeight: 1.25, index: null };
    a.updateScene({ elements: [...a.getSceneElementsIncludingDeleted(), el] });
  })()`);
const check = async () => {
  await page.click('.chat button:has-text("Check")');
  await page.click('button:has-text("Fairly sure")');
  await page.waitForTimeout(600);
};

await write("Task", 60, 200, "in-task");
await check();
console.log("1. wrote in the task frame   ->", actions.at(-1));
await page.waitForTimeout(300);
await write("Welcome", 40, 260, "under-welcome");
await check();
console.log("2. wrote under the welcome   ->", actions.at(-1));
await browser.close();
await srv.close();
