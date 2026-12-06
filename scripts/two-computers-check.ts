// Live check of one library on two computers (as with Google Drive): the PC runs a lesson, the laptop sees it, the PC
// hands it over, the laptop continues it with the board and chat. Both servers share one temporary library folder.
// `npx tsx scripts/two-computers-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-2pc-"));
const { startServer } = await import("../src/server/index");
const pcSrv = await startServer({ port: 0, startAgent: false, remoteHost: "pc.example.ts.net", computerName: "DESKTOP-PC" });
const yogaSrv = await startServer({ port: 0, startAgent: false, remoteHost: null, computerName: "YOGA-7" });
const log = (...a: unknown[]) => console.log(...a);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const pc = await (await browser.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
const yoga = await (await browser.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
for (const [n, p] of [["PC", pc], ["YOGA", yoga]] as const) p.on("pageerror", (e) => log(n, "PAGE ERROR", e.message));
const strokes = (p: Page) => p.evaluate(() => (window as any).__rivendellBoard.getSceneElements().filter((e: any) => !e.isDeleted && e.type === "freedraw").length) as Promise<number>;

// 1. a lesson on the PC, with a tutor frame and a stroke
await pc.goto(pcSrv.url);
await pc.fill(".topbar input", "IS-LM");
await pc.click(".topbar button.primary");
await pc.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${pcSrv.url}/mcp`)));
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "task", title: "IS curve", statement: "Derive the IS curve." } });
await pc.waitForTimeout(800);
await pc.evaluate(() => (window as any).__rivendellBoard.setActiveTool({ type: "freedraw" }));
const b = (await pc.locator(".board canvas.interactive").boundingBox())!;
await pc.mouse.move(b.x + 500, b.y + 400);
await pc.mouse.down();
for (let i = 0; i < 12; i++) await pc.mouse.move(b.x + 500 + i * 10, b.y + 400 + Math.sin(i) * 15);
await pc.mouse.up();
await pc.waitForTimeout(3800); // the board save
log("1. PC lesson: strokes", await strokes(pc));

// 2. the laptop's Home shows it
await yoga.goto(yogaSrv.url);
await yoga.waitForSelector(".elsewhere-item", { timeout: 8000 });
log("2. laptop sees:", (await yoga.locator(".elsewhere").innerText()).replace(/\s+/g, " "));
await yoga.screenshot({ path: path.join(out, "2pc-1-seen.png") });

// 3. hand over from the PC
await pc.click('button[aria-label="Continue on another computer"]');
await pc.waitForSelector(".elsewhere-item", { timeout: 8000 });
log("3. PC after hand-over:", (await pc.locator(".elsewhere").innerText()).replace(/\s+/g, " "));
await pc.screenshot({ path: path.join(out, "2pc-2-handed.png") });

// 4. the laptop continues it
await yoga.waitForSelector('.elsewhere button:has-text("Continue here")', { timeout: 8000 });
await yoga.screenshot({ path: path.join(out, "2pc-3-offer.png") });
await yoga.click('.elsewhere button:has-text("Continue here")');
await yoga.waitForSelector(".board canvas.interactive");
await yoga.waitForTimeout(2500);
const frames = await yoga.evaluate(() => (window as any).__rivendellBoard.getSceneElements().filter((e: any) => !e.isDeleted && e.type === "frame").map((e: any) => e.name));
log("4. laptop lesson:", await yoga.locator(".topbar input").getAttribute("placeholder"), "| frames", frames, "| strokes", await strokes(yoga));
await yoga.screenshot({ path: path.join(out, "2pc-4-continued.png") });

// 5. settings: the library section
await yoga.click('button[aria-label="Settings"]');
await yoga.waitForSelector("text=Library folder");
await yoga.locator(".settings").screenshot({ path: path.join(out, "2pc-5-settings.png") });
log("5. settings shows library:", await yoga.locator(".settings .field input").first().inputValue());

await browser.close();
await pcSrv.close();
await yogaSrv.close();
log("saved to", out);
