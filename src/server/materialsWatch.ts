// What changed in a course's materials since the last "Check for new materials", and merging the
// topic list the course agent proposes into the course.
//   <library>/courses/<slug>/materials-seen.json   { checked, files: { <path>: { size, mtime } } }
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { coursesDir, isCourseSlug, readCourse, writeCourse, type Topic } from "./courses";
import { listMaterials, type Material } from "./materials";

export type FileStamp = { size: number; mtime: number; kind: Material["kind"] };
export type Snapshot = Record<string, FileStamp>;
export type Seen = { checked: string; files: Snapshot };
export type MaterialsDiff = { added: { path: string; kind: string }[]; changed: { path: string; kind: string }[]; removed: string[] };

export function snapshotMaterials(dir: string): Snapshot {
  const out: Snapshot = {};
  for (const m of listMaterials(dir)) {
    try {
      const st = statSync(path.join(dir, m.path));
      out[m.path] = { size: st.size, mtime: Math.floor(st.mtimeMs / 1000), kind: m.kind };
    } catch {
      // vanished while listing
    }
  }
  return out;
}

export function diffMaterials(prev: Snapshot | null, cur: Snapshot): MaterialsDiff {
  const before = prev ?? {};
  const keys = Object.keys(cur).sort();
  return {
    added: keys.filter((k) => !before[k]).map((k) => ({ path: k, kind: cur[k].kind })),
    changed: keys.filter((k) => before[k] && (before[k].size !== cur[k].size || before[k].mtime !== cur[k].mtime)).map((k) => ({ path: k, kind: cur[k].kind })),
    removed: Object.keys(before)
      .filter((k) => !cur[k])
      .sort(),
  };
}

const seenFile = (slug: string) => path.join(coursesDir(), slug, "materials-seen.json");

export function readSeen(slug: string): Seen | null {
  if (!isCourseSlug(slug)) return null;
  try {
    const raw = JSON.parse(readFileSync(seenFile(slug), "utf8")) as Seen;
    return typeof raw.checked === "string" && raw.files && typeof raw.files === "object" ? raw : null;
  } catch {
    return null;
  }
}

export function writeSeen(slug: string, files: Snapshot, now = new Date()): void {
  const file = seenFile(slug);
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ checked: now.toISOString(), files } satisfies Seen));
  renameSync(tmp, file);
}

export type ProposedTopic = { title: string; note?: string; sources?: string[] };

/**
 * Sets the course's topics to the agent's ordered list. Topics are matched by title (case-insensitive)
 * and keep their id; topics the list leaves out are kept at the end, so the agent never deletes the student's topics.
 */
export function mergeTopics(slug: string, proposed: ProposedTopic[], now = new Date()): { added: string[]; kept: string[] } {
  const c = readCourse(slug);
  if (!c) throw new Error("no such course");
  const byTitle = new Map(c.topics.map((t) => [t.title.toLowerCase(), t]));
  const used = new Set<string>();
  const added: string[] = [];
  const next: Topic[] = [];
  for (const p of proposed) {
    const title = p.title.trim().slice(0, 200);
    if (!title || used.has(title.toLowerCase())) continue;
    used.add(title.toLowerCase());
    const old = byTitle.get(title.toLowerCase());
    const note = p.note?.trim().slice(0, 300) || old?.note;
    const sources = p.sources?.filter((s) => typeof s === "string" && s.length < 400).slice(0, 12) ?? old?.sources;
    if (!old) added.push(title);
    next.push({
      id: old?.id ?? randomBytes(4).toString("hex"),
      title: old?.title ?? title,
      created: old?.created ?? now.toISOString(),
      ...(note ? { note } : {}),
      ...(sources?.length ? { sources } : {}),
    });
  }
  const kept = c.topics.filter((t) => !used.has(t.title.toLowerCase()));
  writeCourse(slug, { ...c, topics: [...next, ...kept] });
  return { added, kept: kept.map((t) => t.title) };
}
