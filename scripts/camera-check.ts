// Live check: the tutor's new frames scroll into view but never change the zoom the student chose.
// `npx tsx scripts/camera-check.ts`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-cam-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
await page.goto(srv.url);
await page.fill(".topbar input", "Elasticity");
await page.click(".topbar button.primary");
await page.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
const call = (name: string, args: Record<string, unknown>) => tutor.callTool({ name, arguments: args });
const state = () =>
  page.evaluate(`(() => {
    const a = window.__rivendellBoard, st = a.getAppState(), z = st.zoom.value;
    const f = a.getSceneElements().filter((e) => e.type === "frame").at(-1);
    const top = (f.y + st.scrollY) * z, bottom = (f.y + f.height + st.scrollY) * z;
    return "zoom " + z.toFixed(2) + " | newest frame '" + f.name + "' on screen from " + Math.round(top) + " to " + Math.round(bottom) + " px (screen " + st.height + ")";
  })()`);

await call("board_new_frame", { kind: "explain", title: "Welcome" });
await page.waitForTimeout(900);
console.log("1. first frame        ", await state());
await page.evaluate(`window.__rivendellBoard.updateScene({ appState: { zoom: { value: 0.6 } } })`);
console.log("2. student zooms out  ", await state());
for (let i = 0; i < 3; i++) {
  await call("board_new_frame", { kind: i === 2 ? "task" : "explain", title: `Step ${i + 1}` });
  await call("board_text", { text: "Some text on this step, long enough to be a line or two." });
}
await page.waitForTimeout(900);
console.log("3. three frames later ", await state());
await browser.close();
await srv.close();
