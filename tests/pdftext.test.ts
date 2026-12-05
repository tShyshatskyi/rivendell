import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parsePages, pdfText } from "../src/server/pdftext";

/** Builds a small valid PDF with one line of text per page. */
function makePdf(pages: string[]): Buffer {
  const objs: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((text, i) => {
    const pid = 4 + i * 2;
    const stream = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;
    objs[pid] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pid + 1} 0 R >>`;
    objs[pid + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = Buffer.byteLength(out);
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

describe("parsePages", () => {
  it("parses ranges and lists, clamps to the document", () => {
    expect(parsePages("1-3", 10)).toEqual([1, 2, 3]);
    expect(parsePages("2,5,7-8", 10)).toEqual([2, 5, 7, 8]);
    expect(parsePages("9-20", 10)).toEqual([9, 10]);
    expect(parsePages(undefined, 3)).toEqual([1, 2, 3]);
  });
  it("caps one call at 15 pages", () => {
    expect(parsePages("1-40", 50)).toHaveLength(15);
  });
  it("rejects nonsense", () => {
    expect(() => parsePages("abc", 10)).toThrow();
    expect(() => parsePages("12", 10)).toThrow();
  });
});

describe("pdfText", () => {
  it("extracts text per page", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "pdf-"));
    const file = path.join(dir, "slides.pdf");
    writeFileSync(file, makePdf(["IS curve", "LM curve", "Fiscal policy"]));
    const r = await pdfText(file, "2-3");
    expect(r.numPages).toBe(3);
    expect(r.text).toContain("--- page 2 ---");
    expect(r.text).toContain("LM curve");
    expect(r.text).toContain("Fiscal policy");
    expect(r.text).not.toContain("IS curve");
  });
});
