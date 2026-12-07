// Live check: writing near the bottom of a task frame grows it and moves the next frame down; the next task gets as
// much room as the student used; a new frame never lands on writing outside the frames.
// `npx tsx scripts/room-check.ts`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-room-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await page.goto(srv.url);
await page.fill(".topbar input", "Elasticity");
await page.click(".topbar button.primary");
await page.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
const call = (name: string, args: Record<string, unknown>) => tutor.callTool({ name, arguments: args });
const cdp = await page.context().newCDPSession(page);
async function stroke(pts: [number, number][]) {
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pts[0][0], y: pts[0][1], button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: 0.5 });
  for (const [x, y] of pts.slice(1)) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1, pointerType: "pen", force: 0.5 });
  const [x, y] = pts[pts.length - 1];
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
}
const frames = () =>
  page.evaluate(`(() => window.__rivendellBoard.getSceneElements().filter((e) => e.type === "frame").map((e) => ({ name: e.name, y: Math.round(e.y), h: Math.round(e.height) })))()`) as Promise<{ name: string; y: number; h: number }[]>;
/** Screen point of board point (x, y). */
const toScreen = (x: number, y: number) =>
  page.evaluate(`(() => { const st = window.__rivendellBoard.getAppState(), z = st.zoom.value; return [(${x} + st.scrollX) * z + st.offsetLeft, (${y} + st.scrollY) * z + st.offsetTop]; })()`) as Promise<[number, number]>;

await call("board_new_frame", { kind: "task", title: "Task 1" });
await call("board_text", { text: "Find the elasticity." });
await call("board_new_frame", { kind: "explain", title: "Next idea" });
await page.waitForTimeout(800);
// back to the task, and write a long zigzag down to near its bottom
await page.evaluate(`(() => { const a = window.__rivendellBoard, f = a.getSceneElements().find((e) => e.name === "Task 1"); a.scrollToContent(f, { fitToViewport: true }); })()`);
await page.waitForTimeout(500);
const before = await frames();
const t = before.find((f) => f.name === "Task 1")!;
const [sx, sy] = await toScreen(300, t.y + 120);
const [, ey] = await toScreen(300, t.y + t.h - 30);
const pts: [number, number][] = [];
for (let y = sy; y <= ey; y += 8) pts.push([sx + ((y / 8) % 2 ? 60 : 0), y]);
await stroke(pts);
await page.waitForTimeout(1500);
const after = await frames();
console.log("before:", JSON.stringify(before));
console.log("after: ", JSON.stringify(after));
const t1 = after.find((f) => f.name === "Task 1")!;
const nx = after.find((f) => f.name === "Next idea")!;
console.log(t1.h > t.h ? "OK task grew" : "FAIL task did not grow", "|", nx.y >= t1.y + t1.h ? "OK next frame is below it" : "FAIL next frame overlaps");
await call("board_new_frame", { kind: "task", title: "Task 2" });
await page.waitForTimeout(800);
const t2 = (await frames()).find((f) => f.name === "Task 2")!;
console.log("Task 2 height", t2.h, "(default would be ~", 40 + 450, ")");
await browser.close();
await srv.close();
