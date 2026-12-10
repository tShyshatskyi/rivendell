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

/** Ticks for an axis: the regular nice ones, plus the coordinates of labelled points (marked), which push aside a
 * regular tick too close to them. */
export function axisTicks(min: number, max: number, pointValues: number[]): { v: number; point: boolean }[] {
  const near = (max - min) * 0.045;
  const pts = [...new Set(pointValues.filter((v) => v > min + 1e-9 && v <= max + 1e-9).map((v) => +v.toFixed(6)))];
  const regular = niceTicks(min, max).filter((t) => !pts.some((p) => Math.abs(p - t) < near));
  return [...regular.map((v) => ({ v, point: false })), ...pts.map((v) => ({ v, point: true }))].sort((a, b) => a.v - b.v);
}

/** A round number at or above v (for an axis end). */
function niceCeil(v: number): number {
  const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(v) || 1)));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * mag >= v - 1e-9) return m * mag;
  return 10 * mag;
}

/**
 * The y range to draw: the spec's, made taller when a curve goes a little over the top (so its peak is not cut off).
 * A curve far over the top (an asymptote) leaves it as it is.
 */
export function fittedRange(spec: Pick<PlotSpec, "xRange" | "yRange" | "curves" | "points">): [number, number] {
  const [x0, x1] = spec.xRange;
  const [y0, y1] = spec.yRange;
  let top = -Infinity;
  for (const c of spec.curves ?? []) {
    let f: EvalFunction;
    try {
      f = compileExpr(c.expr);
    } catch {
      continue;
    }
    const lo = c.domain?.[0] ?? x0;
    const hi = c.domain?.[1] ?? x1;
    for (let k = 0; k <= 200; k++) {
      const v = evalAt(f, lo + ((hi - lo) * k) / 200);
      if (Number.isFinite(v)) top = Math.max(top, v);
    }
  }
  for (const p of spec.points ?? []) if (Number.isFinite(p.y)) top = Math.max(top, p.y);
  if (top > y1 && top <= y1 + 0.6 * (y1 - y0)) return [y0, niceCeil(top + (y1 - y0) * 0.04)];
  return [y0, y1];
}

type Anchor = "start" | "middle" | "end";
type Box = { x0: number; y0: number; x1: number; y1: number };
type Label = { text: string; size: number; bold?: boolean; color: string; tries: [number, number, Anchor][]; fits?: (b: Box) => boolean };

/** A drawn line as small boxes, so labels can keep clear of it. */
function lineBoxes(x1: number, y1: number, x2: number, y2: number, pad = 2): Box[] {
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4));
  const out: Box[] = [];
  for (let i = 0; i < n; i++) {
    const ax = x1 + ((x2 - x1) * i) / n, ay = y1 + ((y2 - y1) * i) / n;
    const bx = x1 + ((x2 - x1) * (i + 1)) / n, by = y1 + ((y2 - y1) * (i + 1)) / n;
    out.push({ x0: Math.min(ax, bx) - pad, x1: Math.max(ax, bx) + pad, y0: Math.min(ay, by) - pad, y1: Math.max(ay, by) + pad });
  }
  return out;
}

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
      const cost = (outside ? 1e6 : 0) + (l.fits && !l.fits(box) ? 1000 : 0) + taken.filter((t) => hits(t, box)).length;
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
  return Math.abs(n) >= 1e6 || (Math.abs(n) < 0.01 && n !== 0) ? n.toExponential(1) : String(+n.toFixed(2));
}

