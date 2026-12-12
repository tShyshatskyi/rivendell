// The student's library on disk: courses (subject folders) with topics, and every lesson saved as a session.
//   <library>/courses/<slug>/course.json                 { title, kseCourse?, topics: [{ id, title, created }] }
//   <library>/courses/<slug>/sessions/<id>/meta.json     SessionMeta
//   <library>/courses/<slug>/sessions/<id>/chat.json     ChatEvent[]
//   <library>/courses/<slug>/sessions/<id>/board.json    the Excalidraw scene, saved by the browser
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ChatEvent, LessonPlan } from "../shared/protocol";
import { readEnt } from "./ent";
import { libraryRoot } from "./library";
import { writeJsonAtomic } from "./fsjson";

/** A topic; `sources` are material paths (as materials_list gives them) and `note` a line about it, both from the course agent. */
export type Topic = {
  id: string;
  title: string;
  created: string;
  note?: string;
  sources?: string[];
  /** How far the student got with it (from the tutor's lesson summaries); none = not started. */
  level?: TopicLevel;
  /** What still goes wrong, from the last lesson on it. */
  weak?: string[];
  /** When it was last studied. */
  studied?: string;
};
/**
 * One class of the syllabus (usually a week: its lecture and its seminar), from the course agent. A lesson on a class
 * is built on exactly what was taught there: `brief` says what the lecture and the seminar covered, in the lecturer's
 * symbols, with their assumptions, examples and problem types. The tutor writes it in the first lesson on the class
 * (it reads the slides then anyway), so no extra reading is paid for; `briefStale` lists the class's files that are
 * new or changed since, which the next lesson reads to bring the brief up to date.
 */
export type CourseClass = {
  id: string;
  title: string;
  /** When it was, as the syllabus or the folder says ("Week 5, 28.09–04.10"). */
  when?: string;
  /** One line: what it is about (the course outline the tutor sees is these lines). */
  summary: string;
  /** Titles of the course's topics that this class teaches. */
  topics: string[];
  /** Lecture slides, seminar sheets, answer keys, transcripts: what the class itself used (lecture first). */
  sources: string[];
  /** Textbook chapters set as reading: background, not the content of the class. */
  readings?: string[];
  brief?: string;
  briefStale?: string[];
};

export type TopicLevel = "introduced" | "practised" | "mastered";
export const TOPIC_LEVELS: TopicLevel[] = ["introduced", "practised", "mastered"];
const LEVEL_WEIGHT: Record<TopicLevel, number> = { introduced: 1 / 3, practised: 2 / 3, mastered: 1 };

/** How much of the course is done, 0–1: the topics' levels averaged (a topic not started counts 0). */
export function courseProgress(c: Pick<CourseFile, "topics">): number {
  if (!c.topics.length) return 0;
  return c.topics.reduce((sum, t) => sum + (t.level ? LEVEL_WEIGHT[t.level] : 0), 0) / c.topics.length;
}

/**
 * The course as the student has got with it: a topic with no level yet that already had a lesson (from before the
 * tutor wrote summaries, or a lesson left before its wrap-up) counts as introduced, not as not started.
 */
export function withPractised(c: CourseFile, sessions: readonly Pick<SessionMeta, "topic" | "messages">[]): CourseFile {
  // a lesson where something was said, not one just opened
  const studied = new Set(sessions.filter((s) => s.messages >= 3).flatMap((s) => [s.topic, ...s.topic.split(/,\s*/)]).map((t) => t.trim().toLowerCase()));
  return { ...c, topics: c.topics.map((t) => (t.level || !studied.has(t.title.toLowerCase()) ? t : { ...t, level: "introduced" as const })) };
}

/** Read a course with its practised topics counted (see withPractised). */
export function readCourseProgress(slug: string): CourseFile | null {
  const c = readCourse(slug);
  return c ? withPractised(c, listSessions(slug)) : null;
}

/** The Ent's stage (1 acorn … 7 ancient) for the course's progress: it grows as the course is learned. */
export function stageFor(progress: number): number {
  return 1 + Math.round(Math.max(0, Math.min(1, progress)) * 6);
}

/** What the tutor wrote at the end of a lesson: notes, and how far each topic got. */
export type LessonSummary = {
  notes: string;
  topics: { title: string; level: TopicLevel; weak?: string[] }[];
  notCovered?: string[];
  at: string;
};

