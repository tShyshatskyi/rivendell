// Decides where frames and their content go on the infinite board, so the agent never has to think in coordinates.
// Frames stack top to bottom like a notebook, in columns: the tutor's frames on the right; a task's "Your work" frame
// (where the student writes) on its left; the tutor's feedback on that work further left. So the tutor adding to its
// frame never runs into the student's writing. Each frame is as big as what it holds (a work frame gets room to
// write). When an earlier row grows, everything below moves down.
import { WORK_TITLE, type BoardOp, type FrameKind } from "../shared/protocol";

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
  /** Empty room for handwriting below the content (set when the frame is made, from how much the student wrote before). */
  room?: number;
};

/** An element of the synced board, as far as the layout cares. */
export type BoardEl = { id: string; type: string; x: number; y: number; width: number; height: number; isDeleted?: boolean; customData?: unknown };

/** Content wraps at this width. */
export const FLOW_W = 1400;
export const GAP = 200;
/** Empty room below a task's content, for the student's handwriting. */
export const WRITE_SPACE = 450;
const PAD = 40;
const MIN_W: Record<FrameKind, number> = { explain: 700, task: 1100, space: 1100, feedback: 700 };
const MIN_H = 160;
const writes = (k: FrameKind) => k === "task" || k === "space";
const writeRoom = (f: Frame) => f.room ?? (writes(f.kind) ? WRITE_SPACE : 0);
/** A task frame keeps a little room under its statement (the student writes in its work frame). */
const TASK_ROOM = 120;
/** Handwriting this close to a writing frame's bottom grows the frame. */
const GROW_AT = 150;

export type FrameInit = Pick<Frame, "id" | "kind" | "title" | "x" | "y" | "w" | "h"> & Partial<Frame>;
type ShiftOp = Extract<BoardOp, { op: "shift" }>;

export class FrameLayout {
  private frames: Frame[] = [];
  private seq = 0;
  private prefix: string;
  private shifts: ShiftOp[] = [];
  /** Bottom of the student's own strokes (they may write anywhere): new frames go below it. */
  private floor = -Infinity;
  /** How tall the student's writing was in each writing frame, to size the next one. */
  private used = new Map<string, number>();

  constructor(opts: { idPrefix?: string } = {}) {
    this.prefix = opts.idPrefix ?? "";
  }

  /** y where the next new frame will go: below everything. */
  get nextFrameY(): number {
    const bottom = Math.max(this.floor, ...this.frames.map((f) => f.y + f.h));
    return bottom === -Infinity ? 0 : bottom + GAP;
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
    if (writes(kind)) f.room = kind === "task" ? TASK_ROOM : this.roomToWrite();
    this.fit(f);
    this.frames.push(f);
    // a task's work frame goes on its left right away
    if (kind === "task") this.spaceFor(f.id, WORK_TITLE);
    return f;
  }

  /** The frame where the student writes a task's solution (its work frame), if it has one. */
  workOf(taskId: string): Frame | undefined {
    return this.frames.find((f) => f.kind === "space" && f.forTask === taskId && this.get(taskId)?.kind === "task");
  }

  /** The task frame and its work frame together, as one box (what a check looks at). */
  taskBox(taskId: string): { x: number; y: number; w: number; h: number } | null {
    const t = this.get(taskId);
    if (!t) return null;
    const w = this.workOf(taskId);
    if (!w) return { x: t.x, y: t.y, w: t.w, h: t.h };
    const x0 = Math.min(t.x, w.x);
    const y0 = Math.min(t.y, w.y);
    return { x: x0, y: y0, w: Math.max(t.x + t.w, w.x + w.w) - x0, h: Math.max(t.y + t.h, w.y + w.h) - y0 };
  }

  /** The feedback frame to the right of a task frame, or to the left of a space (created on first use). */
  feedbackFor(taskId: string): Frame {
    const existing = this.frames.find((f) => f.kind === "feedback" && f.forTask === taskId);
    if (existing) return existing;
    const t = this.mustGet(taskId);
    // feedback on the student's writing goes on its left: a task's beside its work frame, a space's beside the space
    const work = t.kind === "task" ? this.workOf(taskId) : undefined;
    const left = !!work || (t.kind === "space" && t.forTask !== undefined);
    const anchorX = work ? work.x : t.x;
    const f: Frame = {
      id: `${this.prefix}f${++this.seq}`,
      kind: "feedback",
      title: `Feedback: ${t.title}`,
      forTask: taskId,
      x: left ? anchorX - GAP - MIN_W.feedback : t.x + t.w + GAP,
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
  spaceFor(anchorId: string, title = "My space: explain your thinking"): Frame {
    const existing = this.frames.find((f) => f.kind === "space" && f.forTask === anchorId);
    if (existing) return existing;
    const a = this.mustGet(anchorId);
    const w = MIN_W.space;
    const f: Frame = { id: `${this.prefix}f${++this.seq}`, kind: "space", title, forTask: anchorId, x: a.x - GAP - w, y: a.y, w: 0, h: 0, cx: PAD, cy: PAD, rowH: 0, right: 0, wrapW: w, room: this.roomToWrite() };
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
    this.floor = -Infinity;
    this.used.clear();
  }

  /**
   * The student's strokes as the board last synced them. New frames go below them; a writing frame whose bottom the
   * student is writing near grows (the frames below move down); and how much they wrote sizes the next task's room.
   * Returns whether any frame grew.
   */
  studentWork(elements: readonly BoardEl[]): boolean {
    const mine = elements.filter(
      (e) => !e.isDeleted && e.type !== "frame" && !(e.customData as { tutor?: boolean } | undefined)?.tutor && Number.isFinite(e.y) && Number.isFinite(e.height),
    );
    if (!mine.length) return false;
    this.floor = Math.max(...mine.map((e) => e.y + Math.max(0, e.height)));
    let grew = false;
    for (const f of this.frames) {
      if (!writes(f.kind)) continue;
      const inside = mine.filter((e) => {
        const cx = e.x + e.width / 2;
        return cx >= f.x && cx <= f.x + f.w && e.y >= f.y && e.y <= f.y + f.h;
      });
      if (!inside.length) continue;
      const bottom = Math.max(...inside.map((e) => e.y + Math.max(0, e.height)));
      const content = f.y + (f.rowH ? f.cy + f.rowH + PAD : f.cy);
      this.used.set(f.id, Math.max(this.used.get(f.id) ?? 0, bottom - content));
      if (bottom > f.y + f.h - GROW_AT) {
        f.h = bottom - f.y + 2 * GROW_AT;
        this.fit(f);
        grew = true;
      }
    }
    return grew;
  }

  /** Room to write in a new task: a bit more than the student used in their last few, within sensible bounds. */
  private roomToWrite(): number {
    const last = [...this.used.values()].slice(-3);
    if (!last.length) return WRITE_SPACE;
    return Math.round(Math.min(1500, Math.max(300, Math.max(...last) * 1.2 + 120)));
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

  /** The newest frame (of a kind): a task's work frame doesn't count, it belongs to its task. */
  latest(kind?: FrameKind): Frame | undefined {
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const f = this.frames[i];
      if (f.kind === "space" && f.forTask && this.workOf(f.forTask) === f) continue;
      if (!kind || f.kind === kind) return f;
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
    f.h = Math.max(f.h, MIN_H, contentBottom + writeRoom(f));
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
