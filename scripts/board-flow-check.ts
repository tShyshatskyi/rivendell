// Live check of the notebook board (no real tutor: its tools are called directly):
// top-to-bottom frames sized by content, undo that keeps the tutor's drawings, My space, a free check,
// frames below moving down when an earlier one grows, and continuing a saved practice.
// `npx tsx scripts/board-flow-check.ts OUT_DIR`
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-flow-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const log = (...a: unknown[]) => console.log(...a);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on("pageerror", (e) => log("PAGE ERROR", e.message));
page.on("console", (m) => m.type() === "error" && log("CONSOLE", m.text().slice(0, 200)));

const tutor = new Client({ name: "fake-tutor", version: "0" });
const tool = (name: string, args: Record<string, unknown>) => tutor.callTool({ name, arguments: args }) as Promise<{ content: { text?: string; data?: string }[]; isError?: boolean }>;
type El = { id: string; type: string; x: number; y: number; width: number; height: number; isDeleted: boolean; locked?: boolean; customData?: { tutor?: boolean }; frameId?: string | null; name?: string };
const scene = (p: Page) => p.evaluate(() => (window as any).__rivendellBoard.getSceneElements().map((e: any) => ({ id: e.id, type: e.type, x: e.x, y: e.y, width: e.width, height: e.height, isDeleted: e.isDeleted, locked: e.locked, customData: e.customData, frameId: e.frameId, name: e.name }))) as Promise<El[]>;
const frames = async () => (await scene(page)).filter((e) => e.type === "frame").map((f) => `${f.name} @y=${Math.round(f.y)} ${Math.round(f.width)}x${Math.round(f.height)}`);
async function pen(x: number, y: number) {
  await page.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "freedraw" }));
  const b = (await page.locator(".board canvas.interactive").boundingBox())!;
  await page.mouse.move(b.x + x, b.y + y);
  await page.mouse.down();
  for (let i = 0; i < 15; i++) await page.mouse.move(b.x + x + i * 8, b.y + y + Math.sin(i / 2) * 20);
  await page.mouse.up();
}

const { slug } = await (await fetch(`${srv.url}/api/library/courses`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "Macro" }) })).json();
await fetch(`${srv.url}/api/library/courses/${slug}/topics`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "Multiplier" }) });
await page.goto(srv.url);
await page.click(".course-open");
await page.click(".topic-list li >> text=Start lesson");
await page.waitForFunction(() => !document.querySelector(".screen"));
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));

// 1. frames top to bottom, sized by content
await tool("board_new_frame", { kind: "explain", title: "The multiplier" });
await tool("board_math", { latex: "k = \\frac{1}{1-MPC}" });
await tool("board_text", { text: "Each round of spending adds less than the one before." });
await tool("board_new_frame", { kind: "task", title: "Try it: MPC = 0.8" });
await tool("board_text", { text: "Find k and the change in Y when G rises by 100." });
await page.waitForTimeout(800);
log("1. frames:", await frames());
await page.screenshot({ path: `${out}/f1-stack.png` });

// 2. undo keeps the tutor's drawings, takes back the pen
const before = (await scene(page)).filter((e) => e.customData?.tutor).length;
await pen(300, 600);
const withStroke = (await scene(page)).length;
await page.keyboard.press("Control+z");
await page.keyboard.press("Control+z");
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
const after = await scene(page);
log("2. tutor elements before/after 3× undo:", before, after.filter((e) => e.customData?.tutor).length, "| all locked:", after.filter((e) => e.customData?.tutor).every((e) => e.locked), "| stroke undone:", after.length === withStroke - 1);

