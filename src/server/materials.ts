// Course materials (slides, seminars, answer keys) from a folder such as the KSE Moodle sync root.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { readPlace } from "./place";

export type MaterialKind = "lecture" | "seminar" | "answers" | "syllabus" | "homework" | "test" | "practice" | "notes" | "other";
export type Material = { path: string; name: string; section: string; kind: MaterialKind };

const EXTENSIONS = new Set([".pdf", ".md"]);
const SKIP_DIRS = new Set(["Мої файли", "Claude outputs", "node_modules", ".git"]);
const SKIP_FILES = new Set(["course_page.md", "CHANGES.md"]);

export function classify(name: string): MaterialKind {
  const n = name.toLowerCase();
  if (/answer|solution|відповід|розв/.test(n)) return "answers";
  if (/syllab/.test(n)) return "syllabus";
  if (/lecture|лекц|slides/.test(n)) return "lecture";
  if (/seminar|семінар|practice session|tutorial/.test(n)) return "seminar";
  if (/^hw|homework|assignment|дз/.test(n)) return "homework";
  // sample tests and past exams ("testing" in a lecture title is not one)
  if (/exam|midterm|mid-term|(^|[^a-z])tests?([^a-z]|$)|mock|тест|контрольн|іспит|екзамен/.test(n)) return "test";
  if (/practice|quiz|^sq\d/.test(n)) return "practice";
  if (n.endsWith(".md")) return "notes";
  return "other";
}

/** Where course folders live: RIVENDELL_MATERIALS, else the folder chosen on this computer, else the kse-moodle-sync root. */
export function materialsRoot(): string | null {
  if (process.env.RIVENDELL_MATERIALS) return process.env.RIVENDELL_MATERIALS;
  const chosen = readPlace().materials;
  if (chosen && existsSync(chosen)) return chosen;
  try {
    const cfg = JSON.parse(readFileSync(path.join(homedir(), ".kse-moodle-sync.json"), "utf8")) as { root?: string };
    if (cfg.root && existsSync(cfg.root)) return cfg.root;
  } catch {
    /* no config */
  }
  return null;
}

export function listCourses(root: string): { name: string; dir: string }[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => ({ name: d.name, dir: path.join(root, d.name) }));
}

export function listMaterials(courseDir: string): Material[] {
  const out: Material[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 3) return;
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, d.name);
      if (d.isDirectory()) {
        if (!SKIP_DIRS.has(d.name) && !d.name.startsWith(".")) walk(full, depth + 1);
      } else if (EXTENSIONS.has(path.extname(d.name).toLowerCase()) && !SKIP_FILES.has(d.name)) {
        const rel = path.relative(courseDir, full).split(path.sep).join("/");
        out.push({ path: rel, name: d.name, section: path.dirname(rel) === "." ? "" : path.dirname(rel), kind: classify(d.name) });
      }
    }
  };
  walk(courseDir, 0);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** Resolve a material path relative to the course folder; refuses anything outside it. */
export function resolveMaterial(courseDir: string, rel: string): string {
  const base = path.resolve(courseDir);
  const full = path.resolve(base, rel.replace(/\\/g, "/"));
  if (path.isAbsolute(rel) || (full !== base && !full.startsWith(base + path.sep))) {
    throw new Error(`"${rel}" is outside the course folder`);
  }
  if (!existsSync(full) || !statSync(full).isFile()) throw new Error(`No such material: "${rel}"`);
  return full;
}
