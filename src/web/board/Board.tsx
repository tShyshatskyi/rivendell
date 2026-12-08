// The whiteboard: an Excalidraw canvas driven by server ops, and the source of snapshots.
import { scrollFor, startZoom, type Box, type Insets } from "./camera";
import { PEN_COLORS, PenMenu, penAppState, type PenStyle } from "./PenMenu";
import { isDrawTool, penTouchAction, pinchView, type PinchStart } from "./penTouch";
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { Excalidraw, convertToExcalidrawElements, exportToBlob, CaptureUpdateAction } from "@excalidraw/excalidraw";
import { parseMermaidToExcalidraw } from "@excalidraw/mermaid-to-excalidraw";
import "@excalidraw/excalidraw/index.css";
import { WORK_TITLE, type BoardOp, type Region } from "../../shared/protocol";
import { renderPdfPage } from "./pdf";
import { applyOps, elementsInFrame, elementsInRegion, mergeMirror, sceneChanges, studentWorkRegion, tutorLockChanges, type ApplyDeps, type El, type FileData, type Scene } from "./applyOp";
import { readPref, writePref } from "../prefs";

type Api = Parameters<NonNullable<React.ComponentProps<typeof Excalidraw>["excalidrawAPI"]>>[0];

export type BoardHandle = {
  apply(ops: BoardOp[]): Promise<void>;
  snapshot(frameId: string, region?: Region): Promise<{ png: string; bounds: Region }>;
  /** Where the student drew or wrote since `since` (ms); null if nowhere. */
  workRegion(since: number): Region | null;
  /** Where a frame is on the board, if it is there. */
  frameBox(frameId: string): Region | null;
  reset(): void;
  /** The desk: take the tablet's board (reset: replace everything). */
  mirror(elements: unknown[], files: Record<string, unknown> | undefined, reset: boolean): void;
  /** The desk: move the view to the frame the tutor is on. */
  follow(frameId: string): void;
  /** Bring a frame (default: the newest) back into the clear part of the screen, e.g. after a panel opened over it. */
  reveal(frameId?: string | null): void;
  /** What changed since the last call, for the server (the screen that edits the board). */
  changes(): { elements: unknown[]; files: Record<string, unknown> };
  /** Forget what was sent: everything counts as changed next time. */
  resendAll(): void;
};

const deps: ApplyDeps = {
  convert: (skeleton) => convertToExcalidrawElements(skeleton as never, { regenerateIds: false }) as unknown as El[],
  async mermaid(code) {
    const { elements, files } = await parseMermaidToExcalidraw(code, { themeVariables: { fontSize: "22px" } });
    return {
      elements: convertToExcalidrawElements(elements as never, { regenerateIds: true }) as unknown as El[],
      files: (files ?? {}) as unknown as Record<string, FileData>,
    };
  },
  svgToDataUrl: (svg) => "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg))),
  pdfPage: renderPdfPage,
};

/** Text sizes are measured when elements are made; measured in a fallback font they come out too narrow and the
 *  handwriting is cut off. Load the board fonts (Latin and Cyrillic) once before the first measurement. */