// 2b. the eraser passes over the tutor's text; picking it on purpose and pressing Delete removes it
const target = (await scene(page)).find((e) => e.type === "text" && e.customData?.tutor && e.frameId === "f2")!;
await page.evaluate((id) => {
  const a = (window as any).__rivendellBoard;
  a.scrollToContent(a.getSceneElements().find((e: any) => e.id === id), { fitToViewport: true, viewportZoomFactor: 0.5 });
}, target.id);
await page.waitForTimeout(400);
const cb = (await page.locator(".board canvas.interactive").boundingBox())!;
const cx = cb.x + cb.width / 2, cy = cb.y + cb.height / 2;
await pen(cb.width / 2 - 60, cb.height / 2);
const strokeId = (await scene(page)).filter((e) => e.type === "freedraw").at(-1)!.id;
await page.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "eraser" }));
await page.waitForTimeout(200);
await page.mouse.move(cx - 150, cy);
await page.mouse.down();
for (let i = 0; i <= 30; i++) await page.mouse.move(cx - 150 + i * 10, cy + (i % 2) * 4);
await page.mouse.up();
await page.waitForTimeout(300);
const afterEraser = (await scene(page)).find((e) => e.id === target.id);
const strokeGone = !(await scene(page)).some((e) => e.id === strokeId);
await page.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "selection" }));
await page.waitForTimeout(200);
const unlocked = (await scene(page)).find((e) => e.id === target.id)?.locked;
await page.mouse.click(cx, cy);
await page.waitForTimeout(200);
const picked = await page.evaluate(() => Object.keys((window as any).__rivendellBoard.getAppState().selectedElementIds));
await page.keyboard.press("Delete");
await page.waitForTimeout(300);
const gone = !(await scene(page)).some((e) => e.id === target.id);
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
const back = (await scene(page)).some((e) => e.id === target.id);
log("2b. eraser took my stroke:", strokeGone, "| left tutor text:", !!afterEraser, "| free after eraser:", unlocked === false, "| picked:", picked.includes(target.id), "| Delete removed it:", gone, "| undo brought it back:", back);

// 3. free check: write next to the explanation, press Check without a task
await page.evaluate(() => (window as any).__rivendellBoard.scrollToContent(undefined, { fitToContent: true }));
await page.waitForTimeout(300);
await pen(1000, 200);
await page.waitForTimeout(300);
const s0 = await tool("board_new_frame", { kind: "explain", title: "Why it matters" });
await tool("board_text", { text: "Fiscal policy is stronger when MPC is high." });
await page.waitForTimeout(400);
await pen(700, 450);
await page.click(".actions >> text=Check");
await page.click(".actions.confidence button >> nth=2");
await page.waitForTimeout(300);
const snap = await tool("board_snapshot", { frameId: "work" });
if (snap.content[0].data) writeFileSync(`${out}/f2-free-check.png`, Buffer.from(snap.content[0].data, "base64"));
log("3. free check snapshot:", snap.isError ? snap.content[0].text : "ok", s0.content[0].text);

// 4. My space
await page.click("text=✎ My space");
await page.waitForTimeout(800);
log("4. after My space:", (await frames()).at(-1));
const space = (await scene(page)).filter((e) => e.type === "frame").at(-1)!;

// 5. an earlier frame grows: everything below moves down, strokes too
const yBefore = space.y;
await tool("board_plot", { frameId: "f1", spec: { xRange: [0, 10], yRange: [0, 10], curves: [{ expr: "x", label: "45°" }, { expr: "2+0.8*x", label: "AE" }], width: 900, height: 500 } });
await page.waitForTimeout(800);
const grown = (await scene(page)).filter((e) => e.type === "frame");
log("5. frames after f1 grew:", await frames());
log("   My space moved by", Math.round(grown.at(-1)!.y - yBefore));
await page.evaluate(() => (window as any).__rivendellBoard.scrollToContent(undefined, { fitToContent: true }));
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/f3-grown.png` });

// 6. save, start something else, continue the practice
await page.waitForTimeout(3600);
const count = (await scene(page)).length;
await page.fill(".topbar input", "Something else");
await page.click("text=Start lesson");
await page.waitForTimeout(800);
log("6. other lesson, elements:", (await scene(page)).length);
await page.click("button.brand");
await page.click(".course-open >> text=Macro");
await page.waitForSelector(".practice-list li");
const cont = page.locator(".practice-list li").first().getByRole("button", { name: "Continue" });
await cont.click();
await page.waitForTimeout(1500);
log("   continued: elements", (await scene(page)).length, "of", count, "| chat items:", await page.locator(".msg").count());
await page.screenshot({ path: `${out}/f4-continued.png` });
await tutor.close();
await browser.close();
await srv.close();
process.exit(0);
