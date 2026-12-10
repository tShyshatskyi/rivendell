// Decides where frames and their content go on the infinite board, so the agent never has to think in coordinates.
// Two columns, read in rows: each idea's notes (explanations) on the left and its tasks on their right, and the next
// idea's notes start below both, so going down the board goes idea by idea. Tasks: the statement on top, the "Your work" frame (where the student writes) right
// under it, and the tutor's feedback on that work to its right. So the statement stays in sight while the student
// writes, and the tutor adding to its frame never runs into the student's writing. Each frame is as big as what it
// holds (a work frame gets room to write). When a frame grows, what is below it in its column moves down.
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
export type BoardEl = { id: string; type: string; x: number; y: number; width: number; height: number; isDeleted?: boolean; customData?: unknown; frameId?: string | null };

/** Content wraps at this width. */
export const FLOW_W = 1400;
export const GAP = 200;
/** Where the task column starts (right of the notes). */
export const SIDE_X = FLOW_W + GAP;
/** Anything left of this is in the notes column, anything right of it in the task column. */
export const SPLIT = SIDE_X - GAP / 2;
/** Between a task's statement and its work frame right under it. */
const TIGHT = 40;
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
const inSide = (f: { x: number }) => f.x >= SPLIT;

export class FrameLayout {
  private frames: Frame[] = [];
  private seq = 0;
  private prefix: string;
  private shifts: ShiftOp[] = [];
  /** Bottom of the student's own strokes in each column (they may write anywhere): new frames go below it. */
  private floor = { notes: -Infinity, side: -Infinity };
  /** How tall the student's writing was in each writing frame, to size the next one. */
  private used = new Map<string, number>();

  constructor(opts: { idPrefix?: string } = {}) {
    this.prefix = opts.idPrefix ?? "";
  }

  /**
   * y where the next new frame of the notes column will go: below everything on the board, tasks included. So each idea
   * starts a new row: its explanation on the left and its tasks beside it, and tasks never drift below later notes.
   */
  get nextFrameY(): number {
    const bottom = Math.max(this.floor.notes, this.floor.side, ...this.frames.map((f) => f.y + f.h));
    return bottom === -Infinity ? 0 : bottom + GAP;
  }

  /**
   * x of a task at y: the task column, or further right when a note beside it grew wider than the notes column (a wide
   * table), so the task never covers it.
   */
  private taskX(y: number): number {
    const beside = this.frames.filter((f) => !inSide(f) && f.y + f.h > y);
    return Math.max(SIDE_X, ...beside.map((f) => f.x + f.w + GAP));
  }

