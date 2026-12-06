// The whiteboard: an Excalidraw canvas driven by server ops, and the source of snapshots.
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { Excalidraw, convertToExcalidrawElements, exportToBlob, CaptureUpdateAction } from "@excalidraw/excalidraw";
import { parseMermaidToExcalidraw } from "@excalidraw/mermaid-to-excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { BoardOp } from "../../shared/protocol";
import { renderPdfPage } from "./pdf";
import { applyOps, elementsInFrame, type ApplyDeps, type El, type FileData, type Scene } from "./applyOp";
import { readPref, writePref } from "../prefs";

type Api = Parameters<NonNullable<React.ComponentProps<typeof Excalidraw>["excalidrawAPI"]>>[0];

export type BoardHandle = {
  apply(ops: BoardOp[]): Promise<void>;
  snapshot(frameId: string): Promise<string>;
  reset(): void;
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

export function Board({
  ref,
  onTaskFrame,
  onSceneChange,
  children,
}: {
  ref: Ref<BoardHandle>;
  onTaskFrame(id: string): void;
  /** Every change of the scene (strokes, tutor drawings), for saving the lesson. */
  onSceneChange?(elements: readonly { id: string; type: string; version?: number; isDeleted?: boolean; fileId?: string | null }[], files: Record<string, unknown>): void;
  children?: ReactNode;
}) {
  const [api, setApi] = useState<Api | null>(null);
  const apiRef = useRef<Api | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const pendingBeforeApi = useRef<(() => void)[]>([]);
  // Excalidraw keeps its style panel open while the pen is in hand; let the student fold it away
  const [stylesHidden, setStylesHidden] = useState(() => readPref(localStorage, "rivendell.stylesHidden", ["0", "1"] as const, "0") === "1");
  const toggleStyles = () =>
    setStylesHidden((h) => {
      writePref(localStorage, "rivendell.stylesHidden", h ? "0" : "1");
      return !h;
    });
  // Where Excalidraw's panel is (it exists only while a tool or selection has styles), so the ✕ can sit on its corner
  const boardRef = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<{ x: number; top: number } | "hidden" | null>(null);
  useEffect(() => {
    const root = boardRef.current;
    if (!root) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const el = root.querySelector<HTMLElement>(".selected-shape-actions");
      let next: typeof panel = null;
      if (el && el.offsetParent === null) next = "hidden";
      else if (el) {
        const b = root.getBoundingClientRect();
        // the section itself has no width; the visible card is the widest box inside it
        const r = [el, ...el.querySelectorAll<HTMLElement>(".Island, .App-menu__left")]
          .map((n) => n.getBoundingClientRect())
          .reduce((a, b) => (b.width > a.width ? b : a));
        next = { x: Math.round(r.right - b.left), top: Math.round(r.top - b.top) };
      }
      setPanel((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const mo = new MutationObserver(schedule);
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      mo.disconnect();
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [stylesHidden]);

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
        const next = await applyOps(scene, ops, deps);
        const newFiles = Object.values(next.files).filter((f) => !scene.files[f.id]);
        if (newFiles.length) a.addFiles(newFiles as never);
        a.updateScene({ elements: next.elements as never, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
        for (const op of ops) {
          if (op.op === "frame" && op.kind === "task") onTaskFrame(op.id);
          if (op.op === "focus") {
            const frame = next.elements.find((e) => e.id === op.frameId);
            if (frame) {
              // keep the frame clear of the toolbar (top) and the pen style panel (left)
              a.scrollToContent(frame as never, {
                fitToViewport: true,
                viewportZoomFactor: 0.95,
                animate: true,
                duration: 400,
                canvasOffsets: { left: 240, top: 80, right: 20, bottom: 70 },
              });
              if (ops.some((o) => o.op === "frame" && o.id === op.frameId && o.kind === "task")) a.setActiveTool({ type: "freedraw" });
            }
          }
        }
      });
      chain.current = run.catch(() => {});
      return run;
    },
    async snapshot(frameId) {
      const a = await whenReady();
      const els = elementsInFrame(a.getSceneElements() as unknown as El[], frameId);
      if (!els.length) throw new Error(`Frame ${frameId} is not on the board`);
      const blob = await exportToBlob({
        elements: els as never,
        files: a.getFiles(),
        appState: { exportBackground: true, viewBackgroundColor: "#ffffff" },
        mimeType: "image/png",
        maxWidthOrHeight: 1600,
        exportPadding: 16,
      });
      return blobToBase64(blob);
    },
    reset() {
      chain.current = chain.current.then(async () => {
        const a = await whenReady();
        a.updateScene({ elements: [], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      });
    },
  }));

  return (
    <div ref={boardRef} className={stylesHidden ? "board styles-hidden" : "board"}>
      {panel === "hidden" && (
        <button type="button" className="styles-toggle" onClick={toggleStyles} title="Show pen colours and thickness">
          🎨 Styles
        </button>
      )}
      {panel && panel !== "hidden" && (
        <button
          type="button"
          className="styles-close"
          style={{ left: panel.x, top: panel.top }}
          onClick={toggleStyles}
          title="Fold the styles into a button"
          aria-label="Fold the styles into a button"
        >
          ✕
        </button>
      )}
      {children}
      <Excalidraw
        excalidrawAPI={(a) => setApi(a)}
        onChange={(els, _state, files) => onSceneChange?.(els as never, files as unknown as Record<string, unknown>)}
        initialData={{ appState: { viewBackgroundColor: "#fdfcf8", currentItemStrokeWidth: 1, currentItemRoughness: 0 } }}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false } }}
      />
    </div>
  );
}
