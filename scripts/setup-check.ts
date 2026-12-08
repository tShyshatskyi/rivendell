// Live check of the first-start setup, on a temporary library and with no Claude sign-in. It never presses
// "Open the sign-in" or "Choose…" (they open real windows on this PC): the materials folder is typed.
// `npx tsx scripts/setup-check.ts OUT_DIR`
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? ".";
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-setup-"));
process.env.RIVENDELL_CLAUDE_HOME = mkdtempSync(path.join(tmpdir(), "rv-noclaude-"));
process.env.RIVENDELL_SHOW_SETUP = "1";
const study = mkdtempSync(path.join(tmpdir(), "rv-study-"));
for (const c of ["Macroeconomics", "Statistics", "Game theory"]) mkdirSync(path.join(study, c));
const oneCourse = path.join(study, "Statistics");
writeFileSync(path.join(oneCourse, "Lecture 1.pdf"), "x");

const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
const shot = (n: string) => page.screenshot({ path: path.join(out, `setup-${n}.png`) });
let ok = true;
const expect = (cond: boolean, what: string) => {
  console.log(`${cond ? "PASS" : "FAIL"}: ${what}`);
  ok &&= cond;
};

await page.goto(srv.url);
await page.waitForSelector(".setup");
await shot("1-claude");
expect(await page.isVisible("text=Open the sign-in"), "not signed in: the sign-in steps are shown");
await page.click("text=Skip for now");
await page.waitForSelector(".setup-option");
await shot("2-library");
await page.click(".setup-option:has-text('In Google Drive')");
await page.waitForSelector(".setup-path input");
await shot("2b-library-drive");
await page.click(".setup-option:has-text('Only on this computer')");
await page.click(".setup-foot button.primary");
await page.waitForSelector(".setup-tree");
await page.fill(".setup-path input", oneCourse);
await page.locator(".setup-path input").blur();
await page.waitForSelector(".setup-warn");
expect((await page.textContent(".setup-warn"))!.includes("one level up"), "one course's folder: advice to go one level up");
await shot("3-materials-wrong");
await page.fill(".setup-path input", study);
await page.locator(".setup-path input").blur();
await page.waitForSelector(".setup-ok");
expect((await page.textContent(".setup-ok"))!.includes("3 courses"), "the right folder: 3 courses found");
await shot("3b-materials-right");
await page.click("text=Use this folder");
await page.waitForSelector("text=All set");
await shot("4-done");
await page.click(".setup-foot button.primary");
await page.waitForSelector(".setup", { state: "detached" });
const after = (await (await fetch(`${srv.url}/api/setup`)).json()) as { needed: boolean; materials: string };
expect(!after.needed, "after Start the setup doesn't come back");
expect(after.materials === study, "the materials folder is saved");
await page.reload();
await page.waitForTimeout(800);
expect(!(await page.isVisible(".setup")), "not shown again after a reload");
await browser.close();
await srv.close();
process.exit(ok ? 0 : 1);
