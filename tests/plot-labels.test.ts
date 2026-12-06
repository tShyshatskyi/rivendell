import { describe, expect, it } from "vitest";
import { plotToSvg, type PlotSpec } from "../src/server/render/plot";

type Box = { text: string; x0: number; x1: number; y0: number; y1: number };

// The same width estimate the renderer must respect: about 0.6 em per character.
function labelBoxes(svg: string): Box[] {
  const out: Box[] = [];
  for (const m of svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
    const a = m[1];
    const num = (k: string) => Number(new RegExp(`${k}="([-\\d.]+)"`).exec(a)?.[1]);
    const anchor = /text-anchor="(\w+)"/.exec(a)?.[1] ?? "start";
    const fs = num("font-size");
    const w = m[2].length * fs * 0.6;
    const x = num("x");
    const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
    out.push({ text: m[2], x0, x1: x0 + w, y0: num("y") - fs * 0.8, y1: num("y") + fs * 0.25 });
  }
  return out;
}

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

const market: PlotSpec = {
  xRange: [0, 10],
  yRange: [0, 10],
  xLabel: "Quantity (Q)",
  yLabel: "Price (P)",
  title: "Market for apples",
  curves: [
    { expr: "9 - 0.8*x", label: "Demand (D)" },
    { expr: "1 + 0.8*x", label: "Supply (S)" },
    { expr: "2.5 + 0.8*x", label: "Supply after a bad harvest (S')", dashed: true },
  ],
  points: [
    { x: 5, y: 5, label: "E (equilibrium)", guides: true },
    { x: 4.06, y: 5.75, label: "E'", guides: true },
  ],
  shade: [{ between: ["9 - 0.8*x", "5"], from: 0, to: 5, label: "Consumer surplus" }],
};

// the user's real graph from a lesson, where the lines crossed the area and point names
const surplus: PlotSpec = {
  title: "The Market for Any Good",
  xLabel: "Quantity (how much is bought/sold)",
  yLabel: "Price ($)",
  xRange: [0, 10],
  yRange: [0, 10],
  curves: [
    { expr: "9 - x", color: "#2563eb", label: "Demand (D) — buyers" },
    { expr: "1 + x", color: "#dc2626", label: "Supply (S) — sellers" },
  ],
  points: [{ x: 4, y: 5, label: "P* = 5  (equilibrium price)", guides: true }],
  shade: [
    { between: ["9 - x", "5"], from: 0, to: 4, color: "#bfdbfe", label: "Consumer surplus" },
    { between: ["5", "1 + x"], from: 0, to: 4, color: "#fecaca", label: "Producer surplus" },
  ],
};

/** Every drawn line, as the points of its path and of the dashed guides. */
function linePoints(svg: string): [number, number][] {
  const pts: [number, number][] = [];
  for (const m of svg.matchAll(/<path class="curve"[^>]* d="([^"]+)"/g))
    for (const p of m[1].matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)) pts.push([Number(p[1]), Number(p[2])]);
  for (const m of svg.matchAll(/<line x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)" stroke="#868e96"/g)) {
    const [x1, y1, x2, y2] = m.slice(1, 5).map(Number);
    for (let t = 0; t <= 1; t += 0.01) pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
  }
  return pts;
}

describe("graph labels", () => {
  it("keeps names of areas and points clear of the lines", () => {
    const { svg } = plotToSvg(surplus);
    const pts = linePoints(svg);
    expect(pts.length).toBeGreaterThan(100);
    for (const b of labelBoxes(svg).filter((x) => /surplus|P\*/.test(x.text))) {
      const crossing = pts.filter(([x, y]) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1);
      expect(crossing.length, b.text).toBe(0);
    }
  });

  it("puts an area's name inside its area", () => {
    const { svg } = plotToSvg(surplus);
    const cs = labelBoxes(svg).find((b) => b.text === "Consumer surplus")!;
    const ps = labelBoxes(svg).find((b) => b.text === "Producer surplus")!;
    // price 5 is the border between the two areas: consumer surplus above it, producer surplus below
    const y5 = Number(/<line x1="[-\d.]+" y1="([-\d.]+)" x2="[-\d.]+" y2="[-\d.]+" stroke="#868e96"/.exec(svg.split("<circle")[0].slice(-400))?.[1] ?? NaN);
    expect(cs.y1).toBeLessThanOrEqual(y5 + 1);
    expect(ps.y0).toBeGreaterThanOrEqual(y5 - 1);
  });

  it("keeps every label inside the picture", () => {
    const { svg, width, height } = plotToSvg(market);
    for (const b of labelBoxes(svg)) {
      expect(b.x0, b.text).toBeGreaterThanOrEqual(0);
      expect(b.x1, b.text).toBeLessThanOrEqual(width);
      expect(b.y0, b.text).toBeGreaterThanOrEqual(0);
      expect(b.y1, b.text).toBeLessThanOrEqual(height);
    }
  });

  it("never puts a curve, point or area name on top of another", () => {
    const { svg } = plotToSvg(market);
    const names = ["Demand (D)", "Supply (S)", "Supply after a bad harvest (S')", "E (equilibrium)", "E'", "Consumer surplus", "Quantity (Q)", "Price (P)", "Market for apples"];
    const boxes = labelBoxes(svg).filter((b) => names.includes(b.text.replace(/&apos;|&#39;/g, "'")));
    expect(boxes).toHaveLength(names.length);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j]), `${boxes[i].text} / ${boxes[j].text}`).toBe(false);
  });

  it("separates curve names that end at the same place", () => {
    const { svg } = plotToSvg({ xRange: [0, 10], yRange: [0, 10], curves: [{ expr: "x", label: "Old supply" }, { expr: "x + 0.2", label: "New supply" }] });
    const [a, b] = labelBoxes(svg).filter((x) => x.text.endsWith("supply"));
    expect(overlaps(a, b)).toBe(false);
  });
});

describe("tick labels", () => {
  it("writes thousands as plain numbers, and only huge or tiny ones in exponent form", () => {
    const svg = plotToSvg({ xRange: [0, 1000], yRange: [0, 5_000_000] }).svg;
    expect(svg).toContain(">1000<");
    expect(svg).not.toContain("1.0e+3");
    expect(svg).toContain("e+6");
  });
});
