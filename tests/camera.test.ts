import { describe, it, expect } from "vitest";
import { scrollFor, startZoom, visibleBox } from "../src/web/board/camera";

const ins = { left: 0, top: 0, right: 0, bottom: 0 };
const v = { scrollX: 0, scrollY: 0, zoom: 0.5, width: 1000, height: 800 }; // shows board 0..2000 × 0..1600

describe("the camera follows the tutor without zooming", () => {
  it("does not move for something already on screen", () => {
    expect(scrollFor(v, ins, { x: 100, y: 100, w: 500, h: 500 })).toBeNull();
  });

  it("scrolls down just enough to show a new frame below, keeping the zoom", () => {
    const s = scrollFor(v, ins, { x: 0, y: 1500, w: 1400, h: 400 })!;
    const after = visibleBox({ ...v, ...s }, ins);
    expect(after.y + after.h).toBeCloseTo(1900);
    expect(after.x).toBe(0); // it fit sideways: no sideways move
  });

  it("a frame taller than the screen is shown from its top", () => {
    const s = scrollFor(v, ins, { x: 0, y: 3000, w: 1400, h: 2400 })!;
    expect(visibleBox({ ...v, ...s }, ins).y).toBe(3000);
  });

  it("keeps the insets clear (the toolbar)", () => {
    const withBar = { ...ins, top: 80 };
    const s = scrollFor(v, withBar, { x: 0, y: 5000, w: 400, h: 200 })!; // a jump: shown from its top
    // the frame's top lands 80 screen px below the top of the screen
    expect((5000 + s.scrollY) * v.zoom).toBeCloseTo(80);
  });

  it("shows the feedback with the work when both fit", () => {
    const s = scrollFor(v, ins, { x: 2500, y: 0, w: 600, h: 400 }, { x: 1300, y: 0, w: 1000, h: 400 })!;
    const after = visibleBox({ ...v, ...s }, ins);
    expect(after.x).toBeLessThanOrEqual(1300);
    expect(after.x + after.w).toBeGreaterThanOrEqual(3100);
  });

  it("starts at a zoom that fits the notebook's width", () => {
    expect(startZoom({ width: 1000 }, ins, 1400)).toBeCloseTo(0.7);
    expect(startZoom({ width: 3000 }, ins, 1400)).toBe(1.2);
  });
});

describe("a task with its work frame beside it", () => {
  it("too wide together: the camera shows where they meet, with the start of the task's statement", () => {
    const work = { x: -1300, y: 3000, w: 1100, h: 500 };
    const task = { x: 0, y: 3000, w: 1200, h: 300 };
    const s = scrollFor(v, ins, work, task)!; // shows 2000 board px across: the two together are 2500
    const after = visibleBox({ ...v, ...s }, ins);
    expect(after.x).toBeLessThan(task.x); // some of the work frame
    expect(after.x + after.w).toBeGreaterThan(task.x + 0.4 * after.w - 1); // and a good part of the task
    expect(after.x).toBeGreaterThanOrEqual(work.x);
  });
});