export function plotToSvg(spec: PlotSpec): { svg: string; width: number; height: number } {
  const [x0, x1] = spec.xRange;
  const [y0, y1] = fittedRange(spec);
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
  const ix = (px: number) => x0 + ((px - m.l) / pw) * (x1 - x0);
  const iy = (py: number) => y0 + ((m.t + ph - py) / ph) * (y1 - y0);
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
        // try spots spread over the area, roomiest first; the name must sit wholly inside the area
        const tries: [number, number, Anchor][] = [];
        for (const fx of [0.33, 0.25, 0.42, 0.5, 0.18, 0.6, 0.12, 0.7, 0.8]) {
          const x = s.from + (s.to - s.from) * fx;
          const a = evalAt(s.f, x);
          const b = evalAt(s.g, x);
          if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
          for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) tries.push([sx(x), sy(Math.min(a, b) + Math.abs(a - b) * fy) + 5, "middle"]);
        }
        const inside = (bx: Box) =>
          [bx.x0, (bx.x0 + bx.x1) / 2, bx.x1].every((px) => {
            const x = ix(px);
            if (x < Math.min(s.from, s.to) || x > Math.max(s.from, s.to)) return false;
            const a = evalAt(s.f, x);
            const b = evalAt(s.g, x);
            return Math.min(a, b) <= iy(bx.y1) && iy(bx.y0) <= Math.max(a, b);
          });
        if (tries.length) labels.push({ text: s.label, size: 15, color: "#343a40", tries, fits: inside });
      }
    }
  }

  // grid + ticks
  // a labelled point's coordinates are ticks too (darker), so the numbers in the text can be read off the axes
  const xt = axisTicks(x0, x1, (spec.points ?? []).map((p) => p.x));
  const yt = axisTicks(y0, y1, (spec.points ?? []).map((p) => p.y));
  const tickStyle = (point: boolean) => (point ? `font-size="13" font-weight="700" fill="#343a40"` : `font-size="12" fill="#868e96"`);
  for (const { v: t, point } of xt) {
    if (!point) parts.push(`<line x1="${r(sx(t))}" y1="${m.t}" x2="${r(sx(t))}" y2="${m.t + ph}" stroke="#f1f3f5"/>`);
    parts.push(`<text x="${r(sx(t))}" y="${m.t + ph + 18}" text-anchor="middle" ${tickStyle(point)}>${fmt(t)}</text>`);
  }
  for (const { v: t, point } of yt) {
    if (!point) parts.push(`<line x1="${m.l}" y1="${r(sy(t))}" x2="${m.l + pw}" y2="${r(sy(t))}" stroke="#f1f3f5"/>`);
    parts.push(`<text x="${m.l - 8}" y="${r(sy(t) + 4)}" text-anchor="end" ${tickStyle(point)}>${fmt(t)}</text>`);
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
    let prev: [number, number] | null = null;
    for (let i = 0; i <= SAMPLES; i++) {
      const x = d0 + ((d1 - d0) * i) / SAMPLES;
      const y = evalAt(c.f, x);
      if (!Number.isFinite(y) || y > y1 + ySpan || y < y0 - ySpan) {
        pen = false;
        prev = null;
        continue;
      }
      d += `${pen ? "L" : "M"}${r(sx(x))},${r(sy(y))}`;
      const here: [number, number] = [sx(x), sy(y)];
      if (prev && y >= y0 && y <= y1) taken.push(...lineBoxes(prev[0], prev[1], here[0], here[1]));
      prev = here;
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
    taken.push(...lineBoxes(sx(s.from[0]), sy(s.from[1]), sx(s.to[0]), sy(s.to[1])));
    if (s.label) labels.push({ text: s.label, size: 14, color: "#495057", tries: beside(sx(s.to[0]), sy(s.to[1]) + 4, 14) });
  }

  for (const p of spec.points ?? []) {
    const px = sx(p.x);
    const py = sy(p.y);
    if (p.guides) {
      parts.push(`<line x1="${r(px)}" y1="${r(py)}" x2="${r(px)}" y2="${r(ay)}" stroke="#868e96" stroke-dasharray="5 4"/>`);
      parts.push(`<line x1="${r(px)}" y1="${r(py)}" x2="${r(ax)}" y2="${r(py)}" stroke="#868e96" stroke-dasharray="5 4"/>`);
      taken.push(...lineBoxes(px, py, px, ay, 1), ...lineBoxes(px, py, ax, py, 1));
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

const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/**
 * What a graph really shows, computed from its spec, so what the tutor says and tabulates matches the picture: where
 * the curves cross, which curves each labelled point is on, which curves are parallel shifts of others. `problems`:
 * what would make the graph wrong (a point on no curve, a label whose number disagrees with its point, a curve labelled
 * "shifted up by 5" that is not another curve moved by 5).
 */
export function plotFacts(spec: PlotSpec): { facts: string[]; problems: string[] } {
  const facts: string[] = [];
  const problems: string[] = [];
  const [x0, x1] = spec.xRange;
  const [y0, y1] = spec.yRange;
  const tolY = Math.abs(y1 - y0) * 0.015;
  const tolX = Math.abs(x1 - x0) * 0.015;
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  const cs = (spec.curves ?? []).map((c, i) => ({ name: c.label ?? `curve ${i + 1} (y = ${c.expr})`, f: compileExpr(c.expr), lo: c.domain?.[0] ?? x0, hi: c.domain?.[1] ?? x1 }));
  const at = (c: (typeof cs)[number], x: number) => (x < c.lo - 1e-9 || x > c.hi + 1e-9 ? NaN : evalAt(c.f, x));
  const P = (x: number, y: number) => `(${fmt(x)}, ${fmt(y)})`;

  // a curve given its own domain is meant to be seen there whole: say when part of it falls outside the y range
  // (the lower half of a kinked MR once dropped below the axis, so its jump wasn't visible)
  (spec.curves ?? []).forEach((c, i) => {
    if (!c.domain) return;
    const cur = cs[i];
    const lo = Math.max(cur.lo, x0);
    const hi = Math.min(cur.hi, x1);
    if (!(hi > lo)) return;
    let min = Infinity;
    let max = -Infinity;
    for (let k = 0; k <= 200; k++) {
      const y = at(cur, lo + ((hi - lo) * k) / 200);
      if (!Number.isFinite(y)) continue;
      min = Math.min(min, y);
      max = Math.max(max, y);
    }
    const out = [min < y0 - tolY ? `down to y = ${fmt(min)}, below the y range` : "", max > y1 + tolY ? `up to y = ${fmt(max)}, above the y range` : ""].filter(Boolean);
    if (out.length) facts.push(`${cur.name} goes ${out.join(" and ")}, so that part is not drawn: if it matters, widen yRange`);
  });

  // where curves cross
  for (let i = 0; i < cs.length; i++) {
    for (let j = i + 1; j < cs.length; j++) {
      const [a, b] = [cs[i], cs[j]];
      const lo = Math.max(a.lo, b.lo);
      const hi = Math.min(a.hi, b.hi);
      if (!(hi > lo)) continue;
      const d = (x: number) => at(a, x) - at(b, x);
      const roots: number[] = [];
      const N = 400;
      let px = lo;
      let pd = d(lo);
      for (let k = 1; k <= N && roots.length < 3; k++) {
        const x = lo + ((hi - lo) * k) / N;
        const dx = d(x);
        if (Number.isFinite(pd) && Number.isFinite(dx) && (pd === 0 || pd * dx < 0)) {
          let [l, r] = [px, x];
          for (let it = 0; it < 60 && pd !== 0; it++) {
            const m = (l + r) / 2;
            if (d(l) * d(m) <= 0) r = m;
            else l = m;
          }
          const root = pd === 0 ? px : (l + r) / 2;
          if (!roots.some((q) => near(q, root, tolX))) roots.push(root);
        }
        px = x;
        pd = dx;
      }
      for (const x of roots) {
        const y = at(a, x);
        if (y >= Math.min(y0, y1) - tolY && y <= Math.max(y0, y1) + tolY) facts.push(`${a.name} and ${b.name} cross at ${P(x, y)}`);
      }
    }
  }

  // parallel shifts: f − g the same everywhere
  const shiftOf = (a: (typeof cs)[number], b: (typeof cs)[number]): number | null => {
    const lo = Math.max(a.lo, b.lo);
    const hi = Math.min(a.hi, b.hi);
    if (!(hi > lo)) return null;
    const ds = Array.from({ length: 9 }, (_, k) => at(a, lo + ((hi - lo) * k) / 8) - at(b, lo + ((hi - lo) * k) / 8)).filter(Number.isFinite);
    if (ds.length < 5 || Math.max(...ds) - Math.min(...ds) > tolY * 0.2) return null;
    const s = ds.reduce((p, q) => p + q, 0) / ds.length;
    return Math.abs(s) > tolY * 0.2 ? s : null;
  };
  for (let i = 0; i < cs.length; i++) {
    for (let j = 0; j < cs.length; j++) {
      const s = i === j ? null : shiftOf(cs[i], cs[j]);
      if (s !== null && s > 0) facts.push(`${cs[i].name} is ${cs[j].name} shifted up by ${fmt(s)}`);
    }
  }
  for (const c of cs) {
    const m = /shift(?:ed)?\s+(up|down)\s+by\s+(?:[a-z]\w*\s*=\s*)?(-?\d+(?:\.\d+)?)/i.exec(c.name);
    if (!m) continue;
    const want = (m[1].toLowerCase() === "up" ? 1 : -1) * Number(m[2]);
    const base = cs.find((o) => o !== c && (() => {
      const s = shiftOf(c, o);
      return s !== null && near(s, want, tolY);
    })());
    if (!base) {
      problems.push(
        `"${c.name}" is labelled as shifted ${m[1]} by ${m[2]}, but it is not any other curve moved ${m[1]} by ${m[2]} everywhere. Write it as that curve's expression ${want >= 0 ? "+" : "−"} ${Math.abs(want)}.`,
      );
    }
  }

  // labelled points
  const ends = (spec.segments ?? []).flatMap((s) => [s.from, s.to]);
  for (const p of spec.points ?? []) {
    const name = p.label ?? P(p.x, p.y);
    const on = cs.filter((c) => near(at(c, p.x), p.y, tolY)).map((c) => c.name);
    const onAxis = near(p.x, x0, tolX) || near(p.y, y0, tolY);
    const onSeg = ends.some(([x, y]) => near(x, p.x, tolX) && near(y, p.y, tolY));
    if (on.length) facts.push(`"${name}" ${P(p.x, p.y)} is on ${listed(on)}`);
    else if (!onAxis && !onSeg && cs.length) {
      const there = cs.map((c) => `${c.name} has y = ${fmt(at(c, p.x))} at x = ${fmt(p.x)}`).join("; ");
      problems.push(`"${name}" ${P(p.x, p.y)} is on no curve (${there}).`);
    }
    const said = /=\s*(-?\d+(?:\.\d+)?)/.exec(p.label ?? "");
    if (said) {
      const n = Number(said[1]);
      if (!near(n, p.y, tolY) && !near(n, p.x, tolX)) problems.push(`"${name}" says ${said[1]}, but the point is at ${P(p.x, p.y)}.`);
    }
  }
  return { facts, problems };
}
