import { describe, it, expect } from "vitest";
import { FrameLayout, FLOW_W, GAP, WRITE_SPACE } from "../src/server/layout";

describe("FrameLayout (top to bottom, sized by content)", () => {
  it("stacks frames top to bottom, each sized to what it holds", () => {
    const l = new FrameLayout();
    const a = l.newFrame("explain", "A");
    l.place(a.id, 300, 100);
    const b = l.newFrame("explain", "B");
    expect(a.x).toBe(0);
    expect(b.x).toBe(0);
    expect(a.h).toBe(40 + 100 + 40);
    expect(b.y).toBe(a.y + a.h + GAP);
    expect(a.w).toBeLessThan(FLOW_W); // a small explanation gets a small frame
  });

  it("flows content in rows and wraps at the flow width", () => {
    const l = new FrameLayout();
    const f = l.newFrame("explain", "A");
    const p1 = l.place(f.id, 600, 300);
    const p2 = l.place(f.id, 600, 200);
    const p3 = l.place(f.id, 600, 100);
    expect(p1).toEqual({ x: f.x + 40, y: f.y + 40 });
    expect(p2).toEqual({ x: p1.x + 640, y: p1.y });
    expect(p3).toEqual({ x: f.x + 40, y: p1.y + 340 });
    expect(f.w).toBe(40 + 600 + 40 + 600 + 40);
  });

  it("gives a task a work frame on its left, on its row, with room to write", () => {
    const l = new FrameLayout();
    const t = l.newFrame("task", "Try it");
    l.place(t.id, 500, 60);
    const w = l.workOf(t.id)!;
    expect(w).toMatchObject({ kind: "space", title: "Your work", y: t.y });
    expect(w.x + w.w + GAP).toBe(t.x);
    expect(w.h).toBeGreaterThanOrEqual(WRITE_SPACE);
    expect(t.w).toBeGreaterThanOrEqual(1100);
    // the task frame keeps only a little room: the writing is in the work frame
    expect(t.h).toBeLessThan(40 + 60 + 40 + WRITE_SPACE);
    expect(l.taskBox(t.id)).toEqual({ x: w.x, y: t.y, w: t.x + t.w - w.x, h: Math.max(t.h, w.h) });
  });

  it("the tutor adding to a task frame never moves the student's work frame beside it", () => {
    const l = new FrameLayout();
    const t = l.newFrame("task", "Try it");
    const w = l.workOf(t.id)!;
    const at = { x: w.x, y: w.y };
    for (let i = 0; i < 8; i++) l.place(t.id, 1000, 200);
    expect({ x: w.x, y: w.y }).toEqual(at);
  });

  it("pushes the frames below down when an earlier frame grows, and says so", () => {
    const l = new FrameLayout();
    const a = l.newFrame("explain", "A");
    l.place(a.id, 300, 100);
    const b = l.newFrame("explain", "B");
    const bY = b.y;
    l.takeShifts();
    l.place(a.id, 1300, 400); // new row in A: A grows by 440
    expect(b.y).toBe(bY + 440);
    expect(l.takeShifts()).toEqual([{ op: "shift", fromY: bY, dy: 440 }]);
    expect(l.takeShifts()).toEqual([]);
    expect(l.newFrame("explain", "C").y).toBe(b.y + b.h + GAP);
  });

  it("puts a task's feedback left of its work frame; a tall feedback pushes the next frames down", () => {
    const l = new FrameLayout();
    const t = l.newFrame("task", "Try it");
    l.place(t.id, 500, 60);
    const fb = l.feedbackFor(t.id);
    const w = l.workOf(t.id)!;
    expect(fb.y).toBe(t.y);
    for (let i = 0; i < 6; i++) l.place(fb.id, 300, 40);
    expect(fb.x + fb.w).toBeLessThanOrEqual(w.x - GAP / 2);
    expect(l.feedbackFor(t.id).id).toBe(fb.id);
    const next = l.newFrame("explain", "Next");
    expect(next.y).toBe(t.y + Math.max(t.h, fb.h, w.h) + GAP);
    l.takeShifts();
    const before = next.y;
    for (let i = 0; i < 12; i++) l.place(fb.id, 800, 100);
    expect(next.y).toBe(fb.y + fb.h + GAP);
    expect(l.takeShifts()).toEqual([{ op: "shift", fromY: before, dy: next.y - before }]);
  });

  it("continues below frames it is given (a resumed lesson) without reusing their ids", () => {
    const l = new FrameLayout();
    l.importFrames([
      { id: "f3", kind: "explain", title: "Old", x: 0, y: 0, w: 1400, h: 900 },
      { id: "f7", kind: "task", title: "Old task", x: 1600, y: 0, w: 1400, h: 900 },
    ]);
    const n = l.newFrame("explain", "New");
    expect(n.id).toBe("f8");
    expect(n).toMatchObject({ x: 0, y: 900 + GAP });
  });

  it("returns latest frame by kind and throws on unknown frame", () => {
    const l = new FrameLayout();
    const a = l.newFrame("task", "A");
    l.newFrame("explain", "B");
    expect(l.latest("task")!.id).toBe(a.id);
    expect(l.latest()!.title).toBe("B");
    expect(() => l.place("nope", 10, 10)).toThrow();
  });
});

describe("my space beside the frame you are on", () => {
  it("sits left of the frame, on its row; for a task it is the task's work frame", () => {
    const L = new FrameLayout();
    const ex = L.newFrame("explain", "Elasticity");
    const s = L.spaceFor(ex.id);
    expect(s.kind).toBe("space");
    expect(s.y).toBe(ex.y);
    expect(s.x + s.w + GAP).toBe(ex.x);
    expect(L.spaceFor(ex.id)).toBe(s); // pressed again: the same space
    const task = L.newFrame("task", "Try it");
    expect(L.spaceFor(task.id)).toBe(L.workOf(task.id));
  });

  it("its own feedback goes further left, never over the frame it belongs to", () => {
    const L = new FrameLayout();
    const ex = L.newFrame("explain", "Welcome");
    const s = L.spaceFor(ex.id);
    const fb = L.feedbackFor(s.id);
    for (let i = 0; i < 6; i++) L.place(fb.id, 300, 40);
    expect(fb.x + fb.w).toBeLessThanOrEqual(s.x - GAP / 2);
    expect(fb.y).toBe(s.y);
  });

  it("moves down with its row, and the next frame goes below the row", () => {
    const L = new FrameLayout();
    const a = L.newFrame("explain", "A");
    const s = L.spaceFor(a.id);
    const b = L.newFrame("task", "B");
    expect(b.y).toBeGreaterThanOrEqual(Math.max(a.y + a.h, s.y + s.h) + GAP);
    for (let i = 0; i < 10; i++) L.place(a.id, 600, 200);
    expect(b.y).toBeGreaterThanOrEqual(Math.max(a.y + a.h, s.y + s.h) + GAP);
    expect(s.y).toBe(a.y);
  });
});
