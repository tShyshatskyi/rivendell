import { describe, it, expect } from "vitest";
import { FrameLayout } from "../src/server/layout";

describe("FrameLayout", () => {
  it("places frames left to right with a gap", () => {
    const l = new FrameLayout();
    const a = l.newFrame("explain", "A");
    const b = l.newFrame("task", "B");
    expect(a.w).toBe(1400);
    expect(a.h).toBe(900);
    expect(b.x).toBe(a.x + 1600);
    expect(b.y).toBe(a.y);
  });

  it("flows content in rows and wraps", () => {
    const l = new FrameLayout();
    const f = l.newFrame("explain", "A");
    const p1 = l.place(f.id, 600, 200);
    const p2 = l.place(f.id, 600, 300);
    const p3 = l.place(f.id, 600, 100);
    expect(p1).toEqual({ x: f.x + 40, y: f.y + 40 });
    expect(p2.y).toBe(p1.y);
    expect(p2.x).toBe(p1.x + 640);
    expect(p3.x).toBe(f.x + 40);
    expect(p3.y).toBe(p1.y + 300 + 40);
  });

  it("grows the frame when content overflows", () => {
    const l = new FrameLayout();
    const f = l.newFrame("explain", "A");
    l.place(f.id, 1300, 700);
    l.place(f.id, 1300, 500);
    expect(l.get(f.id)!.h).toBeGreaterThanOrEqual(40 + 700 + 40 + 500 + 40);
  });

  it("puts a feedback frame under its task frame", () => {
    const l = new FrameLayout();
    l.newFrame("explain", "A");
    const t = l.newFrame("task", "T");
    const fb = l.feedbackFor(t.id);
    expect(fb.x).toBe(t.x);
    expect(fb.y).toBe(t.y + t.h + 200);
    expect(l.feedbackFor(t.id).id).toBe(fb.id);
    const next = l.newFrame("explain", "C");
    expect(next.x).toBe(t.x + 1600);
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
