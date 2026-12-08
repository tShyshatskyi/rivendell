// Where the camera goes when the tutor shows something: it scrolls, it never changes the zoom the student chose.

export type Box = { x: number; y: number; w: number; h: number };
export type View = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };
/** Screen pixels kept clear on each side (toolbar on top, pen styles on the left…). */
export type Insets = { left: number; top: number; right: number; bottom: number };

/** The part of the board the screen shows, without the insets, in board coordinates. */
export function visibleBox(v: View, ins: Insets): Box {
  return { x: -v.scrollX + ins.left / v.zoom, y: -v.scrollY + ins.top / v.zoom, w: (v.width - ins.left - ins.right) / v.zoom, h: (v.height - ins.top - ins.bottom) / v.zoom };
}

const inside = (b: Box, o: Box, slack = 4) => b.x >= o.x - slack && b.y >= o.y - slack && b.x + b.w <= o.x + o.w + slack && b.y + b.h <= o.y + o.h + slack;

/**
 * The scroll that brings `target` into view at the current zoom, or null when it is already in view. Something
 * bigger than the screen is shown from its top-left corner (a frame is read from the top). `also`: shown too when both
 * fit.
 */
export function scrollFor(v: View, ins: Insets, target: Box, also?: Box): { scrollX: number; scrollY: number } | null {
  const vis = visibleBox(v, ins);
  let t = target;
  if (also) {
    const u = { x: Math.min(t.x, also.x), y: Math.min(t.y, also.y), w: 0, h: 0 };
    u.w = Math.max(t.x + t.w, also.x + also.w) - u.x;
    u.h = Math.max(t.y + t.h, also.y + also.h) - u.y;
    if (u.w <= vis.w && u.h <= vis.h) t = u;
    else if (also.x >= t.x + t.w && u.h <= vis.h) {
      // side by side and too wide for the screen (a task on the right, the student's work frame on its left): show
      // where they meet, the end of the work frame and the start of the task, where its statement begins
      const x = Math.max(u.x, also.x - 0.55 * vis.w);
      t = { x, y: u.y, w: vis.w, h: u.h };
    }
  }
  if (inside(t, vis)) return null;
  // the smallest move that shows it: keep the screen where it is along an axis where the target already fits
  let x = vis.x;
  let y = vis.y;
  if (t.w > vis.w || t.x < vis.x) x = t.x;
  else if (t.x + t.w > vis.x + vis.w) x = t.x + t.w - vis.w;
  // far away (more than a screen below): a jump, so show it from its top rather than scrolling it in from below
  const far = t.y > vis.y + 2 * vis.h;
  if (t.h > vis.h || t.y < vis.y || far) y = t.y;
  else if (t.y + t.h > vis.y + vis.h) y = t.y + t.h - vis.h;
  return { scrollX: ins.left / v.zoom - x, scrollY: ins.top / v.zoom - y };
}

/** A zoom at which a frame of this width fills the screen's width (used once, when a board first opens). */
export function startZoom(v: Pick<View, "width">, ins: Insets, frameWidth: number): number {
  const z = (v.width - ins.left - ins.right) / frameWidth;
  return Math.max(0.35, Math.min(1.2, Math.round(z * 20) / 20));
}