/** The course topic a title names: the same title, or one that contains the other. -1 when none. */
export function findTopic(topics: { title: string }[], title: string): number {
  const key = title.trim().toLowerCase();
  const i = topics.findIndex((t) => t.title.toLowerCase() === key);
  return i >= 0 ? i : topics.findIndex((t) => t.title.toLowerCase().includes(key) || key.includes(t.title.toLowerCase()));
}

/**
 * The titles that name no topic of a course that has topics. The tutor once reported a lesson by its own sub-parts
 * ("GDP deflator vs CPI", "Stocks, flows…"), and each became a new topic of the course.
 */
export function unknownTopics(slug: string, titles: string[]): string[] {
  const c = readCourse(slug);
  if (!c || c.topics.length === 0) return [];
  return titles.filter((t) => findTopic(c.topics, t) < 0);
}

/**
 * Save a lesson's summary with its session, and move its topics on: a topic's level only goes up (a weaker lesson
 * doesn't undo what was learned), its weak spots are the latest. A course with no topics yet gets the lesson's; a
 * course that has topics gets none from a summary (a title it doesn't have is left out).
 */
export function saveSummary(slug: string, id: string, summary: LessonSummary): CourseFile | null {
  const dir = sessionDir(slug, id);
  const c = readCourse(slug);
  if (!dir || !c) return null;
  mkdirSync(dir, { recursive: true });
  writeJson(path.join(dir, "summary.json"), summary);
  const topics = [...c.topics];
  const open = topics.length === 0;
  for (const s of summary.topics) {
    let i = findTopic(topics, s.title);
    if (i < 0 && !open) continue;
    if (i < 0) {
      topics.push({ id: randomBytes(4).toString("hex"), title: s.title.trim().slice(0, 200), created: summary.at });
      i = topics.length - 1;
    }
    const t = topics[i];
    const level = !t.level || TOPIC_LEVELS.indexOf(s.level) > TOPIC_LEVELS.indexOf(t.level) ? s.level : t.level;
    topics[i] = { ...t, level, weak: (s.weak ?? []).map((w) => w.trim()).filter(Boolean).slice(0, 8), studied: summary.at };
  }
  const next = { ...c, topics };
  writeCourse(slug, next);
  return next;
}
export type CourseFile = { title: string; kseCourse?: string; topics: Topic[]; classes?: CourseClass[] };
export type SessionMeta = {
  id: string;
  course: string;
  topic: string;
  started: string;
  updated: string;
  messages: number;
  checks: number;
  correct: number;
  hasBoard: boolean;
  /** Breaks between sittings of a continued practice (ms), left out of its length. */
  pausedMs?: number;
};

/** How long a practice really took: its span minus the breaks. */
export const activeMs = (m: Pick<SessionMeta, "started" | "updated" | "pausedMs">) =>
  Math.max(0, Date.parse(m.updated) - Date.parse(m.started) - (m.pausedMs ?? 0));

export type CourseSummary = {
  slug: string;
  title: string;
  kseCourse?: string;
  topics: number;
  sessions: number;
  lastStudied: string | null;
  stage: number;
  /** How much of the course is done, 0–1. */
  progress: number;
};

export const BOARD_LIMIT = 25 * 1024 * 1024;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const SESSION_RE = /^\d{4}-\d{2}-\d{2}-\d{4}-[0-9a-f]{4}$/;

export const coursesDir = () => path.join(libraryRoot(), "courses");
export const isCourseSlug = (s: string) => SLUG_RE.test(s);
export const isSessionId = (s: string) => SESSION_RE.test(s);

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** Write through a temp file, so a crash mid-write (or Drive syncing it) never sees half a JSON. */
const writeJson = writeJsonAtomic;

/** Folders made before course.json existed: the title is in the AGENTS.md header. */
function legacyTitle(dir: string, slug: string): string {
  try {
    const head = readFileSync(path.join(dir, "AGENTS.md"), "utf8").slice(0, 300);
    const m = /<!-- Rivendell course: (.*?)\. Generated/.exec(head);
    if (m) return m[1];
  } catch {
    // no header
  }
  return slug.replace(/-/g, " ");
}

