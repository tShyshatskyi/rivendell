// Screenshots for the README: the real app and the real tutor tools, with the tutor's chat lines scripted (so making
// pictures costs no Claude usage). `npx tsx scripts/readme-shots.ts` → docs/images/
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page, type WebSocketRoute } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = path.resolve("docs/images");
mkdirSync(out, { recursive: true });
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-shots-"));
delete process.env.RIVENDELL_MATERIALS;
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const api = (p: string, body?: unknown, method = "POST") =>
  fetch(`${srv.url}${p}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json());

// the library: two courses with topics
const macro = (await api("/api/library/courses", { title: "Macroeconomics" })) as { slug: string };
for (const t of ["Keynesian cross and the multiplier", "IS curve: derivation and shifts", "LM curve and money market", "IS-LM: fiscal and monetary policy"])
  await api(`/api/library/courses/${macro.slug}/topics`, { title: t });
const stats = (await api("/api/library/courses", { title: "Statistics" })) as { slug: string };
for (const t of ["Confidence intervals", "Hypothesis tests"]) await api(`/api/library/courses/${stats.slug}/topics`, { title: t });

/** Opens a page whose WebSocket also lets the script speak as the tutor in the chat. */
async function open(page: Page, url: string) {
  let route: WebSocketRoute | null = null;
  // the pen styles panel folded away, as the student can do with its ✕
  await page.addInitScript(() => localStorage.setItem("rivendell.stylesHidden", "1"));
  await page.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => server.send(m));
    server.onMessage((m) => ws.send(m));
    route = ws;
  });
  await page.goto(url);
  return {
    say: (event: object) => route?.send(JSON.stringify({ t: "chat", event })),
    status: (agent: string) => route?.send(JSON.stringify({ t: "status", agent })),
  };
}
let n = 0;
const tutorSays = (s: { say(e: object): void }, text: string) => s.say({ kind: "agent_text", id: `a${++n}`, text });

const pc = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 })).newPage();
const chat = await open(pc, srv.url);
await pc.waitForSelector(".course-card");
await pc.screenshot({ path: `${out}/home.png`, clip: { x: 0, y: 0, width: 1440, height: 400 } });

await pc.click(".course-open >> text=Macroeconomics");
await pc.click(".topic-list li >> nth=0 >> text=Start lesson");
await pc.waitForFunction(() => !document.querySelector(".screen"));
const tutor = new Client({ name: "shots", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
const tool = (name: string, args: Record<string, unknown>) => tutor.callTool({ name, arguments: args });

chat.status("ready");
await tool("plan_set", {
  items: [
    { title: "Warm-up: what is aggregate expenditure?", minutes: 4, kind: "warmup" },
    { title: "Keynesian cross: equilibrium", minutes: 8, kind: "explain" },
    { title: "The multiplier", minutes: 6, kind: "explain" },
    { title: "Fiscal multiplier task", minutes: 8, kind: "practice" },
    { title: "Wrap-up", minutes: 4, kind: "wrapup" },
  ],
});
await tool("plan_done", { item: 1 });
await tool("plan_done", { item: 2 });
await tool("board_new_frame", { kind: "explain", title: "Keynesian cross" });
await tool("board_plot", {
  spec: {
    xRange: [0, 1000],
    yRange: [0, 1000],
    xLabel: "Y (output)",
    yLabel: "AE",
    curves: [
      { expr: "x", label: "45°: AE = Y", dashed: true },
      { expr: "100 + 0.8*x", label: "AE = 100 + 0.8Y" },
    ],
    points: [{ x: 500, y: 500, label: "Y* = 500", guides: true }],
    width: 620,
    height: 430,
  },
});
await tool("board_math", { latex: "Y^* = \\frac{\\bar{A}}{1 - MPC} = \\frac{100}{1 - 0.8} = 500" });
await tool("board_text", { text: "Each round of spending adds less than the one before: 100, 80, 64, …" });
chat.say({ kind: "user", text: "Why is the multiplier bigger than 1?" });
tutorSays(
  chat,
  "Because spending is someone else's income. When G rises by 100, firms pay out 100 in income; people spend 80 of it (MPC = 0.8), that 80 becomes income again, they spend 64, and so on.\n\nThe rounds add up to 100 × 1/(1 − 0.8) = **500**. See the graph: the AE line meets the 45° line at Y* = 500.",
);
await tool("board_new_frame", {
  kind: "task",
  title: "Fiscal multiplier",
  statement: "C = 100 + 0.8Y,  I = 200,  G = 300.",
  parts: ["Find equilibrium output Y*.", "Find the government spending multiplier.", "G rises by 50: find the new Y*."],
});
await tool("board_text", { text: "Work it out here: a) Y*   b) k   c) new Y*" });
await tool("task_part_done", { part: 1 });
await pc.waitForTimeout(600);

// the student writes on the board (Excalidraw's own text tool, in its handwriting font)
/** Writes at (dx, dy) scene units from the top-left of the named frame. */
async function write(p: Page, frameName: string, dx: number, dy: number, text: string) {
  const b = (await p.locator(".board canvas.interactive").boundingBox())!;
  const { x, y } = await p.evaluate(
    ([name, dx, dy]) => {
      const a = (window as any).__rivendellBoard;
      const st = a.getAppState();
      const f = a.getSceneElements().find((e: any) => e.name === name);
      const z = st.zoom.value;
      return { x: (f.x + Number(dx) + st.scrollX) * z, y: (f.y + Number(dy) + st.scrollY) * z };
    },
    [frameName, dx, dy] as const,
  );
  const before = await p.evaluate(() => (window as any).__rivendellBoard.getSceneElements().filter((e: any) => e.type === "text").length);
  await p.evaluate(() => {
    const a = (window as any).__rivendellBoard;
    a.updateScene({ appState: { currentItemFontSize: 36, currentItemStrokeColor: "#1e3a8a" } });
    a.setActiveTool({ type: "text" });
  });
  await p.mouse.click(b.x + x, b.y + y);
  await p.waitForTimeout(200);
  await p.keyboard.type(text);
  await p.waitForTimeout(100);
  if (process.env.SHOT_DEBUG) {
    await p.screenshot({ path: `${out}/../debug-write.png` });
    console.log("debug", x, y, await p.evaluate(() => { const a = (window as any).__rivendellBoard; const st = a.getAppState(); return JSON.stringify({ tool: st.activeTool.type, editing: !!st.editingTextElement, newEl: st.newElement?.type ?? null }); }));
  }
  await p.keyboard.press("Escape");
  await p.waitForTimeout(200);
  const after = await p.evaluate(() => (window as any).__rivendellBoard.getSceneElements().filter((e: any) => e.type === "text").length);
  if (after !== before + 1) console.log("the student's text did not land:", text);
}
await pc.evaluate(() => {
  const a = (window as any).__rivendellBoard;
  a.scrollToContent(a.getSceneElements().find((e: any) => e.name === "Fiscal multiplier"), { fitToViewport: true, viewportZoomFactor: 0.9 });
});
await pc.waitForTimeout(500);
await write(pc, "Fiscal multiplier", 40, 130, "a)  Y = 100 + 0.8Y + 200 + 300");
await write(pc, "Fiscal multiplier", 40, 190, "     0.2Y = 600   →   Y* = 3000");
await write(pc, "Fiscal multiplier", 40, 290, "b)  k = 1 / (1 − 0.8) = 4");
chat.say({ kind: "user", text: "Check my work (confidence 3/4)" });
tutorSays(chat, "◐ **Partly correct.** (a) is right: Y* = 3000. In (b) check the arithmetic: 1 − 0.8 = 0.2, so k = 1/0.2 = ?");
await tool("board_annotate", {
  frameId: "f2",
  notes: [
    { text: "a) ✓ Y* = 3000", color: "green" },
    { text: "b) 1 − 0.8 = 0.2, so 1/0.2 is not 4", color: "red" },
    { text: "Hint: how many 0.2s fit into 1?", color: "orange" },
  ],
});
await pc.waitForTimeout(800);
await pc.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "hand" }));
await pc.evaluate(() => {
  const a = (window as any).__rivendellBoard;
  a.scrollToContent(a.getSceneElements().filter((e: any) => e.type === "frame" && e.name !== "Keynesian cross"), { fitToViewport: true, viewportZoomFactor: 0.92 });
});
await pc.waitForTimeout(700);
await pc.screenshot({ path: `${out}/lesson.png` });
await pc.evaluate(() => {
  const a = (window as any).__rivendellBoard;
  a.scrollToContent(a.getSceneElements().find((e: any) => e.name === "Keynesian cross"), { fitToViewport: true, viewportZoomFactor: 0.9 });
});
await pc.waitForTimeout(700);
await pc.screenshot({ path: `${out}/explain.png` });

// the same lesson on two screens: the tablet writes, the PC reads
const pad = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, hasTouch: true })).newPage();
const padChat = await open(pad, `${srv.url}/?board`);
await pad.waitForSelector(".board-rail");
padChat.status("ready");
tutorSays(padChat, "◐ Partly correct. (a) is right: Y* = 3000. In (b) check the arithmetic: 1 − 0.8 = 0.2, so k = 1/0.2 = ?");
await pad.waitForTimeout(1200);
await pad.evaluate(() => {
  const a = (window as any).__rivendellBoard;
  a.scrollToContent(a.getSceneElements().filter((e: any) => e.type === "frame" && e.name !== "Keynesian cross"), { fitToViewport: true, viewportZoomFactor: 0.85 });
});
await pad.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "hand" }));
await pad.waitForTimeout(600);
await pad.screenshot({ path: `${out}/tablet.png` });
await pc.waitForSelector(".desk-note");
await pc.waitForTimeout(800);
await pc.evaluate(() => {
  const a = (window as any).__rivendellBoard;
  a.scrollToContent(a.getSceneElements().filter((e: any) => e.type === "frame" && e.name !== "Keynesian cross"), { fitToViewport: true, viewportZoomFactor: 0.92 });
});
await pc.waitForTimeout(600);
await pc.screenshot({ path: `${out}/desk.png` });

await tutor.close();
await browser.close();
await srv.close();
console.log("saved to", out);
process.exit(0);
