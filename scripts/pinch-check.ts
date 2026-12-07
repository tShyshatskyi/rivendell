// Live check: with the pen's tool in hand (pen mode on), two fingers still zoom and one finger still moves the board.
// `npx tsx scripts/pinch-check.ts`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-pinch-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const page = await ctx.newPage();
await page.addInitScript(`localStorage.setItem("rivendell.penSeen", "1")`);
await page.goto(srv.url);
await page.fill(".topbar input", "Elasticity");
await page.click(".topbar button.primary");
await page.waitForSelector(".board canvas.interactive");
await page.waitForTimeout(800);
await page.evaluate(`window.__rivendellBoard.setActiveTool({ type: "freedraw" })`);
const cdp = await ctx.newCDPSession(page);
const st = () => page.evaluate(`(() => { const s = window.__rivendellBoard.getAppState(); return "zoom " + s.zoom.value.toFixed(2) + " scroll " + Math.round(s.scrollX) + "," + Math.round(s.scrollY) + " penMode " + s.penMode + " tool " + s.activeTool.type; })()`);
// the student writes with the pen first (that is what turns pen mode on)
await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 600, y: 300, button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: 0.5 });
for (let i = 1; i < 10; i++) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 600 + i * 10, y: 300 + (i % 2) * 10, button: "left", buttons: 1, pointerType: "pen", force: 0.5 });
await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 690, y: 300, button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
await page.waitForTimeout(300);
console.log("start      ", await st());
const tp = (pts: [number, number][]) => pts.map(([x, y], i) => ({ x, y, id: i, radiusX: 5, radiusY: 5, force: 1 }));
// pinch out around (800, 450)
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp([[750, 450]]) });
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp([[750, 450], [850, 450]]) });
for (let d = 50; d <= 200; d += 10) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp([[800 - d, 450], [800 + d, 450]]) });
console.log("before lift", await st());
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await page.waitForTimeout(300);
console.log("after pinch", await st());
await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: tp([[700, 400]]) });
for (let d = 0; d <= 150; d += 10) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: tp([[700, 400 + d]]) });
await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
await page.waitForTimeout(300);
console.log("after drag ", await st());
const strokes = await page.evaluate(`window.__rivendellBoard.getSceneElements().filter((e) => e.type === "freedraw").length`);
console.log("freedraw strokes made by fingers:", strokes);
await browser.close();
await srv.close();