export function readCourse(slug: string): CourseFile | null {
  if (!isCourseSlug(slug)) return null;
  const dir = path.join(coursesDir(), slug);
  if (!existsSync(dir)) return null;
  const raw = readJson<Partial<CourseFile>>(path.join(dir, "course.json"));
  const topics = Array.isArray(raw?.topics) ? raw!.topics.filter((t) => t && typeof t.id === "string" && typeof t.title === "string") : [];
  return {
    title: typeof raw?.title === "string" && raw.title.trim() ? raw.title : legacyTitle(dir, slug),
    ...(typeof raw?.kseCourse === "string" ? { kseCourse: raw.kseCourse } : {}),
    topics,
    ...(Array.isArray(raw?.classes)
      ? { classes: raw!.classes.filter((k) => k && typeof k.id === "string" && typeof k.title === "string" && Array.isArray(k.topics) && Array.isArray(k.sources)) }
      : {}),
  };
}

export function writeCourse(slug: string, c: CourseFile): void {
  const file = path.join(coursesDir(), slug, "course.json");
  // a course file that is there but unreadable is mid-sync (another computer changed it): what was read from it is
  // incomplete, so writing would wipe its topics; the change is dropped instead
  if (existsSync(file) && readJson(file) === null) {
    console.warn(`[rivendell] ${slug}/course.json is being synced; change not saved`);
    return;
  }
  writeJson(file, c);
}

/** Makes sure course.json exists with this title (and KSE link); keeps the topics already there. */
export function upsertCourse(slug: string, title: string, kseCourse?: string): CourseFile {
  const c = readCourse(slug) ?? { title, topics: [] };
  const next: CourseFile = { ...c, title: c.title || title, ...(kseCourse ? { kseCourse } : {}) };
  if (!existsSync(path.join(coursesDir(), slug, "course.json")) || kseCourse) writeCourse(slug, next);
  return next;
}

/** Adds a topic unless one with the same title (case-insensitive) is there; returns the topic. */
export function addTopic(slug: string, title: string, now = new Date()): Topic {
  const c = readCourse(slug) ?? { title: slug, topics: [] };
  const clean = title.trim().slice(0, 200);
  const found = c.topics.find((t) => t.title.toLowerCase() === clean.toLowerCase());
  if (found) return found;
  const topic: Topic = { id: randomBytes(4).toString("hex"), title: clean, created: now.toISOString() };
  writeCourse(slug, { ...c, topics: [...c.topics, topic] });
  return topic;
}

export function removeTopic(slug: string, id: string): boolean {
  const c = readCourse(slug);
  if (!c || !c.topics.some((t) => t.id === id)) return false;
  writeCourse(slug, { ...c, topics: c.topics.filter((t) => t.id !== id) });
  return true;
}

export function renameCourse(slug: string, title: string): boolean {
  const c = readCourse(slug);
  const clean = title.trim().slice(0, 120);
  if (!c || !clean) return false;
  writeCourse(slug, { ...c, title: clean });
  return true;
}

export function renameTopic(slug: string, id: string, title: string): "ok" | "missing" | "taken" {
  const c = readCourse(slug);
  const clean = title.trim().slice(0, 200);
  if (!c || !clean || !c.topics.some((t) => t.id === id)) return "missing";
  if (c.topics.some((t) => t.id !== id && t.title.toLowerCase() === clean.toLowerCase())) return "taken";
  const old = c.topics.find((t) => t.id === id)!.title.toLowerCase();
  writeCourse(slug, {
    ...c,
    topics: c.topics.map((t) => (t.id === id ? { ...t, title: clean } : t)),
    // the classes name their topics by title
    ...(c.classes ? { classes: c.classes.map((k) => ({ ...k, topics: k.topics.map((x) => (x.toLowerCase() === old ? clean : x)) })) } : {}),
  });
  return "ok";
}

export type ProposedClass = Omit<CourseClass, "id" | "brief" | "briefStale">;

/**
 * Replaces the course's classes with the agent's list. A class keeps its id and brief when its title stays (so a
 * lesson started on it still finds it); a file it gained since its brief was written is marked for the next lesson
 * to read. Topic titles that the course doesn't have are dropped.
 */