let fontsReady: Promise<unknown> | null = null;
const boardFonts = () =>
  (fontsReady ??= Promise.all(["20px Excalifont", "20px Xiaolai", "20px Virgil"].map((f) => document.fonts.load(f, "Aa Чч Її")))
    .then(() => document.fonts.ready)
    .catch(() => undefined));

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Locks the tutor's drawings while the eraser is in hand, frees them otherwise (outside the undo history). */
function syncTutorLocks(a: Api, tool: string) {
  lastTool.current = tool;
  const changed = tutorLockChanges(a.getSceneElements() as unknown as El[], tool);
  if (!changed.length) return;
  const byId = new Map(changed.map((e) => [e.id, e]));
  a.updateScene({
    elements: a
      .getSceneElementsIncludingDeleted()
      .map((e) => (byId.has(e.id) ? { ...e, locked: byId.get(e.id)!.locked, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) } : e)) as never,
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}
const lastTool = { current: "" };

export function Board({
  ref,
  onTaskFrame,
  onSceneChange,
  readOnly = false,
  insets = { left: 70, top: 90, right: 20, bottom: 70 },
  children,
}: {
  /** Screen pixels the camera keeps clear (toolbar, side buttons, banners) when it shows the tutor's work. */
  insets?: Insets;
  /** The desk shows the tablet's board without editing it. */
  readOnly?: boolean;
  ref: Ref<BoardHandle>;
  /** The frame the student now works in (a task or their own space); null when the tutor moved on to a new explanation. */
  onTaskFrame(id: string | null): void;
  /** Every change of the scene (strokes, tutor drawings), for saving the lesson. */
  onSceneChange?(elements: readonly { id: string; type: string; version?: number; isDeleted?: boolean; fileId?: string | null }[], files: Record<string, unknown>): void;
  children?: ReactNode;
}) {
  const [api, setApi] = useState<Api | null>(null);
  const apiRef = useRef<Api | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const sent = useRef({ versions: new Map<string, number>(), files: new Set<string>() });
  /** The desk was told to follow a frame its mirror doesn't have yet. */
  const pendingFollow = useRef<string | null>(null);
  /** The board's zoom was set once (when the first frame came); after that only the student changes it. */
  const zoomSet = useRef(false);
  const insetsRef = useRef(insets);
  insetsRef.current = insets;
  const glide = useRef(0);
  /** Show `target` (and `also` when both fit) by scrolling; the zoom stays the student's. */
  const showBox = (a: Api, target: Box, also?: Box) => {
    const st = a.getAppState();
    let zoom: number = st.zoom.value;
    if (!zoomSet.current) {
      zoomSet.current = true;
      zoom = startZoom(st, insetsRef.current, Math.max(target.w, 1100));
    }
    const view = { scrollX: st.scrollX, scrollY: st.scrollY, zoom, width: st.width, height: st.height };
    const to = scrollFor(view, insetsRef.current, target, also) ?? (zoom !== st.zoom.value ? { scrollX: st.scrollX, scrollY: st.scrollY } : null);
    if (!to) return;
    const from = { x: st.scrollX, y: st.scrollY };
    const t0 = performance.now();
    cancelAnimationFrame(glide.current);
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 350);
      const e = 1 - (1 - k) ** 3;
      a.updateScene({ appState: { scrollX: from.x + (to.scrollX - from.x) * e, scrollY: from.y + (to.scrollY - from.y) * e, zoom: { value: zoom } } as never, captureUpdate: CaptureUpdateAction.NEVER });
      if (k < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  };
  const boxOf = (e: { x: number; y: number; width: number; height: number }): Box => ({ x: e.x, y: e.y, w: e.width, h: e.height });
  const scrollTo = (a: Api, frameId: string) => {
    const frame = a.getSceneElements().find((e) => e.id === frameId);
    if (!frame) return false;
    showBox(a, boxOf(frame));
    return true;
  };
  const pendingBeforeApi = useRef<(() => void)[]>([]);
  const boardRef = useRef<HTMLDivElement>(null);
  /** The tool in hand (Excalidraw's style panel is hidden while it is the pen: the pen menu replaces it). */
  const [tool, setTool] = useState("");
  const [penStyle, setPenStyle] = useState<PenStyle>(() => {
    try {
      const v = JSON.parse(localStorage.getItem("rivendell.pen") ?? "null");
      if (v && typeof v.color === "string" && typeof v.width === "number") return { color: v.color, width: v.width, marker: !!v.marker };
    } catch {
      /* the default below */
    }
    return { color: PEN_COLORS[0], width: 1, marker: false };
  });
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const pickPen = (next: PenStyle) => {
    setPenStyle(next);
    localStorage.setItem("rivendell.pen", JSON.stringify(next));
    const a = apiRef.current;
    if (!a) return;
    a.updateScene({ appState: penAppState(next) as never, captureUpdate: CaptureUpdateAction.NEVER });
    a.setActiveTool({ type: "freedraw" });
  };
  // the pen's style as saved, once the board is there
  useEffect(() => {
    if (api && !readOnly) api.updateScene({ appState: penAppState(penStyle) as never, captureUpdate: CaptureUpdateAction.NEVER });
  }, [api]); // eslint-disable-line react-hooks/exhaustive-deps
  // tapping the pencil in the toolbar opens the pen menu under it; writing or tapping it again closes it
  useEffect(() => {
    const root = boardRef.current;
    if (!root || readOnly) return;
    const click = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      // a tap on the tool's icon also clicks its hidden radio input: that click (always exactly one) counts
      if (t?.getAttribute("data-testid") !== "toolbar-freedraw") return;
      const btn = t.closest(".ToolIcon");
      if (!btn) return;
      const b = btn.getBoundingClientRect();
      const r = root.getBoundingClientRect();
      setMenuAt((open) => (open ? null : { x: Math.round(b.left - r.left + b.width / 2), y: Math.round(b.bottom - r.top + 8) }));
    };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest(".pen-menu, .ToolIcon")) return;
      setMenuAt(null);
    };
    root.addEventListener("click", click, true);
    root.addEventListener("pointerdown", down, true);
    return () => {
      root.removeEventListener("click", click, true);
      root.removeEventListener("pointerdown", down, true);
    };
  }, [readOnly]);

  // the pen writes, one finger moves the board, two fingers zoom (see penTouch.ts)
  useEffect(() => {
    const root = boardRef.current;
    if (!root || !api || readOnly) return;
    let penSeen = localStorage.getItem("rivendell.penSeen") === "1";
    let lastDrawTool = "freedraw";
    const notePen = () => {
      if (!api.getAppState().penMode) api.updateScene({ appState: { penMode: true, penDetected: true } as never, captureUpdate: CaptureUpdateAction.NEVER });
      if (!penSeen) localStorage.setItem("rivendell.penSeen", "1");
      penSeen = true;
    };
    if (penSeen) notePen();
    const touches = new Set<number>();
    const at = new Map<number, [number, number]>();
    let pan: { id: number; x: number; y: number; sx: number; sy: number } | null = null;
    let pinch: PinchStart | null = null;
    const two = () => {
      const [a, b] = [...at.values()];
      return { center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as [number, number], dist: Math.hypot(a[0] - b[0], a[1] - b[1]) };
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        touches.add(e.pointerId);
        at.set(e.pointerId, [e.clientX, e.clientY]);
      }
      const tool = api.getAppState().activeTool.type;
      if (isDrawTool(tool)) lastDrawTool = tool;
      const act = penTouchAction(e.pointerType, tool, lastDrawTool, penSeen, touches.size);
      if (act.kind === "pen") {
        notePen();
        if (act.switchTo) {
          // this stroke is lost to the hand tool, the next one writes
          e.stopPropagation();
          api.setActiveTool({ type: act.switchTo as never });
        }
      } else if (act.kind === "pan") {
        const st = api.getAppState();
        pan = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: st.scrollX, sy: st.scrollY };
      } else {
        pan = null;
        // a second finger: zoom. Excalidraw's own pinch ignores fingers in pen mode, so pinch here
        const st = api.getAppState();
        if (e.pointerType === "touch" && touches.size === 2 && at.size === 2 && st.penMode && isDrawTool(tool)) {
          pinch = { zoom: st.zoom.value, scrollX: st.scrollX, scrollY: st.scrollY, ...two() };
          e.stopPropagation(); // Excalidraw would run its own pinch on stale finger positions and undo this one
        }
      }
    };
    const move = (e: PointerEvent) => {
      // a pen hovering over the board: be ready to write before it touches
      if (e.pointerType === "pen" && !e.buttons && api.getAppState().activeTool.type === "hand") {
        notePen();
        api.setActiveTool({ type: lastDrawTool as never });
        return;
      }
      if (e.pointerType === "touch" && at.has(e.pointerId)) at.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && at.size === 2) {
        const st = api.getAppState();
        const v = pinchView(pinch, two(), { left: st.offsetLeft, top: st.offsetTop });
        api.updateScene({ appState: { zoom: { value: v.zoom }, scrollX: v.scrollX, scrollY: v.scrollY } as never, captureUpdate: CaptureUpdateAction.NEVER });
        e.stopPropagation();
        return;
      }
      if (!pan || e.pointerId !== pan.id || touches.size !== 1) return;
      const z = api.getAppState().zoom.value;
      api.updateScene({ appState: { scrollX: pan.sx + (e.clientX - pan.x) / z, scrollY: pan.sy + (e.clientY - pan.y) / z } as never, captureUpdate: CaptureUpdateAction.NEVER });
    };
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      at.delete(e.pointerId);
      if (at.size < 2) pinch = null;
      if (pan?.id === e.pointerId) pan = null;
    };
    root.addEventListener("pointerdown", down, true);
    root.addEventListener("pointermove", move, true);
    for (const t of ["pointerup", "pointercancel"]) root.addEventListener(t, up as EventListener, true);
    return () => {
      root.removeEventListener("pointerdown", down, true);
      root.removeEventListener("pointermove", move, true);
      for (const t of ["pointerup", "pointercancel"]) root.removeEventListener(t, up as EventListener, true);
    };
  }, [api, readOnly]);

  useEffect(() => {
    apiRef.current = api;
    (window as unknown as { __rivendellBoard?: Api | null }).__rivendellBoard = api; // for the e2e script
    if (api) pendingBeforeApi.current.splice(0).forEach((f) => f());
  }, [api]);

  const whenReady = () =>
    new Promise<Api>((resolve) => {
      if (apiRef.current) resolve(apiRef.current);
      else pendingBeforeApi.current.push(() => resolve(apiRef.current!));
    });

  useImperativeHandle(ref, () => ({
    apply(ops) {
      // ops are applied strictly in order
      const run = chain.current.then(async () => {
        const a = await whenReady();
        await boardFonts();
        const scene: Scene = {
          elements: a.getSceneElementsIncludingDeleted() as unknown as El[],
          files: a.getFiles() as unknown as Record<string, FileData>,
        };
        const known = new Set(scene.elements.map((e) => e.id)); // frames already there are only being resized
        const next = await applyOps(scene, ops, deps);
        const newFiles = Object.values(next.files).filter((f) => !scene.files[f.id]);
        if (newFiles.length) a.addFiles(newFiles as never);
        // the tutor's changes stay out of the undo history: undo only takes back the student's own strokes
        a.updateScene({ elements: next.elements as never, captureUpdate: CaptureUpdateAction.NEVER });
        syncTutorLocks(a, a.getAppState().activeTool.type);
        for (const op of ops) {
          // a task's work frame is not a task of its own (the task message names both)
          if (op.op === "frame" && (op.kind === "task" || (op.kind === "space" && op.title !== WORK_TITLE)) && !known.has(op.id)) onTaskFrame(op.id);
          if (op.op === "frame" && op.kind === "explain" && !known.has(op.id)) onTaskFrame(null);
          if (op.op === "focus") {
            const frame = next.elements.find((e) => e.id === op.frameId);
            if (frame) {
              // scroll to it (with the frame it belongs to, when both fit); the zoom stays where the student put it
              const other = op.alsoShow ? next.elements.find((e) => e.id === op.alsoShow) : undefined;
              showBox(a, boxOf(frame), other ? boxOf(other) : undefined);
              if (ops.some((o) => o.op === "frame" && o.id === op.frameId && (o.kind === "task" || o.kind === "space"))) a.setActiveTool({ type: "freedraw" });
            }
          }
        }
      });
      chain.current = run.catch(() => {});
      return run;
    },
    frameBox(frameId) {
      const f = apiRef.current?.getSceneElements().find((e) => e.id === frameId);
      return f ? { x: f.x, y: f.y, w: f.width, h: f.height } : null;
    },
    workRegion(since) {
      const a = apiRef.current;
      return a ? studentWorkRegion(a.getSceneElements() as unknown as El[], since) : null;
    },
    async snapshot(frameId, region) {
      const a = await whenReady();
      const all = a.getSceneElements() as unknown as El[];
      const els = region ? elementsInRegion(all, region) : elementsInFrame(all, frameId);
      if (!els.length) throw new Error(region ? "Nothing is written in that part of the board" : `Frame ${frameId} is not on the board`);
      const blob = await exportToBlob({
        elements: els as never,
        files: a.getFiles(),
        appState: { exportBackground: true, viewBackgroundColor: "#ffffff" },
        mimeType: "image/png",
        // the tutor's look at its own graph only needs the shape (the numbers come as text): a small picture costs a
        // fraction of the tokens; the student's handwriting keeps full size so it can be read
        maxWidthOrHeight: frameId === "plot" ? 640 : 1600,
        exportPadding: 16,
      });
      // the board area the image shows: the elements' box and the padding around it
      const x0 = Math.min(...els.map((e) => Math.min(e.x, e.x + e.width)));
      const y0 = Math.min(...els.map((e) => Math.min(e.y, e.y + e.height)));
      const x1 = Math.max(...els.map((e) => Math.max(e.x, e.x + e.width)));
      const y1 = Math.max(...els.map((e) => Math.max(e.y, e.y + e.height)));
      const bounds = { x: x0 - 16, y: y0 - 16, w: x1 - x0 + 32, h: y1 - y0 + 32 };
      return { png: await blobToBase64(blob), bounds };
    },
    reset() {
      chain.current = chain.current.then(async () => {
        const a = await whenReady();
        a.updateScene({ elements: [], captureUpdate: CaptureUpdateAction.NEVER });
        a.history.clear();
        zoomSet.current = false; // a new lesson: the first frame sets the zoom again
        sent.current = { versions: new Map(), files: new Set() };
      });
    },
    mirror(elements, files, reset) {
      chain.current = chain.current.then(async () => {
        const a = await whenReady();
        if (files && Object.keys(files).length) a.addFiles(Object.values(files) as never);
        const next = mergeMirror(a.getSceneElementsIncludingDeleted() as unknown as El[], elements as El[], reset);
        a.updateScene({ elements: next as never, captureUpdate: CaptureUpdateAction.NEVER });
        if (pendingFollow.current && scrollTo(a, pendingFollow.current)) pendingFollow.current = null;
      });
    },
    reveal(frameId) {
      const a = apiRef.current;
      if (!a) return;
      const frames = a.getSceneElements().filter((e) => e.type === "frame");
      const id = frameId ?? frames[frames.length - 1]?.id;
      if (id) scrollTo(a, id);
    },
    follow(frameId) {
      chain.current = chain.current.then(async () => {
        const a = await whenReady();
        // the frame may still be on its way from the tablet
        pendingFollow.current = scrollTo(a, frameId) ? null : frameId;
      });
    },
    changes() {
      const a = apiRef.current;
      if (!a) return { elements: [], files: {} };
      return sceneChanges(a.getSceneElementsIncludingDeleted() as unknown as El[], a.getFiles() as unknown as Record<string, unknown>, sent.current);
    },
    resendAll() {
      sent.current = { versions: new Map(), files: new Set() };
    },
  }));

  return (
    <div ref={boardRef} className={tool === "freedraw" ? "board pen-in-hand" : "board"}>
      {menuAt && <PenMenu at={menuAt} style={penStyle} onPick={pickPen} onClose={() => setMenuAt(null)} />}
      {children}
      <Excalidraw
        excalidrawAPI={(a) => setApi(a)}
        viewModeEnabled={readOnly}
        onChange={(els, state, files) => {
          // the eraser must not take the tutor's drawings; any other tool may pick them on purpose
          if (state.activeTool.type !== lastTool.current && apiRef.current) syncTutorLocks(apiRef.current, state.activeTool.type);
          if (state.activeTool.type !== tool) setTool(state.activeTool.type);
          onSceneChange?.(els as never, files as unknown as Record<string, unknown>);
        }}
        initialData={{ appState: { viewBackgroundColor: "#fdfcf8", currentItemStrokeWidth: 1, currentItemRoughness: 0 } }}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false } }}
      />
    </div>
  );
}
