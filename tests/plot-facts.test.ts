import { describe, it, expect } from "vitest";
import { plotFacts } from "../src/server/render/plot";

const base = { xRange: [0, 14] as [number, number], yRange: [0, 20] as [number, number] };
const curves = [
  { expr: "20 - x", label: "Demand" },
  { expr: "x", label: "S" },
  { expr: "x + 5", label: "S + t" },
];

describe("plotFacts: what the graph really shows, so the tutor's numbers match it", () => {
  it("finds where the curves cross", () => {
    const r = plotFacts({ ...base, curves });
    expect(r.facts.join("\n")).toMatch(/Demand and S cross at \(10, 10\)/);
    expect(r.facts.join("\n")).toMatch(/Demand and S \+ t cross at \(7\.5, 12\.5\)/);
    expect(r.problems).toEqual([]);
  });

  it("says which curves a labelled point is on", () => {
    const r = plotFacts({ ...base, curves, points: [{ x: 7.5, y: 12.5, label: "Pb = 12.5" }] });
    expect(r.facts.join("\n")).toMatch(/"Pb = 12.5" \(7\.5, 12\.5\) is on Demand and S \+ t/);
    expect(r.problems).toEqual([]);
  });

  it("a point on no curve is a problem", () => {
    const r = plotFacts({ ...base, curves, points: [{ x: 9, y: 12.5, label: "Pb" }] }); // Demand is 11 at x = 9, S + t is 14
    expect(r.problems.join("\n")).toMatch(/"Pb" \(9, 12\.5\) is on no curve/);
  });

  it("a label's number that disagrees with the point is a problem", () => {
    const r = plotFacts({ ...base, curves, points: [{ x: 7.5, y: 12.5, label: "Pb = 11 (buyers pay)" }] });
    expect(r.problems.join("\n")).toMatch(/says 11.*12\.5/);
  });

  it("a curve labelled as shifted by t must be parallel to one of the others", () => {
    const bad = plotFacts({ ...base, curves: [{ expr: "20 - x", label: "Demand" }, { expr: "4 + 0.1*x", label: "S (before tax)" }, { expr: "8 + 0.05*x", label: "S (after tax, shifted up by t=5)" }] });
    expect(bad.problems.join("\n")).toMatch(/shifted up by 5/);
    const good = plotFacts({ ...base, curves: [{ expr: "4 + 0.1*x", label: "S (before tax)" }, { expr: "9 + 0.1*x", label: "S (after tax, shifted up by t=5)" }] });
    expect(good.problems).toEqual([]);
    expect(good.facts.join("\n")).toMatch(/S \(after tax, shifted up by t=5\) is S \(before tax\) shifted up by 5/);
  });

  it("points on an axis and segment ends are fine (guides, axis marks)", () => {
    const r = plotFacts({
      ...base,
      curves,
      points: [{ x: 0, y: 12.5, label: "Pb" }, { x: 3, y: 4, label: "A" }],
      segments: [{ from: [3, 4], to: [3, 9] }],
    });
    expect(r.problems).toEqual([]);
  });
});
