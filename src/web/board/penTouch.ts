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
