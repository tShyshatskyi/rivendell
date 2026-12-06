// Renders one page of a PDF (served by the Rivendell server) to a PNG data URL with pdf.js.
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const docs = new Map<string, Promise<pdfjs.PDFDocumentProxy>>();
const RENDER_WIDTH = 1800; // px, sharp enough to zoom in on the board

function openPdf(url: string): Promise<pdfjs.PDFDocumentProxy> {
  let doc = docs.get(url);
  if (!doc) {
    doc = pdfjs.getDocument({ url }).promise;
    docs.set(url, doc);
    doc.catch(() => docs.delete(url));
  }
  return doc;
}

/** How many pages a PDF has. */
export async function pdfPageCount(url: string): Promise<number> {
  return (await openPdf(url)).numPages;
}

export async function renderPdfPage(url: string, page: number): Promise<{ dataURL: string; width: number; height: number }> {
  const pdf = await openPdf(url);
  if (page < 1 || page > pdf.numPages) throw new Error(`Page ${page} does not exist (the PDF has ${pdf.numPages} pages)`);
  const p = await pdf.getPage(page);
  const base = p.getViewport({ scale: 1 });
  const viewport = p.getViewport({ scale: RENDER_WIDTH / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await p.render({ canvas, viewport }).promise;
  return { dataURL: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
}