export function setClasses(slug: string, proposed: ProposedClass[]): CourseClass[] {
  const c = readCourse(slug);
  if (!c) throw new Error("no such course");
  const known = new Map(c.topics.map((t) => [t.title.toLowerCase(), t.title]));
  const old = new Map((c.classes ?? []).map((k) => [k.title.toLowerCase(), k]));
  const classes: CourseClass[] = proposed.map((p) => {
    const was = old.get(p.title.trim().toLowerCase());
    const gained = was?.brief ? p.sources.filter((s) => !was.sources.includes(s)) : [];
    const stale = [...new Set([...(was?.briefStale ?? []), ...gained])];
    return {
      title: p.title.trim().slice(0, 200),
      ...(p.when ? { when: p.when } : {}),
      summary: p.summary.trim().slice(0, 300),
      topics: p.topics.map((t) => known.get(t.trim().toLowerCase())).filter((t): t is string => !!t),
      sources: p.sources,
      ...(p.readings?.length ? { readings: p.readings } : {}),
      id: was?.id ?? randomBytes(4).toString("hex"),
      ...(was?.brief ? { brief: was.brief } : {}),
      ...(stale.length ? { briefStale: stale } : {}),
    };
  });
  writeCourse(slug, { ...c, classes });
  return classes;
}

/** Files changed on disk: a class whose brief was written from one of them gets it marked for the next lesson. */
export function markClassFilesChanged(slug: string, paths: readonly string[]): void {
  const c = readCourse(slug);
  if (!c?.classes?.length || !paths.length) return;
  let touched = false;
  const classes = c.classes.map((k) => {
    const hit = k.brief ? paths.filter((p) => k.sources.includes(p)) : [];
    if (!hit.length) return k;
    touched = true;
    return { ...k, briefStale: [...new Set([...(k.briefStale ?? []), ...hit])] };
  });
  if (touched) writeCourse(slug, { ...c, classes });
}

/** The tutor's brief of a class, written in a lesson on it; it covers every file the class has now. */
export function saveClassBrief(slug: string, id: string, brief: string): boolean {
  const c = readCourse(slug);
  const k = c?.classes?.find((x) => x.id === id);
  if (!c || !k) return false;
  writeCourse(slug, { ...c, classes: c.classes!.map((x) => (x.id === id ? { ...x, brief: brief.trim().slice(0, 8000), briefStale: undefined } : x)) });
  return true;
}

/** The course in one line per class: what the tutor knows of the rest of the course in a lesson on one class. */
export function classOutline(classes: readonly CourseClass[], current?: string): string {
  return classes.map((k, i) => `${i + 1}. ${k.id === current ? "▶ " : ""}${k.title}${k.when ? ` (${k.when})` : ""}: ${k.summary}`).join("\n");
}

/** Deleting a course moves its folder to <library>/trash, so it can still be brought back by hand. */
export function trashCourse(slug: string, now = new Date()): boolean {
  if (!readCourse(slug)) return false;
  const stamp = now.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
  const trash = trashDir();
  mkdirSync(trash, { recursive: true });
  let dest = path.join(trash, `${slug}-${stamp}`);
  for (let i = 2; existsSync(dest); i++) dest = path.join(trash, `${slug}-${stamp}-${i}`);
  renameSync(path.join(coursesDir(), slug), dest);
  setCourseOrder(readCourseOrder().filter((s) => s !== slug));
  return true;
}

const trashDir = () => path.join(libraryRoot(), "trash");
const TRASH_RE = /^([a-z0-9][a-z0-9-]{0,79})-(\d{8})-(\d{6})(?:-\d+)?$/;

