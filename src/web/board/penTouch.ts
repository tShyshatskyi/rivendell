// Pen and fingers on a touch screen: the pen writes, one finger moves the board, two fingers zoom (Excalidraw's own
// pinch). Excalidraw's pen mode alone ignores a finger on a drawing tool, and with the hand tool picked the pen pans.

/** Tools a finger leaves to Excalidraw (it picks, types or places with them). */
const FINGER_TOOLS = new Set(["selection", "text", "image", "hand", "laser", "lasso"]);

export type PenTouchAction = { kind: "pen"; switchTo: string | null } | { kind: "pan" } | { kind: "pass" };

/**
 * What a pointer going down should do.
 * @param tool the active tool; @param lastDrawTool the drawing tool to give the pen back;
 * @param penSeen a pen was used on this device; @param touches fingers down, this one included.
 */
export function penTouchAction(pointerType: string, tool: string, lastDrawTool: string, penSeen: boolean, touches: number): PenTouchAction {
  if (pointerType === "pen") return { kind: "pen", switchTo: tool === "hand" ? lastDrawTool : null };
  if (pointerType === "touch" && penSeen && touches === 1 && !FINGER_TOOLS.has(tool)) return { kind: "pan" };
  return { kind: "pass" };
}

/** Tools the pen goes back to after a finger or the hand tool. */
export function isDrawTool(tool: string): boolean {
  return !FINGER_TOOLS.has(tool);
}

export type PinchStart = { zoom: number; scrollX: number; scrollY: number; center: [number, number]; dist: number };

/**
 * The view while two fingers pinch (Excalidraw's own pinch ignores fingers in pen mode): the zoom follows the
 * fingers' distance and the board point that was under them stays under them. `offset`: the canvas's top-left on screen.
 */
export function pinchView(s: PinchStart, now: { center: [number, number]; dist: number }, offset: { left: number; top: number }) {
  const zoom = Math.min(5, Math.max(0.1, (s.zoom * now.dist) / Math.max(1, s.dist)));
  const bx = (s.center[0] - offset.left) / s.zoom - s.scrollX;
  const by = (s.center[1] - offset.top) / s.zoom - s.scrollY;
  return { zoom, scrollX: (now.center[0] - offset.left) / zoom - bx, scrollY: (now.center[1] - offset.top) / zoom - by };
}
