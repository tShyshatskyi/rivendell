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

function fmt(n: number): string {
  return Math.abs(n) >= 1000 || (Math.abs(n) < 0.01 && n !== 0) ? n.toExponential(1) : String(+n.toFixed(2));
}

export function plotToSvg(spec: PlotSpec): { svg: string; width: number; height: number } {
  const width = spec.width ?? 640;
  const height = spec.height ?? 420;
  const [x0, x1] = spec.xRange;
  const [y0, y1] = spec.yRange;
  if (!(x1 > x0) || !(y1 > y0)) throw new PlotError("xRange and yRange must be [min, max] with min < max");

  const m = { l: 56, r: 70, t: spec.title ? 40 : 18, b: 48 };
  const pw = width - m.l - m.r;
  const ph = height - m.t - m.b;
  const sx = (x: number) => m.l + ((x - x0) / (x1 - x0)) * pw;
  const sy = (y: number) => m.t + ph - ((y - y0) / (y1 - y0)) * ph;
  const r = (n: number) => n.toFixed(1);

  const curves = (spec.curves ?? []).map((c, i) => ({ ...c, f: compileExpr(c.expr), color: c.color ?? PALETTE[i % PALETTE.length] }));
  const shades = (spec.shade ?? []).map((s) => ({ ...s, f: compileExpr(s.between[0]), g: compileExpr(s.between[1]) }));

  const parts: string[] = [];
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
        if (Number.isFinite(my)) parts.push(`<text x="${r(sx(mx))}" y="${r(sy(my))}" text-anchor="middle" font-size="15" fill="#343a40">${escapeXml(s.label)}</text>`);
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
  if (spec.xLabel) parts.push(`<text x="${m.l + pw + 12}" y="${r(ay + 4)}" font-size="15" fill="#343a40">${escapeXml(spec.xLabel)}</text>`);
  if (spec.yLabel) parts.push(`<text x="${r(ax + 6)}" y="${m.t - 4}" font-size="15" fill="#343a40">${escapeXml(spec.yLabel)}</text>`);
  if (spec.title) parts.push(`<text x="${width / 2}" y="24" text-anchor="middle" font-size="17" font-weight="bold" fill="#212529">${escapeXml(spec.title)}</text>`);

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
    if (c.label && last) {
      parts.push(`<text x="${r(sx(last[0]) + 6)}" y="${r(sy(last[1]))}" font-size="16" font-weight="bold" fill="${c.color}">${escapeXml(c.label)}</text>`);
    }
  }

  for (const s of spec.segments ?? []) {
    const dash = s.dashed ? ` stroke-dasharray="6 5"` : "";
    parts.push(`<line x1="${r(sx(s.from[0]))}" y1="${r(sy(s.from[1]))}" x2="${r(sx(s.to[0]))}" y2="${r(sy(s.to[1]))}" stroke="#495057" stroke-width="2"${dash}/>`);
    if (s.label) parts.push(`<text x="${r(sx(s.to[0]) + 6)}" y="${r(sy(s.to[1]))}" font-size="14" fill="#495057">${escapeXml(s.label)}</text>`);
  }

  for (const p of spec.points ?? []) {
    const px = sx(p.x);
    const py = sy(p.y);
    if (p.guides) {
      parts.push(`<line x1="${r(px)}" y1="${r(py)}" x2="${r(px)}" y2="${r(ay)}" stroke="#868e96" stroke-dasharray="5 4"/>`);
      parts.push(`<line x1="${r(px)}" y1="${r(py)}" x2="${r(ax)}" y2="${r(py)}" stroke="#868e96" stroke-dasharray="5 4"/>`);
    }
    parts.push(`<circle cx="${r(px)}" cy="${r(py)}" r="5" fill="#212529"/>`);
    if (p.label) parts.push(`<text x="${r(px + 8)}" y="${r(py - 8)}" font-size="15" font-weight="bold" fill="#212529">${escapeXml(p.label)}</text>`);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">${parts.join("")}</svg>`;
  return { svg, width, height };
}
