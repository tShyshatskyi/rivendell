// Live end-to-end check: real server + real Claude Code agent + headless Chrome.
// Usage: npx tsx scripts/e2e-lesson.ts [--course "<course folder>"] [--topic "..."] [--out <dir>]
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { startServer } from "../src/server/index";

const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
};
const course = arg("--course", "");
const topic = arg("--topic", "IS-LM: how expansionary fiscal policy shifts the IS curve and changes output and the interest rate");
const out = arg("--out", ".superpowers/e2e");
const chrome = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
mkdirSync(out, { recursive: true });

const t0 = Date.now();
const log: string[] = [];
const note = (s: string) => {
  const line = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`;
  log.push(line);
  console.log(line);
};

async function waitFor(page: Page, what: string, fn: () => Promise<boolean>, timeoutMs: number) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) {
      note(`${what} after ${((Date.now() - start) / 1000).toFixed(1)}s`);
      return true;
    }
    await page.waitForTimeout(500);
  }
  note(`TIMEOUT waiting for ${what}`);
  return false;
}

const lastAgentText = (page: Page) => page.$$eval(".msg.agent", (els) => (els.length ? (els[els.length - 1] as HTMLElement).innerText : ""));
const agentCount = (page: Page) => page.$$eval(".msg.agent", (els) => els.length);
const statusText = (page: Page) => page.$eval(".status", (el) => (el as HTMLElement).innerText);
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(out, name) });

async function waitIdle(page: Page, what: string, timeoutMs = 240000) {
  await page.waitForTimeout(1500);
  return waitFor(page, what, async () => (await statusText(page)).includes("Ready"), timeoutMs);
}

async function main() {
  const srv = await startServer({ port: 4747, dev: false });
  note(`server at ${srv.url}`);
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  page.on("console", (m) => m.type() === "error" && note(`console error: ${m.text().slice(0, 200)}`));
  page.on("pageerror", (e) => note(`page error: ${e.message.slice(0, 200)}`));
  try {
    await page.goto(srv.url);
    await page.waitForSelector(".excalidraw", { timeout: 30000 });
    note("app loaded");
    if (course) {
      await page.selectOption(".topic select", course);
      note(`course: ${course}`);
    }
    await page.fill(".topic input", topic);
    await page.click(".topic button");
    note("lesson started");

    // 1) the tutor asks what I know
    await waitIdle(page, "first reply");
    note(`tutor: ${(await lastAgentText(page)).slice(0, 400)}`);
    await shot(page, "1-intro.png");

    // 2) answer, let it teach until a task frame exists (Check enabled)
    await page.fill(".composer textarea", "I know the IS curve from the lecture but I mix up shifts vs movements. Start with a short explanation, then give me a task.");
    await page.click(".composer button[type=submit]");
    const tStart = Date.now();
    let firstBoardOp = 0;
    await waitFor(
      page,
      "first drawing",
      async () => {
        const n = await page.evaluate(() => document.querySelectorAll(".tool").length);
        if (n > 0 && !firstBoardOp) firstBoardOp = Date.now() - tStart;
        return n > 0;
      },
      180000,
    );
    await waitIdle(page, "explanation finished");
    await shot(page, "2-explanation.png");
    note(`tutor: ${(await lastAgentText(page)).slice(0, 600)}`);
    const tools = await page.$$eval(".tool", (els) => els.map((e) => (e as HTMLElement).innerText));
    note(`tool pills: ${tools.join(" | ")}`);

    let hasTask = await page.$eval(".actions button.primary", (b) => !(b as HTMLButtonElement).disabled);
    if (!hasTask) {
      await page.click("text=Next");
      await waitIdle(page, "task after Next");
      hasTask = await page.$eval(".actions button.primary", (b) => !(b as HTMLButtonElement).disabled);
    }
    await shot(page, "3-task.png");
    note(`task available: ${hasTask}`);
    if (!hasTask) throw new Error("tutor never opened a task frame");

    // 3) "write" an answer with the pen: an arrow-ish curve shift and a scribble
    const area = (await (await page.$(".board"))?.boundingBox()) ?? { x: 400, y: 120, width: 1000, height: 700 };
    const cx = area.x + area.width * 0.5;
    const cy = area.y + area.height * 0.55;
    const stroke = async (pts: [number, number][]) => {
      await page.mouse.move(cx + pts[0][0], cy + pts[0][1]);
      await page.mouse.down();
      for (const [x, y] of pts.slice(1)) await page.mouse.move(cx + x, cy + y, { steps: 4 });
      await page.mouse.up();
    };
    await stroke([[-200, -120], [-120, -40], [-40, 40], [40, 120]]); // IS
    await stroke([[-120, -120], [-40, -40], [40, 40], [120, 120]]); // IS'
    await stroke([[-40, -80], [20, -80], [0, -95], [20, -80], [0, -65]]); // arrow
    note("drew an answer on the board");
    await shot(page, "4-answer.png");

    // 4) check with confidence 3
    const tCheck = Date.now();
    const before = await agentCount(page);
    await page.click(".actions button.primary");
    await page.click("text=Fairly sure");
    await waitFor(page, "first feedback text", async () => (await agentCount(page)) > before, 180000);
    note(`check → first text: ${((Date.now() - tCheck) / 1000).toFixed(1)}s`);
    await waitIdle(page, "check finished");
    note(`feedback: ${(await lastAgentText(page)).slice(0, 600)}`);
    await shot(page, "5-feedback.png");
    note(`first board op after request: ${(firstBoardOp / 1000).toFixed(1)}s`);
  } catch (e) {
    note(`FAILED: ${(e as Error).message}`);
    await shot(page, "error.png").catch(() => {});
  } finally {
    writeFileSync(path.join(out, "log.txt"), log.join("\n"));
    await browser.close();
    await srv.close();
    process.exit(0);
  }
}

void main();
