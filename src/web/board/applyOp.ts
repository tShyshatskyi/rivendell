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

/**
 * What the tutor draws is marked. The student's undo never takes it back (the tutor's changes stay out of the undo
 * history) and the eraser can't touch it (see tutorLockChanges); selecting it on purpose still works.
 */
const TUTOR = { customData: { tutor: true } };
export const isTutorElement = (e: { [k: string]: unknown }) => !!(e.customData as { tutor?: boolean } | undefined)?.tutor;

/** The tutor's elements whose lock must change for this tool: locked while the eraser is in hand, free otherwise. */
export function tutorLockChanges<T extends { [k: string]: unknown }>(elements: readonly T[], tool: string): (T & { locked: boolean })[] {
  const lock = tool === "eraser";
  return elements.filter((e) => !e.isDeleted && isTutorElement(e) && !!e.locked !== lock).map((e) => ({ ...e, locked: lock }));
}

export async function applyOps(scene: Scene, ops: BoardOp[], deps: ApplyDeps): Promise<Scene> {
  const before = scene.elements.length;
  let elements = [...scene.elements];
  let files = { ...scene.files };
  /** ids of elements this batch loaded from a saved board: they keep their own lock state. */
  const loaded = new Set<string>();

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
        const els = deps.convert(op.skeleton).map((e) => ({ ...e, frameId: op.frameId ?? null }));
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
      case "shift":
        elements = elements.map((e) =>
          !e.isDeleted && e.y >= op.fromY && (op.minX === undefined || e.x >= op.minX) && (op.maxX === undefined || e.x < op.maxX) ? { ...e, y: e.y + op.dy } : e,
        );
        break;
      case "load": {
        // the loaded scene replaces the board: one copy of each element. (Kept as a deleted copy next to the loaded
        // one, Excalidraw may keep the deleted copy, and the next sync tells the server it was deleted.)
        const ids = new Set((op.elements as El[]).map((e) => e.id));
        elements = [...elements.filter((e) => !ids.has(e.id)).map((e) => ({ ...e, isDeleted: true })), ...(op.elements as El[])];
        for (const e of op.elements as El[]) loaded.add(e.id);
        files = { ...(op.files as Record<string, FileData>) };
        break;
      }
      case "focus":
        break; // handled by the board component (camera only)
    }
  }
  // everything new in this batch came from the tutor (frames resized in place keep their marks)
  const old = new Set(scene.elements.slice(0, before).map((e) => e.id));
  elements = elements.map((e) => (old.has(e.id) || loaded.has(e.id) || e.isDeleted ? e : { ...e, ...TUTOR }));
  // what this batch changed in place (resized frames, moved strokes, cleared boards) gets a new version, so the
  // server and the other screen take it (they keep the newest version of each element)
  const was = new Map(scene.elements.map((e) => [e.id, e]));
  elements = elements.map((e) => {
    const prev = was.get(e.id);
    if (!prev || prev === e || loaded.has(e.id)) return e;
    return { ...e, version: Number(prev.version ?? 0) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) };
  });
  return { elements, files };
}

/** The box around what the student drew or wrote since `since` (ms), with a margin; null if nothing. */
export function studentWorkRegion(elements: readonly (El | Record<string, unknown>)[], since: number, margin = 60): { x: number; y: number; w: number; h: number } | null {
  const mine = (elements as El[]).filter((e) => !e.isDeleted && !isTutorElement(e) && e.type !== "frame" && Number(e.updated ?? 0) > since);
  if (!mine.length) return null;
  const x0 = Math.min(...mine.map((e) => e.x));
  const y0 = Math.min(...mine.map((e) => e.y));
  const x1 = Math.max(...mine.map((e) => e.x + e.width));
  const y1 = Math.max(...mine.map((e) => e.y + e.height));
  return { x: x0 - margin, y: y0 - margin, w: x1 - x0 + 2 * margin, h: y1 - y0 + 2 * margin };
}

/** Everything live that overlaps a box (for snapshotting a free check). */
export function elementsInRegion(elements: readonly El[], r: { x: number; y: number; w: number; h: number }): El[] {
  return elements.filter((e) => !e.isDeleted && e.type !== "frame" && e.x < r.x + r.w && e.x + e.width > r.x && e.y < r.y + r.h && e.y + e.height > r.y);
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

/** What changed on the board since the last call (elements by version, files once), for the other screen. */
export function sceneChanges<T extends { id: string; version?: number; fileId?: unknown }>(
  elements: readonly T[],
  files: Record<string, unknown>,
  sent: { versions: Map<string, number>; files: Set<string> },
): { elements: T[]; files: Record<string, unknown> } {
  const changed = elements.filter((e) => sent.versions.get(e.id) !== (e.version ?? 0));
  for (const e of changed) sent.versions.set(e.id, e.version ?? 0);
  const newFiles: Record<string, unknown> = {};
  for (const e of elements) {
    const id = typeof e.fileId === "string" ? e.fileId : null;
    if (id && !sent.files.has(id) && files[id]) {
      newFiles[id] = files[id];
      sent.files.add(id);
    }
  }
  return { elements: changed, files: newFiles };
}

/** The desk's copy of the board after an update from the tablet: newer versions win; reset replaces everything. */
export function mergeMirror<T extends { id: string; version?: number }>(current: readonly T[], incoming: readonly T[], reset: boolean): T[] {
  if (reset) return [...incoming];
  const byId = new Map(current.map((e) => [e.id, e]));
  for (const e of incoming) {
    const had = byId.get(e.id);
    if (!had || (e.version ?? 0) >= (had.version ?? 0)) byId.set(e.id, e);
  }
  return [...byId.values()];
}

type Box = { x: number; y: number; w: number; h: number };
/** Less than half of the new writing `work` lies inside `frame`: the student wrote it elsewhere. */
/** The smallest box around both (either may be missing). */
export function unionBox(a: Box | null, b: Box | null): Box | null {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export function mostlyOutside(work: Box, frame: Box): boolean {
  const ix = Math.max(0, Math.min(work.x + work.w, frame.x + frame.w) - Math.max(work.x, frame.x));
  const iy = Math.max(0, Math.min(work.y + work.h, frame.y + frame.h) - Math.max(work.y, frame.y));
  return ix * iy < 0.5 * work.w * work.h;
}
