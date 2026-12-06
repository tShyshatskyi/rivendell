// Live check: the pen writes (even with the hand tool picked), one finger moves the board, nothing is drawn by it.
// `npx tsx scripts/pen-check.ts`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-pen-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true })).newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await page.goto(`${srv.url}/?board`);
await page.waitForSelector(".board canvas.interactive");
await page.waitForTimeout(1000);

/** A real stroke through DevTools input: a stylus (mouse events with pointerType pen) or a finger (touch events). */
const cdp = await page.context().newCDPSession(page);
const stroke = async (type: "pen" | "touch" | "hover", _id: number, from: [number, number], to: [number, number]) => {
  const pts = Array.from({ length: 9 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]);
  if (type === "pen") {
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pts[0][0], y: pts[0][1], button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: 0.5 });
    for (const [x, y] of pts.slice(1)) await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1, pointerType: "pen", force: 0.5 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to[0], y: to[1], button: "left", buttons: 0, clickCount: 1, pointerType: "pen" });
  } else if (type === "hover") {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from[0], y: from[1], buttons: 0, pointerType: "pen" });
  } else {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
    for (const [x, y] of pts.slice(1)) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
};
const state = () =>
  page.evaluate(() => {
    const a = (window as any).__rivendellBoard;
    const st = a.getAppState();
    return { tool: st.activeTool.type, penMode: st.penMode, scroll: [Math.round(st.scrollX), Math.round(st.scrollY)], ink: a.getSceneElements().filter((e: any) => e.type === "freedraw").length };
  });

await page.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "hand" }));
console.log("0. hand tool picked     ", await state());
await stroke("pen", 2, [500, 300], [650, 360]);
await page.waitForTimeout(300);
console.log("1. pen on the hand tool ", await state());
await stroke("pen", 2, [500, 400], [700, 420]);
await page.waitForTimeout(300);
console.log("2. pen again            ", await state());
await stroke("touch", 5, [600, 500], [400, 300]);
await page.waitForTimeout(300);
console.log("3. one finger drag      ", await state());
await page.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "hand" }));
await stroke("hover", 2, [500, 300], [500, 300]);
await stroke("pen", 2, [500, 450], [700, 470]);
await page.waitForTimeout(300);
console.log("4. hand, pen hovers, writes", await state());
await browser.close();
await srv.close();
