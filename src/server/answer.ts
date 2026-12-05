// Instant check of a typed final answer against the tutor's expected answer (numbers or expressions).
import { compile, parse, type MathNode } from "mathjs";

export type QuickVerdict = "correct" | "incorrect" | "unknown";

const REL_TOL = 0.005;
const ABS_TOL = 1e-9;

/** "Y* = 1,250%" → "1250": drop a leading "name =", thousands separators, %, spaces. */
function normalize(s: string): string {
  let t = s.trim();
  const eq = t.lastIndexOf("=");
  if (eq >= 0) t = t.slice(eq + 1);
  t = t.replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/%/g, "").replace(/\s+/g, "").replace(/×/g, "*").replace(/−/g, "-");
  // implicit multiplication like 2x or 2(x+1) is understood by mathjs
  return t;
}

function freeVars(node: MathNode): string[] {
  const vars = new Set<string>();
  node.traverse((n, _path, parent) => {
    if (n.type === "SymbolNode") {
      const name = (n as unknown as { name: string }).name;
      const isFn = parent?.type === "FunctionNode" && (parent as unknown as { fn: MathNode }).fn === n;
      if (!isFn && !["pi", "e", "E", "PI"].includes(name)) vars.add(name);
    }
  });
  return [...vars];
}

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(ABS_TOL, REL_TOL * Math.max(Math.abs(a), Math.abs(b)));
}

export function compareAnswers(student: string, expected: string): { verdict: QuickVerdict; detail?: string } {
  const s = normalize(student);
  const e = normalize(expected);
  if (!s || !e) return { verdict: "unknown" };
  let sn: MathNode, en: MathNode;
  try {
    sn = parse(s);
    en = parse(e);
  } catch {
    return { verdict: "unknown" };
  }
  const vars = [...new Set([...freeVars(sn), ...freeVars(en)])];
  // words like "shifts right" parse as symbols; more than 3 free variables means it is prose, not math
  if (vars.length > 3 || vars.some((v) => v.length > 3)) return { verdict: "unknown" };
  try {
    const fs = compile(s);
    const fe = compile(e);
    const trials = vars.length ? 5 : 1;
    for (let i = 0; i < trials; i++) {
      const scope: Record<string, number> = {};
      for (const v of vars) scope[v] = 0.37 + 1.73 * i + vars.indexOf(v) * 0.61;
      const a = fs.evaluate(scope);
      const b = fe.evaluate(scope);
      if (typeof a !== "number" || typeof b !== "number" || !Number.isFinite(a) || !Number.isFinite(b)) return { verdict: "unknown" };
      if (!close(a, b)) return { verdict: "incorrect", detail: vars.length ? undefined : `${a} vs expected ${b}` };
    }
    return { verdict: "correct" };
  } catch {
    return { verdict: "unknown" };
  }
}
