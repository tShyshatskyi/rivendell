// Live check with the real tutor: start a lesson, switch the Claude account in the middle (from Settings' API), and
// see the tutor go on with the same lesson on the other login. Uses this computer's real Claude logins (read only:
// it never signs in); the library is a temporary one. `npx tsx scripts/account-check.ts OUT_DIR`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-account-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, remoteHost: null });
const t0 = Date.now();
const log = (...a: unknown[]) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

const accounts = (await (await fetch(`${srv.url}/api/claude`)).json()) as { accounts: { id: string; plan?: string; signedIn: boolean; email?: string }[]; current: string };
log("accounts:", accounts.accounts.map((a) => `${a.id} ${a.plan ?? "?"} ${a.signedIn ? "signed in" : "-"} ${a.email ? "(email known)" : ""}`), "current:", accounts.current);
const other = accounts.accounts.find((a) => a.signedIn && a.id !== accounts.current);
if (!other) throw new Error("needs two signed-in Claude logins");

const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.on("pageerror", (e) => log("PAGE ERROR", e.message));
await page.goto(srv.url);
await page.fill(".topic input", "Price elasticity of demand");
await page.click("text=Start lesson");
await page.waitForSelector(".msg.agent", { timeout: 120_000 });
await page.waitForFunction(() => !document.querySelector(".thinking"), undefined, { timeout: 120_000 });
const before = await page.$$eval(".msg.agent", (els) => els.length);
log("first reply:", (await page.locator(".msg.agent").last().textContent())?.slice(0, 160));

// the student answers, and while the tutor is working the account changes
await page.fill(".chat textarea, .chat input[type=text]", "I know elasticity is about how much quantity reacts to price, but not the formula.");
await page.keyboard.press("Enter");
await page.waitForTimeout(1500);
const r = (await (await fetch(`${srv.url}/api/claude`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: other.id }) })).json()) as { applied: string };
log("switch to", other.id, "->", r.applied);
await page.waitForFunction(() => [...document.querySelectorAll(".msg.info")].some((e) => e.textContent?.includes("now runs on")), undefined, { timeout: 180_000 });
log("notice:", await page.locator(".msg.info").last().textContent());
await page.waitForFunction((n) => document.querySelectorAll(".msg.agent").length > n + 1 && !document.querySelector(".thinking"), before, { timeout: 180_000 });
log("after the switch the tutor says:", (await page.locator(".msg.agent").last().textContent())?.slice(0, 300));
log("now current:", ((await (await fetch(`${srv.url}/api/claude`)).json()) as { current: string }).current);
await page.screenshot({ path: `${out}/account-switch.png` });

// put the choice back as it was
await fetch(`${srv.url}/api/claude`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: accounts.current }) });
await browser.close();
await srv.close();
