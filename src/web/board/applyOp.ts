// Applies board ops from the server to an Excalidraw scene. Pure apart from the injected deps,
// so it is testable without a browser.
import type { BoardOp } from "../../shared/protocol";

export type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isDeleted: boolean;
  frameId?: string | null;
  [k: string]: unknown;
};
export type FileData = { id: string; dataURL: string; mimeType: string; created: number };
export type Scene = { elements: readonly El[]; files: Record<string, FileData> };

export type ApplyDeps = {
  convert(skeleton: unknown[]): El[];
  mermaid(code: string): Promise<{ elements: El[]; files?: Record<string, FileData> }>;
  svgToDataUrl(svg: string): string;
  pdfPage(url: string, page: number): Promise<{ dataURL: string; width: number; height: number }>;
};

export async function applyOps(scene: Scene, ops: BoardOp[], deps: ApplyDeps): Promise<Scene> {
  let elements = [...scene.elements];
  const files = { ...scene.files };

  for (const op of ops) {
    switch (op.op) {
      case "frame": {
        const existing = elements.findIndex((e) => e.id === op.id);
        if (existing >= 0) {
          elements[existing] = { ...elements[existing], x: op.x, y: op.y, width: op.w, height: op.h, name: op.title };
        } else {
          const [frame] = deps.convert([{ type: "frame", id: op.id, children: [], name: op.title, x: op.x, y: op.y, width: op.w, height: op.h }]);
          elements.push({ ...frame, id: op.id });
        }
        break;
      }
      case "elements": {
        const els = deps.convert(op.skeleton).map((e) => ({ ...e, frameId: op.frameId }));
        elements.push(...els);
        break;
      }
      case "image": {
        files[op.id] = { id: op.id, dataURL: deps.svgToDataUrl(op.svg), mimeType: "image/svg+xml", created: Date.now() };
        const [img] = deps.convert([{ type: "image", fileId: op.id, x: op.x, y: op.y, width: op.w, height: op.h }]);
        elements.push({ ...img, x: op.x, y: op.y, width: op.w, height: op.h, frameId: op.frameId });
        break;
      }
      case "pdf": {
        const r = await deps.pdfPage(op.url, op.page);
        files[op.id] = { id: op.id, dataURL: r.dataURL, mimeType: "image/png", created: Date.now() };
        const h = Math.round((op.w * r.height) / r.width);
        const [img] = deps.convert([{ type: "image", fileId: op.id, x: op.x, y: op.y, width: op.w, height: h }]);
        elements.push({ ...img, x: op.x, y: op.y, width: op.w, height: h, frameId: op.frameId });
        break;
      }
      case "mermaid": {
        const res = await deps.mermaid(op.code);
        const minX = Math.min(...res.elements.map((e) => e.x));
        const minY = Math.min(...res.elements.map((e) => e.y));
        elements.push(...res.elements.map((e) => ({ ...e, x: e.x - minX + op.x, y: e.y - minY + op.y, frameId: op.frameId })));
        Object.assign(files, res.files ?? {});
        break;
      }
      case "clear":
        elements = elements.map((e) => (e.frameId === op.frameId ? { ...e, isDeleted: true } : e));
        break;
      case "focus":
        break; // handled by the board component (camera only)
    }
  }
  return { elements, files };
}

/** The frame itself, its children, and any live element whose box overlaps it (e.g. strokes spilling over the edge). */
export function elementsInFrame(elements: readonly El[], frameId: string): El[] {
  const f = elements.find((e) => e.id === frameId);
  if (!f) return [];
  return elements.filter((e) => {
    if (e.isDeleted) return false;
    if (e.id === frameId || e.frameId === frameId) return true;
    return e.x < f.x + f.width && e.x + e.width > f.x && e.y < f.y + f.height && e.y + e.height > f.y;
  });
}
