// Renders a function/data plot spec to a standalone SVG string.
// The agent describes the plot; we draw it precisely.
import { compile, type EvalFunction } from "mathjs";

export class PlotError extends Error {}

export type PlotSpec = {
  xRange: [number, number];
  yRange: [number, number];
  xLabel?: string;
  yLabel?: string;
  title?: string;
  curves?: { expr: string; label?: string; color?: string; dashed?: boolean; domain?: [number, number] }[];
  points?: { x: number; y: number; label?: string; guides?: boolean }[];
  segments?: { from: [number, number]; to: [number, number]; label?: string; dashed?: boolean }[];
  shade?: { between: [string, string]; from: number; to: number; color?: string; label?: string }[];
  width?: number;
  height?: number;
};

const PALETTE = ["#1971c2", "#e03131", "#2f9e44", "#f08c00", "#9c36b5", "#0c8599"];
const FONT = "Virgil, Segoe UI, sans-serif";
const SAMPLES = 240;

export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function compileExpr(expr: string): EvalFunction {
  try {
    const f = compile(expr);
    const probe = f.evaluate({ x: 1 });
    if (typeof probe !== "number" && !(probe && typeof probe === "object" && "re" in probe)) {
      throw new Error(`expression must give a number, got ${typeof probe}`);
    }
    return f;
  } catch (e) {
    throw new PlotError(`Bad expression "${expr}": ${(e as Error).message}`);
  }
}

function evalAt(f: EvalFunction, x: number): number {
  try {
    const v = f.evaluate({ x });
    return typeof v === "number" ? v : NaN;
  } catch {
    return NaN;
  }
}

function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count + 1) ?? raw;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(+v.toFixed(10));
  return ticks;
}

type Anchor = "start" | "middle" | "end";
type Box = { x0: number; y0: number; x1: number; y1: number };
type Label = { text: string; size: number; bold?: boolean; color: string; tries: [number, number, Anchor][] };

/** Rough text width: the board shows plots as images, where the font is a system sans (about 0.6 em a character). */
const textW = (text: string, size: number) => text.length * size * 0.6;

function boxOf(text: string, size: number, x: number, y: number, anchor: Anchor): Box {
  const w = textW(text, size);
  const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
  return { x0, x1: x0 + w, y0: y - size * 0.8, y1: y + size * 0.25 };
}

const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Puts each label at the first of its candidate spots that stays inside the picture and clear of everything placed
 *  so far; if none is clear, at the inside spot that covers the least. */
function placeLabels(labels: Label[], taken: Box[], width: number, height: number): string[] {
  const out: string[] = [];
  for (const l of labels) {
    let best: { x: number; y: number; a: Anchor; box: Box; cost: number } | null = null;
    for (const [x, y, a] of l.tries) {
      const box = boxOf(l.text, l.size, x, y, a);
      const outside = box.x0 < 0 || box.y0 < 0 || box.x1 > width || box.y1 > height;
      const cost = (outside ? 1e6 : 0) + taken.filter((t) => hits(t, box)).length;
      if (!best || cost < best.cost) best = { x, y, a, box, cost };
      if (cost === 0) break;
    }
    if (!best) continue;
    taken.push(best.box);
    const weight = l.bold ? ` font-weight="bold"` : "";
    out.push(`<text x="${best.x.toFixed(1)}" y="${best.y.toFixed(1)}" text-anchor="${best.a}" font-size="${l.size}"${weight} fill="${l.color}">${escapeXml(l.text)}</text>`);
  }
  return out;
}

/** Candidate spots around an anchor point, nearest first, stepping further out. */
function around(px: number, py: number, size: number): [number, number, Anchor][] {
  const out: [number, number, Anchor][] = [];
  for (const d of [8, 16, 26, 38]) {
    out.push([px + d, py - d, "start"], [px - d, py - d, "end"], [px + d, py + d + size * 0.6, "start"], [px - d, py + d + size * 0.6, "end"]);
    out.push([px + d + 2, py + size * 0.3, "start"], [px - d - 2, py + size * 0.3, "end"], [px, py - d - 2, "middle"], [px, py + d + size, "middle"]);
  }
  return out;
}

/** Spots for a label hung at the right of a point (curve ends), moving up and down in steps. */
function beside(px: number, py: number, size: number): [number, number, Anchor][] {
  const out: [number, number, Anchor][] = [];
  for (let k = 0; k <= 8; k++) for (const sgn of k ? [-1, 1] : [1]) out.push([px + 6, py + sgn * k * (size + 2), "start"]);
  for (let k = 0; k <= 8; k++) for (const sgn of k ? [-1, 1] : [1]) out.push([px - 6, py + sgn * k * (size + 2), "end"]);
  return out;
}

