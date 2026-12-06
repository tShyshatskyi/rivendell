// Renders a plot spec (JSON file) to PNG exactly as the board shows it: `npx tsx scripts/plot-shot.ts spec.json out.png`
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { plotToSvg } from "../src/server/render/plot";
const [specPath, out] = process.argv.slice(2);
const { svg, width, height } = plotToSvg(JSON.parse(readFileSync(specPath, "utf8")));
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
// an <img>, like the board: no page fonts reach inside the SVG
await page.setContent(`<body style="margin:0"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"></body>`);
await page.waitForTimeout(300);
await page.screenshot({ path: out });
await browser.close();
