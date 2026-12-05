import { describe, it, expect } from "vitest";
import { plotToSvg, PlotError } from "../src/server/render/plot";
import { texToSvg, MathError } from "../src/server/render/math";

describe("plotToSvg", () => {
  const spec = {
    xRange: [0, 10] as [number, number],
    yRange: [0, 10] as [number, number],
    curves: [{ expr: "10-x", label: "D" }, { expr: "x", label: "S" }],
    points: [{ x: 5, y: 5, label: "E", guides: true }],
  };
  it("draws curves, labels and points", () => {
    const { svg, width, height } = plotToSvg(spec);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.match(/<path class="curve"/g)?.length).toBe(2);
    for (const l of [">D<", ">S<", ">E<"]) expect(svg).toContain(l);
    expect(width).toBe(640);
    expect(height).toBe(420);
  });
  it("rejects a broken expression", () => {
    expect(() => plotToSvg({ ...spec, curves: [{ expr: "10-" }] })).toThrow(PlotError);
  });
  it("clips values outside the y range without NaN", () => {
    const { svg } = plotToSvg({ xRange: [-5, 5], yRange: [0, 4], curves: [{ expr: "x^2" }, { expr: "1/x" }] });
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("Infinity");
  });
  it("escapes labels", () => {
    const { svg } = plotToSvg({ ...spec, title: "a<b & c" });
    expect(svg).toContain("a&lt;b &amp; c");
  });
});

describe("texToSvg", () => {
  it("renders a fraction", () => {
    const r = texToSvg("\\frac{a}{b}");
    expect(r.svg).toContain("<svg");
    expect(r.width).toBeGreaterThan(0);
    expect(r.height).toBeGreaterThan(0);
  });
  it("rejects broken latex", () => {
    expect(() => texToSvg("\\frac{a")).toThrow(MathError);
  });
});