  /** y of the next task: beside the newest note (what it practises), but below the tasks before it. */
  private nextTaskY(): number {
    const bottom = Math.max(this.floor.side, ...this.frames.filter(inSide).map((f) => f.y + f.h));
    const note = [...this.frames].reverse().find((f) => !inSide(f) && f.kind === "explain");
    return Math.max(bottom === -Infinity ? 0 : bottom + GAP, note?.y ?? 0);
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
    const task = kind === "task";
    const y = task ? this.nextTaskY() : this.nextFrameY;
    const f: Frame = { id: `${this.prefix}f${++this.seq}`, kind, title, x: task ? this.taskX(y) : 0, y, w: 0, h: 0, cx: PAD, cy: PAD, rowH: 0, right: 0 };
    if (writes(kind)) f.room = kind === "task" ? TASK_ROOM : this.roomToWrite();
    this.fit(f);
    this.frames.push(f);
    // a task's work frame goes right under it right away
    if (task) this.spaceFor(f.id, WORK_TITLE);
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

  /** The feedback frame right of a task's work frame (or of another frame), or left of a space (created on first use). */
  feedbackFor(taskId: string): Frame {
    const existing = this.frames.find((f) => f.kind === "feedback" && f.forTask === taskId);
    if (existing) return existing;
    const t = this.mustGet(taskId);
    // feedback on a task goes right of the student's answer (its work frame); a space's goes on the space's left
    const work = t.kind === "task" ? this.workOf(taskId) : undefined;
    const left = t.kind === "space" && t.forTask !== undefined;
    const rightX = Math.max(t.x + t.w, work ? work.x + work.w : -Infinity) + GAP;
    const f: Frame = {
      id: `${this.prefix}f${++this.seq}`,
      kind: "feedback",
      title: `Feedback: ${t.title}`,
      forTask: taskId,
      x: left ? t.x - GAP - MIN_W.feedback : rightX,
      y: work ? work.y : t.y,
      w: 0,
      h: 0,
      cx: PAD,
      cy: PAD,
      rowH: 0,
      right: 0,
      wrapW: MIN_W.feedback,
    };
    this.frames.push(f);
    this.fit(f);
    return f;
  }

  /** The student's own space beside a frame, on its left; a task's (its work frame) right under it. The same one when asked again. */
  spaceFor(anchorId: string, title = "My space: explain your thinking"): Frame {
    const existing = this.frames.find((f) => f.kind === "space" && f.forTask === anchorId);
    if (existing) return existing;
    const a = this.mustGet(anchorId);
    const w = MIN_W.space;
    const under = a.kind === "task";
    const f: Frame = {
      id: `${this.prefix}f${++this.seq}`,
      kind: "space",
      title,
      forTask: anchorId,
      x: under ? a.x : a.x - GAP - w,
      y: under ? a.y + a.h + TIGHT : a.y,
      w: 0,
      h: 0,
      cx: PAD,
      cy: PAD,
      rowH: 0,
      right: 0,
      wrapW: under ? Math.max(w, a.w) : w,
      room: this.roomToWrite(),
    };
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
    this.floor = { notes: -Infinity, side: -Infinity };
    this.used.clear();
  }

  /**
   * The student's strokes as the board last synced them. New frames go below them; a writing frame whose bottom the
   * student is writing near grows (the frames below move down); and how much they wrote sizes the next task's room.
   * Also: what the tutor drew that came out bigger than planned (text wider than estimated) grows its frame, so
   * nothing sticks out of it. Returns whether any frame grew.
   */
  studentWork(elements: readonly BoardEl[]): boolean {
    const live = elements.filter((e) => !e.isDeleted && e.type !== "frame" && [e.x, e.y, e.width, e.height].every(Number.isFinite));
    let grew = this.fitContent(live);
    const mine = live.filter((e) => !(e.customData as { tutor?: boolean } | undefined)?.tutor);
    if (!mine.length) return grew;
    const bottomOf = (es: readonly BoardEl[]) => Math.max(...es.map((e) => e.y + Math.max(0, e.height)));
    const sideOf = (e: BoardEl) => e.x + e.width / 2 >= SPLIT;
    this.floor = { notes: bottomOf(mine.filter((e) => !sideOf(e))), side: bottomOf(mine.filter(sideOf)) };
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

  /** Grow each frame to cover what is in it (Excalidraw's frameId). */
  private fitContent(live: readonly BoardEl[]): boolean {
    let grew = false;
    for (const f of this.frames) {
      const kids = live.filter((e) => e.frameId === f.id);
      if (!kids.length) continue;
      const w = Math.max(...kids.map((e) => e.x + Math.max(0, e.width))) - f.x + PAD;
      const h = Math.max(...kids.map((e) => e.y + Math.max(0, e.height))) - f.y + PAD;
      if (w <= f.w + 1 && h <= f.h + 1) continue;
      f.w = Math.max(f.w, Math.ceil(w));
      f.h = Math.max(f.h, Math.ceil(h));
      this.fit(f);
      grew = true;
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
      if (last && s.fromY === last.fromY + last.dy && s.minX === last.minX && s.maxX === last.maxX) last.dy += s.dy;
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
    // only its own column moves; a row is a frame and whatever sits beside it (a work frame and its feedback)
    const side = inSide(f);
    const col = this.frames.filter((o) => inSide(o) === side);
    const rowBottom = Math.max(...col.filter((o) => o.y === f.y).map((o) => o.y + o.h), f.y + f.h);
    const below = col.filter((o) => o.y > f.y);
    if (!below.length) return;
    const firstY = Math.min(...below.map((o) => o.y));
    // a task's work frame stays close under its statement
    const tight = f.kind === "task" && below.some((o) => o.y === firstY && o.kind === "space" && o.forTask === f.id);
    const dy = rowBottom + (tight ? TIGHT : GAP) - firstY;
    if (dy <= 0) return;
    for (const o of below) o.y += dy;
    this.shifts.push({ op: "shift", fromY: firstY, dy, ...(side ? { minX: SPLIT } : { maxX: SPLIT }) });
  }

  private mustGet(frameId: string): Frame {
    const f = this.get(frameId);
    if (!f) throw new Error(`Unknown frame "${frameId}"`);
    return f;
  }
}
