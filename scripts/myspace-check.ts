// Live check: where "My space" lands and whether each screen shows it, alone and with a tablet as the board.
// `npx tsx scripts/myspace-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-space-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const pc = await (await browser.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
const pad = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true })).newPage();

/** Frames, and how much of each the screen shows. */
const view = (p: Page) =>
  p.evaluate(() => {
    const a = (window as any).__rivendellBoard;
    const st = a.getAppState();
    const z = st.zoom.value;
    const vx0 = -st.scrollX, vy0 = -st.scrollY, vx1 = vx0 + st.width / z, vy1 = vy0 + st.height / z;
    return a
      .getSceneElements()
      .filter((e: any) => e.type === "frame")
      .map((e: any) => {
        const ix = Math.max(0, Math.min(e.x + e.width, vx1) - Math.max(e.x, vx0));
        const iy = Math.max(0, Math.min(e.y + e.height, vy1) - Math.max(e.y, vy0));
        return `${e.name} @(${Math.round(e.x)},${Math.round(e.y)}) ${Math.round(e.width)}x${Math.round(e.height)} shown ${Math.round((100 * ix * iy) / (e.width * e.height))}%`;
      })
      .concat([`zoom ${z.toFixed(2)}`]);
  });

await pc.goto(srv.url);
await pc.fill(".topbar input", "Demand and elasticity");
await pc.click(".topbar button.primary");
await pc.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "explain", title: "Welcome — Demand, Elasticity & Tax Incidence" } });
await tutor.callTool({ name: "board_add_text", arguments: { text: "Today: demand, elasticity, and who pays a tax." } }).catch(() => {});
await pc.waitForTimeout(800);

// alone: My space from the chat
await pc.click('button:has-text("My space")');
await pc.waitForTimeout(1500);
console.log("PC alone:", await view(pc));
await pc.screenshot({ path: path.join(out, "space-alone.png") });

// with the tablet as the board: My space from the rail
await pad.goto(`${srv.url}/?board`);
await pad.waitForSelector(".board-rail");
await pad.waitForTimeout(1500);
await pad.click('.board-rail button:has-text("My space")');
await pad.waitForTimeout(1800);
console.log("tablet:", await view(pad));
console.log("PC desk:", await view(pc));
await pad.screenshot({ path: path.join(out, "space-tablet.png") });
await pc.screenshot({ path: path.join(out, "space-desk.png") });

// a big monitor alone: both frames
await pad.close();
await pc.close();
const big = await (await browser.newContext({ viewport: { width: 2200, height: 1200 } })).newPage();
await big.goto(srv.url);
await big.waitForSelector(".board canvas.interactive");
await big.waitForTimeout(1500);
await big.click('.board-rail button:has-text("My space")').catch(async () => big.click('button:has-text("My space")'));
await big.waitForTimeout(1500);
console.log("big screen:", await view(big));
await big.screenshot({ path: path.join(out, "space-big.png") });

await browser.close();
await srv.close();
