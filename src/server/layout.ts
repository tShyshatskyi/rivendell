// Decides where frames and their content go on the infinite board,
// so the agent never has to think in coordinates.
import type { FrameKind } from "../shared/protocol";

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
};

export const FRAME_W = 1400;
export const FRAME_H = 900;
const GAP = 200;
const PAD = 40;

export class FrameLayout {
  private frames: Frame[] = [];
  private nextX = 0;
  private seq = 0;
  private prefix: string;

  constructor(opts: { idPrefix?: string } = {}) {
    this.prefix = opts.idPrefix ?? "";
  }

  /** x where the next new frame will go. */
  get nextFrameX(): number {
    return this.nextX;
  }

  /** Adopt frames made elsewhere (a prepared packet, already shifted into place). */
  importFrames(frames: Frame[]): void {
    for (const f of frames) {
      this.frames.push({ ...f });
      this.nextX = Math.max(this.nextX, f.x + f.w + GAP);
    }
  }

  newFrame(kind: FrameKind, title: string): Frame {
    const f: Frame = { id: `${this.prefix}f${++this.seq}`, kind, title, x: this.nextX, y: 0, w: FRAME_W, h: FRAME_H, cx: PAD, cy: PAD, rowH: 0 };
    this.nextX += FRAME_W + GAP;
    this.frames.push(f);
    return f;
  }

  /** The feedback frame that sits directly under a task frame (created on first use). */
  feedbackFor(taskId: string): Frame {
    const existing = this.frames.find((f) => f.kind === "feedback" && f.forTask === taskId);
    if (existing) return existing;
    const t = this.mustGet(taskId);
    const f: Frame = {
      id: `${this.prefix}f${++this.seq}`, kind: "feedback", title: `Feedback: ${t.title}`, forTask: taskId,
      x: t.x, y: t.y + t.h + GAP, w: FRAME_W, h: 500, cx: PAD, cy: PAD, rowH: 0,
    };
    this.frames.push(f);
    return f;
  }

  /** Reserve a w×h box inside a frame; returns its absolute top-left corner. */
  place(frameId: string, w: number, h: number): { x: number; y: number } {
    const f = this.mustGet(frameId);
    if (f.cx > PAD && f.cx + w > f.w - PAD) {
      f.cx = PAD;
      f.cy += f.rowH + PAD;
      f.rowH = 0;
    }
    const pos = { x: f.x + f.cx, y: f.y + f.cy };
    f.cx += w + PAD;
    f.rowH = Math.max(f.rowH, h);
    f.h = Math.max(f.h, f.cy + f.rowH + PAD);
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
    this.nextX = 0;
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

  private mustGet(frameId: string): Frame {
    const f = this.get(frameId);
    if (!f) throw new Error(`Unknown frame "${frameId}"`);
    return f;
  }
}
