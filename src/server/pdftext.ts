// Text of PDF pages for the agent, with pdf.js in Node (no system tools such as pdftoppm needed).
import { readFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export const MAX_PAGES_PER_CALL = 15;

/** "1-3,5" → [1,2,3,5], clamped to the document and capped per call. Undefined = from page 1. */
export function parsePages(spec: string | undefined, numPages: number): number[] {
  if (!spec || !spec.trim()) return Array.from({ length: Math.min(numPages, MAX_PAGES_PER_CALL) }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (const part of spec.split(",").map((p) => p.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error(`Bad page spec "${part}": use e.g. "3", "1-5" or "2,4,7-9"`);
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a > numPages) throw new Error(`Page ${a} does not exist: the PDF has ${numPages} pages`);
    for (let p = a; p <= Math.min(b, numPages); p++) if (p >= 1) pages.add(p);
  }
  return [...pages].sort((x, y) => x - y).slice(0, MAX_PAGES_PER_CALL);
}

export async function pdfText(file: string, pagesSpec?: string): Promise<{ numPages: number; text: string }> {
  const data = new Uint8Array(await readFile(file));
  const task = getDocument({ data, useSystemFonts: true });
  const doc = await task.promise;
  try {
    const pages = parsePages(pagesSpec, doc.numPages);
    const parts: string[] = [];
    for (const n of pages) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        text += item.str + (item.hasEOL ? "\n" : " ");
      }
      parts.push(`--- page ${n} ---\n${text.replace(/[ \t]+\n/g, "\n").trim() || "(no text on this page: it is probably a picture; show it with board_slide and look at it with board_snapshot)"}`);
    }
    return { numPages: doc.numPages, text: parts.join("\n\n") };
  } finally {
    await task.destroy();
  }
}
