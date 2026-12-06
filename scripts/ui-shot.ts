// Screenshot the UI without an agent: `npx tsx scripts/ui-shot.ts OUT.png [chat-right]`.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { startServer } from "../src/server/index";

process.env.RIVENDELL_HOME ??= mkdtempSync(path.join(tmpdir(), "rivendell-shot-"));
const out = process.argv[2] ?? "shot.png";
const chrome = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null } as Parameters<typeof startServer>[0]);
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
if (process.argv.includes("chat-right")) await page.addInitScript(() => localStorage.setItem("rivendell.chatSide", "right"));
await page.goto(srv.url);
await page.waitForSelector(".ent-strip");
await page.waitForTimeout(1500);
await page.screenshot({ path: out });
await browser.close();
await srv.close();
