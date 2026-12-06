// Decides where frames and their content go on the infinite board, so the agent never has to think in coordinates.
// Frames stack top to bottom like a notebook; feedback sits to the right of its task, the student's own space to the
// left of the frame they were on (and the feedback on that space further left). Each frame is as big as
// what it holds (a task also gets room to write). When an earlier frame grows, everything below moves down.
import type { BoardOp, FrameKind } from "../shared/protocol";

export type Frame = {
  id: string;
  kind: FrameKind;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  forTask?: string;
  // flowing cursor
  cx: number;
  cy: number;
  rowH: number;
  /** Right edge of the content so far (relative to the frame). */
  right: number;
  /** Content wraps at this width instead of FLOW_W (a frame that must not grow into its neighbour). */
  wrapW?: number;
};

/** Content wraps at this width. */
export const FLOW_W = 1400;
export const GAP = 200;
/** Empty room below a task's content, for the student's handwriting. */
export const WRITE_SPACE = 450;
const PAD = 40;
const MIN_W: Record<FrameKind, number> = { explain: 700, task: 1100, space: 1100, feedback: 700 };
const MIN_H = 160;
const writeRoom = (k: FrameKind) => (k === "task" || k === "space" ? WRITE_SPACE : 0);

export type FrameInit = Pick<Frame, "id" | "kind" | "title" | "x" | "y" | "w" | "h"> & Partial<Frame>;
type ShiftOp = Extract<BoardOp, { op: "shift" }>;

export class FrameLayout {
  private frames: Frame[] = [];
  private seq = 0;
  private prefix: string;
  private shifts: ShiftOp[] = [];

  constructor(opts: { idPrefix?: string } = {}) {
    this.prefix = opts.idPrefix ?? "";
  }

  /** y where the next new frame will go: below everything. */
  get nextFrameY(): number {
    return this.frames.length ? Math.max(...this.frames.map((f) => f.y + f.h)) + GAP : 0;
  }

  /**
   * Adopt frames made elsewhere: a prepared packet (already moved into place), or the frames of a saved board when a
   * practice continues (those are treated as full: new content goes into new frames below them).
   */
  importFrames(frames: FrameInit[]): void {
    const own = new RegExp(`^${this.prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}f(\\d+)$`);
    for (const f of frames) {
      this.frames.push({ cx: PAD, cy: f.h, rowH: 0, right: f.w - PAD, ...f });
      const m = own.exec(f.id);
      if (m) this.seq = Math.max(this.seq, Number(m[1]));
    }
  }

  newFrame(kind: FrameKind, title: string): Frame {
    const f: Frame = { id: `${this.prefix}f${++this.seq}`, kind, title, x: 0, y: this.nextFrameY, w: 0, h: 0, cx: PAD, cy: PAD, rowH: 0, right: 0 };
    this.fit(f);
    this.frames.push(f);
    return f;
  }

  /** The feedback frame to the right of a task frame, or to the left of a space (created on first use). */
  feedbackFor(taskId: string): Frame {
    const existing = this.frames.find((f) => f.kind === "feedback" && f.forTask === taskId);
    if (existing) return existing;
    const t = this.mustGet(taskId);
    const left = t.kind === "space" && t.forTask !== undefined;
    const f: Frame = {
      id: `${this.prefix}f${++this.seq}`,
      kind: "feedback",
      title: `Feedback: ${t.title}`,
      forTask: taskId,
      x: left ? t.x - GAP - MIN_W.feedback : t.x + t.w + GAP,
      y: t.y,
      w: 0,
      h: 0,
      cx: PAD,
      cy: PAD,
      rowH: 0,
      right: 0,
      ...(left ? { wrapW: MIN_W.feedback } : {}),
    };
    this.frames.push(f);
    this.fit(f);
    return f;
  }

  /** The student's own space beside a frame, on its left (the same one when asked again). */
  spaceFor(anchorId: string): Frame {
    const existing = this.frames.find((f) => f.kind === "space" && f.forTask === anchorId);
    if (existing) return existing;
    const a = this.mustGet(anchorId);
    const w = MIN_W.space;
    const f: Frame = { id: `${this.prefix}f${++this.seq}`, kind: "space", title: "My space: explain your thinking", forTask: anchorId, x: a.x - GAP - w, y: a.y, w: 0, h: 0, cx: PAD, cy: PAD, rowH: 0, right: 0, wrapW: w };
    this.frames.push(f);
    this.fit(f);
    return f;
  }

  /** Reserve a w×h box inside a frame; returns its absolute top-left corner. */
  place(frameId: string, w: number, h: number): { x: number; y: number } {
    const f = this.mustGet(frameId);
    if (f.cx > PAD && f.cx + w > (f.wrapW ?? FLOW_W) - PAD) {
      f.cx = PAD;
      f.cy += f.rowH + PAD;
      f.rowH = 0;
    }
    const pos = { x: f.x + f.cx, y: f.y + f.cy };
    f.cx += w + PAD;
    f.rowH = Math.max(f.rowH, h);
    f.right = Math.max(f.right, f.cx - PAD);
    this.fit(f);
    return pos;
  }

  /** Start a fresh content row (e.g. before a wide diagram). */
  newRow(frameId: string): void {
    const f = this.mustGet(frameId);
    if (f.cx > PAD) {
      f.cx = PAD;
      f.cy += f.rowH + PAD;
      f.rowH = 0;
    }
  }

  reset(frameId: string): void {
    const f = this.mustGet(frameId);
    f.cx = PAD;
    f.cy = PAD;
    f.rowH = 0;
  }

  clear(): void {
    this.frames = [];
    this.seq = 0;
    this.shifts = [];
  }

  /** The moves made since the last call, for the browser to repeat (before any resized frame or new content). */
  takeShifts(): ShiftOp[] {
    const out: ShiftOp[] = [];
    for (const s of this.shifts.splice(0)) {
      const last = out[out.length - 1];
      // the same frames moved again: one move covers both
      if (last && s.fromY === last.fromY + last.dy) last.dy += s.dy;
      else out.push({ ...s });
    }
    return out;
  }

  get(frameId: string): Frame | undefined {
    return this.frames.find((f) => f.id === frameId);
  }

  latest(kind?: FrameKind): Frame | undefined {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      if (!kind || this.frames[i].kind === kind) return this.frames[i];
    }
    return undefined;
  }

  all(): readonly Frame[] {
    return this.frames;
  }

  /** Size a frame to its content, then make room below its row if it grew. Frames only grow. */
  private fit(f: Frame): void {
    const contentBottom = f.rowH ? f.cy + f.rowH + PAD : f.cy;
    f.w = Math.max(f.w, MIN_W[f.kind], f.right + PAD);
    f.h = Math.max(f.h, MIN_H, contentBottom + writeRoom(f.kind));
    // a row is a frame and whatever sits beside it (a task and its feedback)
    const rowBottom = Math.max(...this.frames.filter((o) => o.y === f.y).map((o) => o.y + o.h), f.y + f.h);
    const below = this.frames.filter((o) => o.y > f.y);
    if (!below.length) return;
    const firstY = Math.min(...below.map((o) => o.y));
    const dy = rowBottom + GAP - firstY;
    if (dy <= 0) return;
    for (const o of below) o.y += dy;
    this.shifts.push({ op: "shift", fromY: firstY, dy });
  }

  private mustGet(frameId: string): Frame {
    const f = this.get(frameId);
    if (!f) throw new Error(`Unknown frame "${frameId}"`);
    return f;
  }
}