function fmt(n: number): string {
  return Math.abs(n) >= 1000 || (Math.abs(n) < 0.01 && n !== 0) ? n.toExponential(1) : String(+n.toFixed(2));
}

export function plotToSvg(spec: PlotSpec): { svg: string; width: number; height: number } {
  const [x0, x1] = spec.xRange;
  const [y0, y1] = spec.yRange;
  if (!(x1 > x0) || !(y1 > y0)) throw new PlotError("xRange and yRange must be [min, max] with min < max");

  // room on the right for the names hung at the curves' ends and the x-axis name
  const rightNeed = Math.max(
    70,
    ...(spec.curves ?? []).map((c) => (c.label ? textW(c.label, 16) + 14 : 0)),
    spec.xLabel ? textW(spec.xLabel, 15) + 16 : 0,
  );
  const width = spec.width ?? Math.round(570 + rightNeed);
  const height = spec.height ?? 420;
  const m = { l: 56, r: Math.min(rightNeed, width * 0.45), t: spec.title ? 40 : 18, b: 48 };
  const pw = width - m.l - m.r;
  const ph = height - m.t - m.b;
  const sx = (x: number) => m.l + ((x - x0) / (x1 - x0)) * pw;
  const sy = (y: number) => m.t + ph - ((y - y0) / (y1 - y0)) * ph;
  const r = (n: number) => n.toFixed(1);

  const curves = (spec.curves ?? []).map((c, i) => ({ ...c, f: compileExpr(c.expr), color: c.color ?? PALETTE[i % PALETTE.length] }));
  const shades = (spec.shade ?? []).map((s) => ({ ...s, f: compileExpr(s.between[0]), g: compileExpr(s.between[1]) }));

  const parts: string[] = [];
  const labels: Label[] = [];
  const taken: Box[] = [];
  parts.push(`<rect width="${width}" height="${height}" fill="#ffffff"/>`);
  parts.push(`<defs><clipPath id="plot"><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></clipPath></defs>`);

  // shaded areas (under curves)
  for (const s of shades) {
    const xs: number[] = [];
    for (let i = 0; i <= SAMPLES; i++) xs.push(s.from + ((s.to - s.from) * i) / SAMPLES);
    const top = xs.map((x) => [x, evalAt(s.f, x)] as const).filter(([, y]) => Number.isFinite(y));
    const bot = xs.map((x) => [x, evalAt(s.g, x)] as const).filter(([, y]) => Number.isFinite(y)).reverse();
    if (top.length && bot.length) {
      const pts = [...top, ...bot].map(([x, y]) => `${r(sx(x))},${r(sy(Math.max(y0 - 1e6, Math.min(y1 + 1e6, y))))}`);
      const color = s.color ?? "#74c0fc";
      parts.push(`<polygon clip-path="url(#plot)" points="${pts.join(" ")}" fill="${color}" fill-opacity="0.35" stroke="none"/>`);
      if (s.label) {
        const mx = (s.from + s.to) / 2;
        const my = (evalAt(s.f, mx) + evalAt(s.g, mx)) / 2;
        if (Number.isFinite(my)) {
          const tries: [number, number, Anchor][] = [];
          for (let k = 0; k <= 6; k++) for (const sgn of k ? [1, -1] : [1]) tries.push([sx(mx), sy(my) + 5 + sgn * k * 12, "middle"]);
          labels.push({ text: s.label, size: 15, color: "#343a40", tries });
        }
      }
    }
  }

  // grid + ticks
  const xt = niceTicks(x0, x1);
  const yt = niceTicks(y0, y1);
  for (const t of xt) {
    parts.push(`<line x1="${r(sx(t))}" y1="${m.t}" x2="${r(sx(t))}" y2="${m.t + ph}" stroke="#f1f3f5"/>`);
    parts.push(`<text x="${r(sx(t))}" y="${m.t + ph + 18}" text-anchor="middle" font-size="12" fill="#868e96">${fmt(t)}</text>`);
  }
  for (const t of yt) {
    parts.push(`<line x1="${m.l}" y1="${r(sy(t))}" x2="${m.l + pw}" y2="${r(sy(t))}" stroke="#f1f3f5"/>`);
    parts.push(`<text x="${m.l - 8}" y="${r(sy(t) + 4)}" text-anchor="end" font-size="12" fill="#868e96">${fmt(t)}</text>`);
  }
  // axes (at 0 if visible, else at the edge)
  const ax = x0 <= 0 && 0 <= x1 ? sx(0) : m.l;
  const ay = y0 <= 0 && 0 <= y1 ? sy(0) : m.t + ph;
  parts.push(`<line x1="${m.l}" y1="${r(ay)}" x2="${m.l + pw + 10}" y2="${r(ay)}" stroke="#343a40" stroke-width="1.5"/>`);
  parts.push(`<line x1="${r(ax)}" y1="${m.t + ph}" x2="${r(ax)}" y2="${m.t - 8}" stroke="#343a40" stroke-width="1.5"/>`);
  // fixed names go first so the movable ones keep clear of them
  const fixed: Label[] = [];
  if (spec.title) fixed.push({ text: spec.title, size: 17, bold: true, color: "#212529", tries: [[width / 2, 24, "middle"]] });
  if (spec.yLabel) fixed.push({ text: spec.yLabel, size: 15, color: "#343a40", tries: [[ax + 6, m.t - 4, "start"], [ax + 6, m.t + 14, "start"]] });
  if (spec.xLabel) fixed.push({ text: spec.xLabel, size: 15, color: "#343a40", tries: [[m.l + pw + 12, ay + 4, "start"], [m.l + pw + 12, ay - 10, "start"], [m.l + pw, ay - 10, "end"]] });

  // curves: break the path on non-finite or far out-of-range values
  const ySpan = y1 - y0;
  for (const c of curves) {
    const [d0, d1] = c.domain ?? [x0, x1];
    let d = "";
    let pen = false;
    let last: [number, number] | null = null;
    for (let i = 0; i <= SAMPLES; i++) {
      const x = d0 + ((d1 - d0) * i) / SAMPLES;
      const y = evalAt(c.f, x);
      if (!Number.isFinite(y) || y > y1 + ySpan || y < y0 - ySpan) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${r(sx(x))},${r(sy(y))}`;
      pen = true;
      if (y >= y0 && y <= y1) last = [x, y];
    }
    const dash = c.dashed ? ` stroke-dasharray="8 6"` : "";
    parts.push(`<path class="curve" clip-path="url(#plot)" d="${d || "M0,0"}" fill="none" stroke="${c.color}" stroke-width="2.5"${dash}/>`);
    if (c.label && last) labels.push({ text: c.label, size: 16, bold: true, color: c.color, tries: beside(sx(last[0]), sy(last[1]) + 5, 16) });
  }

  for (const s of spec.segments ?? []) {
    const dash = s.dashed ? ` stroke-dasharray="6 5"` : "";
    parts.push(`<line x1="${r(sx(s.from[0]))}" y1="${r(sy(s.from[1]))}" x2="${r(sx(s.to[0]))}" y2="${r(sy(s.to[1]))}" stroke="#495057" stroke-width="2"${dash}/>`);
    if (s.label) labels.push({ text: s.label, size: 14, color: "#495057", tries: beside(sx(s.to[0]), sy(s.to[1]) + 4, 14) });
  }

  for (const p of spec.points ?? []) {
    const px = sx(p.x);
    const py = sy(p.y);
    if (p.guides) {
      parts.push(`<line x1="${r(px)}" y1="${r(py)}" x2="${r(px)}" y2="${r(ay)}" stroke="#868e96" stroke-dasharray="5 4"/>`);
      parts.push(`<line x1="${r(px)}" y1="${r(py)}" x2="${r(ax)}" y2="${r(py)}" stroke="#868e96" stroke-dasharray="5 4"/>`);
    }
    parts.push(`<circle cx="${r(px)}" cy="${r(py)}" r="5" fill="#212529"/>`);
    taken.push({ x0: px - 6, x1: px + 6, y0: py - 6, y1: py + 6 });
  }
  // point names before the rest: they belong closest to their dot
  const pointLabels: Label[] = (spec.points ?? [])
    .filter((p) => p.label)
    .map((p) => ({ text: p.label!, size: 15, bold: true, color: "#212529", tries: around(sx(p.x), sy(p.y), 15) }));
  parts.push(...placeLabels([...fixed, ...pointLabels, ...labels], taken, width, height));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">${parts.join("")}</svg>`;
  return { svg, width, height };
}