/** Deleted courses, newest first. */
export function listTrash(): { id: string; slug: string; title: string; deleted: string }[] {
  let names: string[] = [];
  try {
    names = readdirSync(trashDir());
  } catch {
    return [];
  }
  return names
    .map((id) => {
      const m = TRASH_RE.exec(id);
      if (!m) return null;
      const [, slug, d, t] = m;
      const deleted = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4)}.000Z`;
      const raw = readJson<{ title?: string }>(path.join(trashDir(), id, "course.json"));
      return { id, slug, title: typeof raw?.title === "string" ? raw.title : slug.replace(/-/g, " "), deleted };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.deleted.localeCompare(a.deleted));
}

/** Moves a deleted course back; returns its slug (a new one if the old slug is taken), or null. */
export function restoreCourse(id: string): string | null {
  const m = TRASH_RE.exec(id);
  if (!m || !existsSync(path.join(trashDir(), id))) return null;
  let slug = m[1];
  for (let i = 2; existsSync(path.join(coursesDir(), slug)); i++) slug = `${m[1].slice(0, 70)}-${i}`;
  mkdirSync(coursesDir(), { recursive: true });
  renameSync(path.join(trashDir(), id), path.join(coursesDir(), slug));
  return slug;
}

const orderFile = () => path.join(libraryRoot(), "course-order.json");
export function readCourseOrder(): string[] {
  const raw = readJson<unknown>(orderFile());
  return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === "string" && isCourseSlug(s)) : [];
}
export function setCourseOrder(slugs: string[]): void {
  writeJson(orderFile(), [...new Set(slugs.filter(isCourseSlug))]);
}

export function listSessions(slug: string): SessionMeta[] {
  if (!isCourseSlug(slug)) return [];
  const dir = path.join(coursesDir(), slug, "sessions");
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter(isSessionId);
  } catch {
    return [];
  }
  return names
    .map((n) => readJson<SessionMeta>(path.join(dir, n, "meta.json")))
    .filter((m): m is SessionMeta => !!m && typeof m.started === "string")
    .sort((a, b) => b.started.localeCompare(a.started));
}

/** What a new lesson must not teach again: what earlier lessons covered, and the topics beside it in its class. */
export type CourseGround = {
  /** Earlier lessons of the course, newest first: their topic and the plan items they finished. */
  taught: { topic: string; when: string; items: string[] }[];
  /** The other topics of the classes this lesson's topics belong to, with how far the student got. */
  siblings: { title: string; level?: TopicLevel }[];
};

/**
 * The ground around a new lesson. A lesson on "Goods market" once taught the whole lecture, the multiplier and the
 * paradox of thrift included, and the next lesson, on "Multiplier… paradox of thrift", planned all of it again.
 */
export function courseGround(slug: string, topics: string[], exceptSession?: string): CourseGround {
  const c = readCourse(slug);
  const want = topics.map((t) => t.toLowerCase());
  const siblings: CourseGround["siblings"] = [];
  for (const k of c?.classes ?? []) {
    if (!k.topics.some((t) => want.includes(t.toLowerCase()))) continue;
    for (const t of k.topics) {
      if (want.includes(t.toLowerCase()) || siblings.some((s) => s.title === t)) continue;
      const i = findTopic(c!.topics, t);
      siblings.push({ title: t, level: i >= 0 ? c!.topics[i].level : undefined });
    }
  }
  const taught: CourseGround["taught"] = [];
  for (const m of listSessions(slug)) {
    if (m.id === exceptSession || taught.length >= 8) continue;
    const plan = readJson<LessonPlan>(path.join(coursesDir(), slug, "sessions", m.id, "plan.json"));
    const items = (plan?.items ?? [])
      .filter((it) => it.done && !it.skip && it.kind !== "warmup" && it.kind !== "wrapup")
      .map((it) => it.title.slice(0, 140));
    if (items.length) taught.push({ topic: m.topic, when: m.started.slice(0, 10), items });
  }
  return { taught, siblings };
}

export function listLibrary(): CourseSummary[] {
  let slugs: string[] = [];
  try {
    slugs = readdirSync(coursesDir()).filter((s) => isCourseSlug(s) && statSync(path.join(coursesDir(), s)).isDirectory());
  } catch {
    return [];
  }
  const out: CourseSummary[] = [];
  for (const slug of slugs) {
    const raw = readCourse(slug);
    if (!raw) continue;
    const sessions = listSessions(slug);
    const c = withPractised(raw, sessions);
    const ent = readEnt(path.join(coursesDir(), slug));
    const last = [sessions[0]?.updated, ent.lastSeen].filter((x): x is string => !!x).sort().pop() ?? null;
    out.push({
      slug,
      title: c.title,
      ...(c.kseCourse ? { kseCourse: c.kseCourse } : {}),
      topics: c.topics.length,
      sessions: sessions.length,
      lastStudied: last,
      stage: stageFor(courseProgress(c)),
      progress: courseProgress(c),
    });
  }
  // courses the student placed keep their place; the others (new ones) come first, most recent on top
  const order = readCourseOrder();
  const rank = (slug: string) => order.indexOf(slug);
  return out.sort((a, b) => {
    const ra = rank(a.slug);
    const rb = rank(b.slug);
    if (ra >= 0 && rb >= 0) return ra - rb;
    if (ra >= 0 || rb >= 0) return ra >= 0 ? 1 : -1;
    return (b.lastStudied ?? "").localeCompare(a.lastStudied ?? "") || a.title.localeCompare(b.title);
  });
}

export function sessionDir(slug: string, id: string): string | null {
  if (!isCourseSlug(slug) || !isSessionId(id)) return null;
  return path.join(coursesDir(), slug, "sessions", id);
}

export function readSession(slug: string, id: string): { meta: SessionMeta; chat: ChatEvent[]; board: unknown; plan: LessonPlan | null; summary: LessonSummary | null } | null {
  const dir = sessionDir(slug, id);
  if (!dir) return null;
  const meta = readJson<SessionMeta>(path.join(dir, "meta.json"));
  if (!meta) return null;
  return {
    meta,
    chat: readJson<ChatEvent[]>(path.join(dir, "chat.json")) ?? [],
    board: readJson<unknown>(path.join(dir, "board.json")),
    plan: readJson<LessonPlan>(path.join(dir, "plan.json")),
    summary: readJson<LessonSummary>(path.join(dir, "summary.json")),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
export function newSessionId(now: Date): string {
  const d = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `${d}-${randomBytes(2).toString("hex")}`;
}

/** Records one lesson as it runs. Writes are small and synchronous; a failing disk only loses the record. */
export class SessionRecorder {
  readonly meta: SessionMeta;
  private chat: ChatEvent[] = [];
  private checkReply: string | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    readonly slug: string,
    topic: string,
    private now: () => Date = () => new Date(),
    private onError: (e: unknown) => void = () => {},
    resumed?: { meta: SessionMeta; chat: ChatEvent[] },
  ) {
    const t = this.now();
    if (resumed) {
      // the time since the last sitting is a break, not practice
      const gap = Math.max(0, t.getTime() - Date.parse(resumed.meta.updated));
      this.meta = { ...resumed.meta, pausedMs: (resumed.meta.pausedMs ?? 0) + gap, updated: t.toISOString() };
      this.chat = [...resumed.chat];
    } else {
      this.meta = { id: newSessionId(t), course: slug, topic, started: t.toISOString(), updated: t.toISOString(), messages: 0, checks: 0, correct: 0, hasBoard: false };
    }
    this.flush();
  }

  /** Continue a saved practice: new chat and board go into the same record. */
  static resume(slug: string, id: string, now: () => Date = () => new Date(), onError?: (e: unknown) => void): SessionRecorder | null {
    const s = readSession(slug, id);
    if (!s) return null;
    return new SessionRecorder(slug, s.meta.topic, now, onError, { meta: s.meta, chat: s.chat });
  }

  get dir(): string {
    return path.join(coursesDir(), this.slug, "sessions", this.meta.id);
  }

  /** A "Check my work" was pressed: the tutor's next reply decides whether it was correct. */
  check(): void {
    this.meta.checks++;
    this.checkReply = "";
    this.soon();
  }

  add(e: ChatEvent): void {
    this.chat.push(e);
    if (e.kind === "user") this.meta.messages++;
    if (e.kind === "agent_text" && this.checkReply !== null) {
      this.checkReply += e.text;
      const head = this.checkReply.trimStart();
      if (head.length >= 9) {
        if (head.startsWith("✓ Correct")) this.meta.correct++;
        this.checkReply = null;
      }
    }
    this.soon();
  }

  savePlan(plan: LessonPlan): void {
    try {
      writeJson(path.join(this.dir, "plan.json"), plan);
    } catch (e) {
      this.onError(e);
    }
  }

  /** The browser's board scene (JSON text). */
  saveBoard(json: string): boolean {
    if (Buffer.byteLength(json) > BOARD_LIMIT) return false;
    try {
      writeJson(path.join(this.dir, "board.json"), json);
      this.meta.hasBoard = true;
      this.soon();
      return true;
    } catch (e) {
      this.onError(e);
      return false;
    }
  }

  private soon(): void {
    this.meta.updated = this.now().toISOString();
    if (this.timer) return;
    this.timer = setTimeout(() => this.flush(), 1000);
    this.timer.unref?.();
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    try {
      writeJson(path.join(this.dir, "meta.json"), this.meta);
      writeJson(path.join(this.dir, "chat.json"), this.chat);
    } catch (e) {
      this.onError(e);
    }
  }
}
