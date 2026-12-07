import { describe, it, expect } from "vitest";
import { FrameLayout, GAP, WRITE_SPACE } from "../src/server/layout";

const stroke = (x: number, y: number, w: number, h: number) => ({ id: `s${x}-${y}`, type: "freedraw", x, y, width: w, height: h });

describe("the layout makes room for the student's own writing", () => {
  it("a new frame goes below the student's strokes outside every frame", () => {
    const L = new FrameLayout();
    const a = L.newFrame("explain", "A");
    L.studentWork([stroke(0, a.y + a.h + 50, 600, 900)]);
    const b = L.newFrame("explain", "B");
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.h + 50 + 900 + GAP);
  });

  it("a task's work frame grows when the student writes near its bottom, and the frames below move down", () => {
    const L = new FrameLayout();
    const t = L.newFrame("task", "T");
    const w = L.workOf(t.id)!;
    const below = L.newFrame("explain", "Next");
    const y0 = below.y;
    const h0 = w.h;
    L.studentWork([stroke(w.x + 100, w.y + w.h - 60, 400, 50)]);
    expect(w.h).toBeGreaterThan(h0);
    expect(below.y).toBeGreaterThan(y0);
    expect(L.takeShifts().length).toBeGreaterThan(0);
  });

  it("writing in the middle of a work frame does not grow it", () => {
    const L = new FrameLayout();
    const t = L.newFrame("task", "T");
    const w = L.workOf(t.id)!;
    const h0 = w.h;
    L.studentWork([stroke(w.x + 100, w.y + 100, 400, 60)]);
    expect(w.h).toBe(h0);
  });

  it("the next task gets as much room as the student used last time", () => {
    const L = new FrameLayout();
    const t = L.newFrame("task", "T1");
    const w = L.workOf(t.id)!;
    // the student filled the room and kept going: 900 px of writing
    L.studentWork([stroke(w.x + 100, w.y + 60, 500, 900)]);
    const t2 = L.newFrame("task", "T2");
    expect(L.workOf(t2.id)!.h).toBeGreaterThan(WRITE_SPACE + 300);
  });

  it("someone who writes small gets a smaller box, never below a minimum", () => {
    const L = new FrameLayout();
    const t = L.newFrame("task", "T1");
    const w = L.workOf(t.id)!;
    L.studentWork([stroke(w.x + 100, w.y + 60, 300, 80)]);
    const w2 = L.workOf(L.newFrame("task", "T2").id)!;
    expect(w2.h).toBeLessThan(WRITE_SPACE + 100);
    expect(w2.h).toBeGreaterThanOrEqual(300);
  });

  it("the tutor's own elements and deleted strokes don't count", () => {
    const L = new FrameLayout();
    const a = L.newFrame("explain", "A");
    L.studentWork([{ ...stroke(0, a.y + a.h + 50, 600, 3000), customData: { tutor: true } }, { ...stroke(0, 5000, 10, 10), isDeleted: true }]);
    const b = L.newFrame("explain", "B");
    expect(b.y).toBe(a.y + a.h + GAP);
  });
});
