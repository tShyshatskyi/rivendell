// Live check of two screens: a PC (desk) and a tablet (board only) on one lesson. The tutor's tools are called
// directly (no real tutor). `npx tsx scripts/two-screens-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-two-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const log = (...a: unknown[]) => console.log(...a);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const pcCtx = await browser.newContext({ viewport: { width: 1400, height: 860 } });
const padCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const pc = await pcCtx.newPage();
for (const [name, p] of [["PC", pc]] as const) p.on("pageerror", (e) => log(name, "PAGE ERROR", e.message));

type El = { id: string; type: string; isDeleted: boolean; customData?: { tutor?: boolean } };
const scene = (p: Page) => p.evaluate(() => (window as any).__rivendellBoard.getSceneElements().map((e: any) => ({ id: e.id, type: e.type, isDeleted: e.isDeleted, customData: e.customData }))) as Promise<El[]>;
const count = async (p: Page) => {
  const s = await scene(p);
  return `${s.filter((e) => e.customData?.tutor).length} tutor + ${s.filter((e) => e.type === "freedraw").length} strokes`;
};
async function pen(p: Page, x: number, y: number) {
  await p.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "freedraw" }));
  const b = (await p.locator(".board canvas.interactive").boundingBox())!;
  await p.mouse.move(b.x + x, b.y + y);
  await p.mouse.down();
  for (let i = 0; i < 15; i++) await p.mouse.move(b.x + x + i * 8, b.y + y + Math.sin(i / 2) * 20);
  await p.mouse.up();
}
const tutor = new Client({ name: "fake-tutor", version: "0" });
const tool = (name: string, args: Record<string, unknown>) => tutor.callTool({ name, arguments: args }) as Promise<{ content: { text?: string; data?: string }[]; isError?: boolean }>;

// 1. the PC starts a lesson, alone it is the whole app
await pc.goto(srv.url);
await pc.fill(".topbar input", "Multiplier");
await pc.click("text=Start lesson");
await pc.waitForFunction(() => !document.querySelector(".screen"));
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
await tool("board_new_frame", { kind: "explain", title: "The multiplier" });
await tool("board_text", { text: "Each round of spending adds less than the one before." });
await pen(pc, 500, 400);
await pc.waitForTimeout(800);
log("1. PC alone:", await count(pc));

// 2. the tablet joins as the board
const pad = await padCtx.newPage();
pad.on("pageerror", (e) => log("TABLET PAGE ERROR", e.message));
await pad.goto(`${srv.url}/?board`);
await pad.waitForSelector(".board-rail");
await pc.waitForSelector(".desk-note");
await pad.waitForTimeout(800);
log("2. tablet has:", await count(pad), "| topbar on tablet:", await pad.locator(".topbar").isVisible(), "| PC is desk, read-only:", await pc.evaluate(() => (window as any).__rivendellBoard.getAppState().viewModeEnabled));

// 3. the tutor draws: it lands on the tablet, the PC mirrors it and follows
await tool("board_new_frame", { kind: "task", title: "Try it: MPC = 0.8" });
await tool("board_text", { text: "Find k and the change in Y when G rises by 100." });
await pad.waitForTimeout(800);
log("3. after the task: tablet", await count(pad), "| PC mirror", await count(pc));
const view = await pc.evaluate(() => { const a = (window as any).__rivendellBoard; const st = a.getAppState(); const f = a.getSceneElements().find((e: any) => e.name === "Try it: MPC = 0.8"); return { top: -st.scrollY, fy: f?.y, h: st.height / st.zoom.value }; });
log("   PC follows the task frame:", view.fy !== undefined && view.fy >= view.top - 5 && view.fy <= view.top + view.h);

// 4. the student writes on the tablet; the PC sees it
await pen(pad, 640, 520);
await pad.waitForTimeout(900);
log("4. after writing on the tablet: tablet", await count(pad), "| PC mirror", await count(pc));

// 5. Check on the tablet; the tutor's picture comes from the tablet
await pad.click(".board-rail >> text=Check");
await pad.click(".board-rail >> text=Fairly sure");
await pc.waitForSelector("text=Check my work (confidence 3/4)");
const snap = await tool("board_snapshot", {});
log("5. check reached the PC chat; snapshot:", snap.isError ? snap.content[0].text : `${Math.round(snap.content[0].data!.length / 1024)} KB`);
await pad.screenshot({ path: `${out}/t1-tablet.png` });
await pc.screenshot({ path: `${out}/t2-desk.png` });

// 6. the tablet goes away: the PC gets the board back with every stroke
await pad.close();
await pc.waitForFunction(() => !document.querySelector(".desk-note"));
await pc.waitForTimeout(800);
log("6. tablet gone: PC", await count(pc), "| editable:", !(await pc.evaluate(() => (window as any).__rivendellBoard.getAppState().viewModeEnabled)));

// 7. the tablet comes back: it gets everything, the strokes included
const pad2 = await padCtx.newPage();
await pad2.goto(srv.url); // remembered: no ?board needed
await pad2.waitForSelector(".board-rail");
await pad2.waitForTimeout(1000);
log("7. tablet back:", await count(pad2), "| PC mirror", await count(pc));
await tutor.close();
await browser.close();
await srv.close();
process.exit(0);
