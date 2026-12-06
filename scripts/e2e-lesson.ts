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
/** Zoom the board to fit everything, screenshot, then return to where we were is not needed for the test. */
async function shotAll(page: Page, name: string) {
  await page.evaluate(() => {
    const api = (window as unknown as { __rivendellBoard?: { scrollToContent(t?: unknown, o?: unknown): void; getSceneElements(): unknown[] } }).__rivendellBoard;
    api?.scrollToContent(api.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.95, canvasOffsets: { left: 240, top: 80 } });
  });
  await page.waitForTimeout(600);
  await shot(page, name);
}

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
    await shotAll(page, "2-explanation.png");
    note(`tutor: ${(await lastAgentText(page)).slice(0, 600)}`);
    const tools = await page.$$eval(".tool", (els) => els.map((e) => (e as HTMLElement).innerText));
    if (!(await page.$eval(".actions button.primary", (b) => !(b as HTMLButtonElement).disabled))) await page.keyboard.press("Escape");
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
    // find the task frame on screen so the strokes land inside it
    const rect = await page.evaluate(() => {
      type A = { getSceneElements(): { type: string; x: number; y: number; width: number; height: number; name?: string }[]; getAppState(): { scrollX: number; scrollY: number; zoom: { value: number }; offsetLeft: number; offsetTop: number } };
      const api = (window as unknown as { __rivendellBoard?: A }).__rivendellBoard!;
      const frames = api.getSceneElements().filter((e) => e.type === "frame");
      const f = frames[frames.length - 1];
      const st = api.getAppState();
      const z = st.zoom.value;
      return { x: (f.x + st.scrollX) * z + st.offsetLeft, y: (f.y + st.scrollY) * z + st.offsetTop, width: f.width * z, height: f.height * z };
    });
    const cx = rect.x + rect.width * 0.55;
    const cy = rect.y + rect.height * 0.7;
    const stroke = async (pts: [number, number][]) => {
      await page.mouse.move(cx + pts[0][0], cy + pts[0][1]);
      await page.mouse.down();
      for (const [x, y] of pts.slice(1)) await page.mouse.move(cx + x, cy + y, { steps: 4 });
      await page.mouse.up();
    };
    await stroke([[-200, -120], [-120, -40], [-40, 40], [40, 120]]); // IS
    await stroke([[-120, -120], [-40, -40], [40, 40], [120, 120]]); // IS'
    await stroke([[-40, -80], [20, -80], [0, -95], [20, -80], [0, -65]]); // arrow
    // and a typed answer line (Excalidraw text tool) so the tutor has something gradable
    await page.keyboard.press("t");
    await page.mouse.click(rect.x + rect.width * 0.1, rect.y + rect.height * 0.62);
    await page.keyboard.type("my answers: a) movement along IS  b) IS shifts right  c) IS shifts left  d) movement along IS", { delay: 5 });
    await page.keyboard.press("Escape");
    note("drew an answer on the board");
    await shot(page, "4-answer.png");

    // 4) check with confidence 3 (fill the answer box if the task has one)
    if (await page.$(".answer-box input")) {
      await page.fill(".answer-box input", "0");
      note(`answer box: ${await page.$eval(".answer-box label", (l) => (l as HTMLElement).innerText)}`);
    }
    const tCheck = Date.now();
    const before = await agentCount(page);
    await page.click(".actions button.primary");
    await page.click("text=Fairly sure");
    await waitFor(page, "first feedback text", async () => (await agentCount(page)) > before, 180000);
    note(`check → first text: ${((Date.now() - tCheck) / 1000).toFixed(1)}s`);
    await page.waitForTimeout(3500);
    const wait = await page.$(".wait-card");
    note(`wait card during check: ${wait ? (await wait.innerText()).replace(/\s+/g, " ").slice(0, 160) : "none"}`);
    if (wait && (await page.$(".wait-card input"))) {
      await page.fill(".wait-card input", "the direction of the shift in c)");
      await page.click(".wait-card button[type=submit]");
    }
    await waitIdle(page, "check finished");
    note(`feedback: ${(await lastAgentText(page)).slice(0, 600)}`);
    await shot(page, "5-feedback.png");
    await shotAll(page, "6-whole-board.png");
    note(`first board op after request: ${(firstBoardOp / 1000).toFixed(1)}s`);

    // 5) Next: instant if the helper has the step ready
    const quick = await page.$$eval(".quick", (els) => els.map((e) => (e as HTMLElement).innerText));
    note(`quick verdicts: ${quick.join(" | ") || "none"}`);
    const framesBefore = await page.evaluate(() => (window as unknown as { __rivendellBoard: { getSceneElements(): { type: string }[] } }).__rivendellBoard.getSceneElements().filter((e) => e.type === "frame").length);
    // a real student spends minutes on a task: give the helper time to prepare the next step
    const pause = Number(process.env.E2E_NEXT_PAUSE_MS ?? 90000);
    note(`waiting ${pause / 1000}s before Next (student working)`);
    await page.waitForTimeout(pause);
    const tNext = Date.now();
    await page.click("text=Next");
    await waitFor(
      page,
      "next step on board",
      async () =>
        (await page.evaluate(() => (window as unknown as { __rivendellBoard: { getSceneElements(): { type: string }[] } }).__rivendellBoard.getSceneElements().filter((e) => e.type === "frame").length)) > framesBefore + 1,
      240000,
    );
    note(`Next → new frames on board: ${((Date.now() - tNext) / 1000).toFixed(1)}s`);
    await waitIdle(page, "after next");
    note(`after next: ${(await lastAgentText(page)).slice(0, 400)}`);
    await shot(page, "7-next.png");
    await shotAll(page, "8-whole-board.png");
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
