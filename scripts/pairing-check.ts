// Live check of Settings → Connect a device → /pair → device listed. `npx tsx scripts/pairing-check.ts OUTDIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { startServer } from "../src/server/index";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-pair-"));
const out = process.argv[2] ?? ".";
const srv = await startServer({ port: 0, startAgent: false, remoteHost: "pc.tail1.ts.net" });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const pc = await browser.newPage({ viewport: { width: 1100, height: 720 } });
await pc.goto(srv.url);
await pc.click("button[title=Settings]");
await pc.click("text=Connect a device");
await pc.waitForSelector(".pairing img");
const code = (await pc.textContent(".pairing .code"))!.trim();
await pc.screenshot({ path: path.join(out, "settings-qr.png") });
const tablet = await browser.newPage({ viewport: { width: 800, height: 600 } });
await tablet.goto(`${srv.url}/pair#${code}`);
await tablet.screenshot({ path: path.join(out, "pair-page.png") });
await tablet.click("button[type=submit]");
await tablet.waitForURL(`${srv.url}/`);
await pc.waitForSelector(".devices li", { timeout: 5000 });
await pc.waitForSelector(".ok-text", { timeout: 5000 });
console.log("listed:", await pc.textContent(".devices"), "|", await pc.textContent(".ok-text"));
await pc.screenshot({ path: path.join(out, "settings-devices.png") });
await browser.close();
await srv.close();
