// Live check: the tutor marks the student's handwriting (circle, underline, tick), notes beside it, and a table.
// `npx tsx scripts/marks-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-marks-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: Number(process.env.W ?? 1500), height: 900 } })).newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await page.goto(srv.url);
await page.fill(".topbar input", "Fiscal multiplier");
await page.click(".topbar button.primary");
await page.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
const call = async (name: string, args: Record<string, unknown>) => {
  const r = (await tutor.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
  console.log(name.padEnd(16), r.isError ? "ERROR " + r.content[0]?.text : r.content.map((c) => c.type === "text" ? c.text : `[${c.type}]`).join(" "));
};
await call("board_new_frame", { kind: "task", title: "Fiscal multiplier" });
await call("board_text", { text: "Work it out here: a) Y*  b) k" });
await call("board_table", { header: ["", "MPC", "k"], rows: [["case A", "0.8", ""], ["case B", "0.5", ""]] });

// the student writes two lines inside the frame (text elements stand in for handwriting)
await page.evaluate(`(() => {
  const a = window.__rivendellBoard;
  const f = a.getSceneElements().find((e) => e.type === "frame");
  const mk = (id, text, dy) => ({
    id, type: "text", x: f.x + 40, y: f.y + 250 + dy, width: 420, height: 40, text, originalText: text, fontSize: 32, fontFamily: 5, strokeColor: "#1e40af",
    backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 100, angle: 0, seed: 1, version: 1, versionNonce: 1,
    isDeleted: false, groupIds: [], frameId: f.id, boundElements: null, updated: Date.now(), link: null, locked: false, textAlign: "left", verticalAlign: "top",
    containerId: null, autoResize: true, lineHeight: 1.25, baseline: 28, roundness: null, index: null,
  });
  a.updateScene({ elements: [...a.getSceneElementsIncludingDeleted(), mk("s1", "a) Y* = 3000", 0), mk("s2", "b) k = 1/(1-0.8) = 4", 60)] });
})()`);
await page.waitForTimeout(1200);
await call("board_snapshot", {});
// fractions of the snapshot image: the tutor would read them off the picture; here, from the elements' place
const frac: any = await page.evaluate(`(() => {
  const a = window.__rivendellBoard;
  const els = a.getSceneElements().filter((e) => !e.isDeleted && (e.type === "frame" || e.frameId));
  const x0 = Math.min(...els.map((e) => e.x)) - 16, y0 = Math.min(...els.map((e) => e.y)) - 16;
  const x1 = Math.max(...els.map((e) => e.x + e.width)) + 16, y1 = Math.max(...els.map((e) => e.y + e.height)) + 16;
  const box = (id, from, to) => {
    const e = els.find((x) => x.id === id);
    const l = e.x + e.width * from, r = e.x + e.width * to;
    return [(l - x0) / (x1 - x0), (e.y - y0) / (y1 - y0), (r - x0) / (x1 - x0), (e.y + e.height - y0) / (y1 - y0)];
  };
  return { ok: box("s1", 0, 1), bad: box("s2", 0.72, 0.95) };
})()`);
await call("board_mark", { marks: [{ box: frac.ok, kind: "tick" }, { box: frac.bad, kind: "circle", label: "1: 1/0.2 = 5" }] });
await call("board_annotate", { frameId: "f1", notes: [{ text: "a) ✓ Y* = 3000", color: "green" }, { text: "1 — 1/0.2 is 5, not 4", color: "red" }, { text: "Revise: the multiplier k = 1/(1−MPC), lecture 4, slide 12", color: "blue" }] });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(out, "marks.png") });
await browser.close();
await srv.close();
