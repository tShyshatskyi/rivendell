import { describe, it, expect } from "vitest";
import { axisTicks, fittedRange, plotToSvg } from "../src/server/render/plot";

describe("graph axes show the numbers that matter", () => {
  it("a labelled point's coordinates are ticks on the axes", () => {
    const t = axisTicks(0, 20, [12.5]);
    expect(t.map((x) => x.v)).toContain(12.5);
    expect(t.find((x) => x.v === 12.5)!.point).toBe(true);
    // a regular tick right next to it gives way
    expect(t.some((x) => x.v === 12 || x.v === 13)).toBe(false);
  });

  it("the svg has the point's value at the axis", () => {
    const { svg } = plotToSvg({ xRange: [0, 14], yRange: [0, 20], curves: [{ expr: "20 - x" }], points: [{ x: 8, y: 12, label: "E", guides: true }] });
    expect(svg).toMatch(/>8<\/text>/);
    expect(svg).toMatch(/>12<\/text>/);
  });

  it("a curve slightly over the top makes the y axis taller instead of being cut off", () => {
    const r = fittedRange({ xRange: [0, 10], yRange: [0, 30], curves: [{ expr: "-x^3/3 + 3*x^2" }] }); // peaks at 33.3 (x = 6)
    expect(r[1]).toBeGreaterThan(33.3);
    expect(r[1]).toBeLessThanOrEqual(40);
  });

  it("an asymptote (a curve far off the top) does not blow the axis up", () => {
    expect(fittedRange({ xRange: [0.01, 10], yRange: [0, 10], curves: [{ expr: "1/x" }] })).toEqual([0, 10]);
  });
});
