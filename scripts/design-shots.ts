// Screenshots of every main screen, for a design pass: Home, a course, Settings (top and bottom), a lesson on the PC
// with a task, a choice question and a flashcard, the tablet with the tutor's panel, and a session page.
// `npx tsx scripts/design-shots.ts OUT_DIR [prefix]`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const out = process.argv[2] ?? ".";
const pre = process.argv[3] ?? "d";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-design-"));
const { startServer } = await import("../src/server/index");
const { SessionRecorder, saveSummary } = await import("../src/server/courses");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const j = (p: string, body: unknown) => fetch(`${srv.url}${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const { slug } = (await j("/api/library/courses", { title: "Microeconomics" })) as { slug: string };
for (const t of ["Elasticity", "Tax incidence", "Consumer surplus", "Price controls"]) await j(`/api/library/courses/${slug}/topics`, { title: t });
await j("/api/library/courses", { title: "Macroeconomics" });
const rec = new SessionRecorder(slug, "Elasticity");
rec.flush();
saveSummary(slug, rec.meta.id, {
  notes: "## Elasticity\n- **E = %ΔQ / %ΔP**; |E| > 1 elastic.\n- Midpoint formula: ΔQ/Q̄ ÷ ΔP/P̄.",
  topics: [{ title: "Elasticity", level: "practised", weak: ["midpoint formula"] }],
  at: new Date().toISOString(),
});

const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const shot = (p: Page, name: string, full = false) => p.screenshot({ path: path.join(out, `${pre}-${name}.png`), fullPage: full });
const laptop = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
laptop.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await laptop.goto(srv.url);
await laptop.waitForSelector(".course-card");
await shot(laptop, "1-home");
await laptop.click(`.course-card[data-slug="${slug}"] .course-open`);
await laptop.waitForSelector(".course-hero");
await shot(laptop, "2-course", true);
await laptop.click("button[aria-label*='Settings'], button[title*='Settings']");
await laptop.waitForSelector(".modal-card");
await laptop.waitForTimeout(300);
await shot(laptop, "3-settings");
await laptop.mouse.move(683, 400);
await laptop.mouse.wheel(0, 3000);
await laptop.waitForTimeout(300);
await shot(laptop, "4-settings-scrolled");
await laptop.keyboard.press("Escape");
await laptop.click("button[aria-label='Close']").catch(() => {});
await laptop.click("text=Review").catch(() => {});
await laptop.waitForTimeout(800);
await shot(laptop, "5-review");

// a lesson on the PC
await laptop.click(".brand");
await laptop.waitForSelector(".quick-lesson");
await shot(laptop, "5b-home-quick", true);
await laptop.fill(".quick-lesson input", "Tax incidence");
await laptop.click(".quick-lesson button.primary");
await laptop.waitForSelector(".board canvas.interactive");
const tutor = new Client({ name: "fake-tutor", version: "0" });
await tutor.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
await tutor.callTool({ name: "cards_add", arguments: { cards: [{ front: "Who pays more of a tax?", back: "The less elastic side", choices: ["Buyers always", "The less elastic side", "Half each"], answer: 1 }] } });
await tutor.callTool({ name: "board_new_frame", arguments: { kind: "task", title: "Who pays the tax?", statement: "Qd = 30 − P, Qs = 2P − 6, a tax t = 6 per unit.", parts: ["Find the price buyers pay", "Find the buyer's share of the tax"] } });
await laptop.waitForTimeout(1200);
await shot(laptop, "6-lesson-task");
await tutor.callTool({ name: "ask_choice", arguments: { question: "If demand is steeper, who pays more of the tax?", options: ["Buyers", "Sellers", "Half each"] } });
await laptop.waitForTimeout(800);
await shot(laptop, "7-lesson-choice");

// the tablet
const padCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
const pad = await padCtx.newPage();
await pad.goto(`${srv.url}/?board`);
await pad.waitForSelector(".board-rail");
await pad.waitForTimeout(1000);
await shot(pad, "8-tablet-closed");
await pad.click(".tutor-tab").catch(() => {});
await pad.waitForTimeout(500);
await shot(pad, "9-tablet-panel");
await pad.click('.ToolIcon:has([data-testid="toolbar-freedraw"])').catch(() => {});
await pad.waitForTimeout(300);
await shot(pad, "10-tablet-pen-menu");
await browser.close();
await srv.close();
