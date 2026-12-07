// Live check: what the tutor puts in a frame stays inside it (tables, long feedback, plots).
// `npx tsx scripts/overflow-check.ts [out dir]`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-ovf-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
await page.goto(srv.url);
await page.fill(".topbar input", "Tax incidence");
await page.click(".topbar button.primary");
await page.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await tutor.callTool({ name, arguments: args })) as { isError?: boolean; content: { text?: string }[] };
  console.log(name.padEnd(16), r.isError ? "ERROR " : "", (r.content[0]?.text ?? "").slice(0, 160));
  return r;
};

await call("board_new_frame", { kind: "explain", title: "Tax burden — the price wedge" });
await call("board_text", { text: "3 prices. 1 tax. That's all there is." });
await call("board_plot", { spec: { title: "Tax t = 5 creates a price wedge", xLabel: "Q", yLabel: "P", xRange: [0, 14], yRange: [0, 20], curves: [{ expr: "20 - x", label: "Demand" }, { expr: "x", label: "S", dashed: true }, { expr: "x + 5", label: "S + t" }], points: [{ x: 7.5, y: 12.5, label: "Pb = 12.5", guides: true }, { x: 7.5, y: 7.5, label: "Ps = 7.5", guides: true }] } });
await call("board_table", {
  header: ["", "Formula", "This graph", "Our problem (t=5)"],
  rows: [
    ["P* (no-tax eq.)", "where D meets S", "10", "14"],
    ["Pb (buyer price)", "where D meets S-shifted", "12.5", "16"],
    ["Ps (seller price)", "Pb − t", "7.5", "11"],
    ["Buyer burden", "Pb − P*", "2.5", "16 − 14 = 2"],
    ["Seller burden", "P* − Ps", "2.5", "14 − 11 = 3"],
    ["Total tax", "buyer + seller", "2.5 + 2.5 = 5", "2 + 3 = 5 ✓"],
  ],
});
await call("board_new_frame", { kind: "task", title: "Your turn" });
await call("board_text", { text: "Find the buyer's share of the tax when demand is Qd = 30 − P and supply is Qs = 2P − 6, t = 6." });
await call("board_annotate", {
  frameId: "f2",
  notes: [
    { text: "Right: you found the equilibrium before the tax, P* = 12, and you set up the shifted supply correctly as Qs = 2(P − 6) − 6.", color: "green" },
    { text: "1 — when you solved 30 − P = 2P − 18 you got P = 14, but 48 / 3 = 16. Check the division again: everything after it uses this number.", color: "red" },
    { text: "Revise: how a per-unit tax shifts the supply curve up by t (lecture 4, slides 12–15), and why the buyer's price is where demand meets the shifted supply.", color: "blue" },
  ],
});
await page.waitForTimeout(1500);
const report = await page.evaluate(`(() => {
  const els = window.__rivendellBoard.getSceneElements();
  const frames = els.filter((e) => e.type === "frame");
  return frames.map((f) => {
    const kids = els.filter((e) => e.frameId === f.id);
    const over = kids.filter((e) => e.x < f.x - 1 || e.y < f.y - 1 || e.x + e.width > f.x + f.width + 1 || e.y + e.height > f.y + f.height + 1);
    return f.name + ": " + kids.length + " inside, " + (over.length ? over.length + " OVERFLOW " + over.map((e) => e.type + " right by " + Math.round(e.x + e.width - f.x - f.width) + ", below by " + Math.round(e.y + e.height - f.y - f.height)).join("; ") : "all fit");
  });
})()`);
console.log((report as string[]).join("\n"));
await page.evaluate(`(() => { const a = window.__rivendellBoard; a.scrollToContent(a.getSceneElements(), { fitToViewport: true }); })()`);
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(out, "overflow.png") });
await browser.close();
await srv.close();
