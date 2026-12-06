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

describe("graph labels", () => {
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
