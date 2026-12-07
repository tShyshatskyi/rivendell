import { describe, it, expect } from "vitest";
import { marksSkeleton } from "../src/server/mcp/tools";

type Sk = { type: string; x: number; y: number; width?: number; height?: number; points?: number[][]; text?: string; strokeWidth?: number; opacity?: number; strokeStyle?: string; fontSize?: number };
const b = { x: 0, y: 0, w: 1000, h: 500 };
const bottomOf = (t: Sk) => t.y + (t.text!.split("\n").length * t.fontSize! * 1.25);

describe("a teacher's marks stay readable", () => {
  it("labels go right of the mark, never on the writing", () => {
    const sk = marksSkeleton([{ box: [0.1, 0.2, 0.3, 0.4], kind: "circle", label: "1: 1/0.2 = 5" }], b) as Sk[];
    const label = sk.find((e) => e.type === "text" && e.text?.includes("1/0.2"))!;
    expect(label.x).toBeGreaterThan(300);
    // a dashed leader connects the mark to its label
    expect(sk.some((e) => e.type === "line" && e.strokeStyle === "dashed")).toBe(true);
  });

  it("with no room in the frame, the label goes in a narrow margin (the feedback frame is 200 px to the right)", () => {
    const full = [{ x: 0, y: 0, w: 1000, h: 500 }];
    const sk = marksSkeleton([{ box: [0.1, 0.2, 0.3, 0.4], kind: "circle", label: "1: the denominator should be the average price" }], b, full) as Sk[];
    const label = sk.find((e) => e.type === "text" && e.text?.includes("denominator"))!;
    expect(label.x + label.width!).toBeLessThan(b.x + b.w + 200);
  });

  it("a numbered mistake gets its number right at the mark", () => {
    const sk = marksSkeleton([{ box: [0.1, 0.2, 0.3, 0.4], kind: "circle", label: "2: sign" }], b) as Sk[];
    const badge = sk.find((e) => e.type === "text" && e.text === "2")!;
    expect(badge.x).toBeGreaterThan(250);
    expect(badge.x).toBeLessThan(400);
  });

  it("labels in the margin don't overlap", () => {
    const sk = marksSkeleton(
      [
        { box: [0.1, 0.2, 0.3, 0.22], kind: "underline", label: "1: a long note that wraps onto a few lines here" },
        { box: [0.1, 0.23, 0.3, 0.25], kind: "underline", label: "2: another one" },
      ],
      b,
    ) as Sk[];
    const [l1, l2] = sk.filter((e) => e.type === "text" && /^[12]:/.test(e.text ?? ""));
    expect(l2.y).toBeGreaterThanOrEqual(bottomOf(l1));
  });

  it("strike-through is a thin, see-through horizontal line, not a diagonal over the text", () => {
    const sk = marksSkeleton([{ box: [0.1, 0.2, 0.9, 0.4], kind: "strike" }], b) as Sk[];
    const line = sk.find((e) => e.type === "line")!;
    expect(line.points![1][1]).toBe(0);
    expect(line.strokeWidth).toBeLessThanOrEqual(1.5);
    expect(line.opacity).toBeLessThanOrEqual(70);
  });

  it("rings and underlines are see-through so the writing under them stays readable", () => {
    const sk = marksSkeleton([{ box: [0.1, 0.2, 0.3, 0.4], kind: "circle" }, { box: [0.1, 0.5, 0.3, 0.6], kind: "underline" }], b) as Sk[];
    for (const e of sk.filter((e) => e.type === "ellipse" || e.type === "line")) expect(e.opacity).toBeLessThanOrEqual(80);
  });
});

describe("labels sit right next to the writing", () => {
  it("a label goes just right of what is written at its height, not at the far edge of a wide frame", () => {
    const wide = { x: 0, y: 0, w: 1400, h: 600 };
    const ink = [{ x: 100, y: 280, w: 500, h: 60 }]; // the line with the mistake ends at x = 600
    const sk = marksSkeleton([{ box: [0.3, 0.47, 0.4, 0.55], kind: "circle", label: "1: sign" }], wide, ink) as Sk[];
    const label = sk.find((e) => e.type === "text" && e.text === "1: sign")!;
    expect(label.x).toBeGreaterThan(600);
    expect(label.x).toBeLessThan(800);
  });

  it("it steps past other things at that height (a table the tutor drew)", () => {
    const wide = { x: 0, y: 0, w: 1400, h: 600 };
    const ink = [{ x: 100, y: 280, w: 500, h: 60 }, { x: 700, y: 250, w: 400, h: 150 }];
    const sk = marksSkeleton([{ box: [0.3, 0.47, 0.4, 0.55], kind: "circle", label: "1: sign" }], wide, ink) as Sk[];
    expect(sk.find((e) => e.type === "text" && e.text === "1: sign")!.x).toBeGreaterThan(1100);
  });
});

describe("marks land on the student's strokes", () => {
  it("a slightly-off box moves onto the strokes it was meant for", async () => {
    const { snapToInk } = await import("../src/server/mcp/tools");
    const ink = [
      { x: 200, y: 300, w: 120, h: 40, own: true }, // "1/0.2 = 5"
      { x: 330, y: 305, w: 40, h: 35, own: true },
      { x: 200, y: 500, w: 200, h: 40, own: true }, // the next line, far below
    ];
    const s = snapToInk({ x0: 230, y0: 330, x1: 400, y1: 380 }, ink);
    expect(s).toEqual({ x0: 200, y0: 300, x1: 370, y1: 340 });
  });
  it("the tutor's own drawings and empty places leave the box as it was", async () => {
    const { snapToInk } = await import("../src/server/mcp/tools");
    const box = { x0: 100, y0: 100, x1: 200, y1: 150 };
    expect(snapToInk(box, [{ x: 110, y: 110, w: 50, h: 20 }])).toEqual(box);
    expect(snapToInk(box, [])).toEqual(box);
  });
  it("a huge stroke nearby doesn't blow the mark up beyond its surroundings", async () => {
    const { snapToInk } = await import("../src/server/mcp/tools");
    const s = snapToInk({ x0: 100, y0: 100, x1: 200, y1: 150 }, [{ x: 0, y: 0, w: 300, h: 260, own: true }]);
    expect(s.x0).toBeGreaterThanOrEqual(70);
    expect(s.x1).toBeLessThanOrEqual(230);
  });
});
