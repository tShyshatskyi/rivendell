// Live check: frames made while a tablet is the board survive its connection dropping and coming back, a reload of
// either screen, and the tutor can still snapshot them. `npx tsx scripts/sync-drop-check.ts`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-drop-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const pcCtx = await browser.newContext({ viewport: { width: 1400, height: 860 } });
const padCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const pc = await pcCtx.newPage();
let pad = await padCtx.newPage();
const frames = (p: Page) =>
  p.evaluate(() => (window as any).__rivendellBoard.getSceneElements().filter((e: any) => e.type === "frame").map((e: any) => e.id).sort().join(",")) as Promise<string>;
const tutor = new Client({ name: "fake-tutor", version: "0" });
const snap = async (id: string) => {
  const r = (await tutor.callTool({ name: "board_snapshot", arguments: { frameId: id } })) as { isError?: boolean; content: { text?: string }[] };
  return r.isError ? `FAILED ${r.content[0]?.text?.slice(0, 80)}` : "ok";
};
const report = async (label: string) => console.log(label.padEnd(34), "| tablet:", await frames(pad), "| PC:", await frames(pc));

await pc.goto(srv.url);
await pc.fill(".topbar input", "Elasticity");
await pc.click(".topbar button.primary");
await pc.waitForSelector(".board canvas.interactive");
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "explain", title: "Welcome" } });
await pad.goto(`${srv.url}/?board`);
await pad.waitForSelector(".board-rail");
await pad.waitForTimeout(1200);
await pad.click('.board-rail button:has-text("My space")');
await pad.waitForTimeout(1200);
await report("1. my space on the tablet");

// 2. the tablet's connection drops (Wi-Fi blip) and comes back by itself
await pad.evaluate(() => (window as any).__rivendellDrop());
await pad.waitForTimeout(4000);
await report("2. tablet dropped and came back");

// 3. while the tablet is gone, a frame is made (it goes to the PC), then it comes back
await padCtx.setOffline(true);
await pad.evaluate(() => (window as any).__rivendellDrop());
await pad.waitForTimeout(800);
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "task", title: "Task while away" } });
await pad.waitForTimeout(300);
await padCtx.setOffline(false);
await pad.waitForTimeout(6000);
await report("3. frame made while tablet away");

// 4. reload the tablet page, then the PC page
await pad.reload();
await pad.waitForSelector(".board-rail");
await pad.waitForTimeout(2000);
await report("4. tablet reloaded");
await pc.reload();
await pc.waitForSelector(".board canvas.interactive");
await pad.waitForTimeout(2500);
await report("5. PC reloaded");

for (const id of ["f1", "f2", "f3"]) console.log(`   snapshot ${id}:`, await snap(id));
await browser.close();
await srv.close();
