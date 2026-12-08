// The library API as the screens use it.
import type { ChatEvent, LessonPlan } from "../../shared/protocol";

export type CourseSummary = { slug: string; title: string; kseCourse?: string; topics: number; sessions: number; lastStudied: string | null; stage: number; progress: number };
export type HomeStats = { streak: number; lessonsThisWeek: number; minutesThisWeek: number; correctShare: number | null; cards: number; cardsToRepeat: number };
export type TrashItem = { id: string; slug: string; title: string; deleted: string };
export type Library = { courses: CourseSummary[]; stats: HomeStats; active: { course: string; topic: string } | null; trash: TrashItem[] };
export type Topic = { id: string; title: string; created: string; note?: string; sources?: string[]; level?: "introduced" | "practised" | "mastered"; weak?: string[]; studied?: string };
export type LessonSummary = { notes: string; topics: { title: string; level: "introduced" | "practised" | "mastered"; weak?: string[] }[]; notCovered?: string[]; at: string };
export type SessionMeta = { id: string; course: string; topic: string; started: string; updated: string; messages: number; checks: number; correct: number; hasBoard: boolean; pausedMs?: number };
export type CourseDetail = { slug: string; title: string; kseCourse?: string; topics: Topic[]; sessions: SessionMeta[] };
export type Practice = { meta: SessionMeta; chat: ChatEvent[]; board: { elements?: unknown[]; files?: Record<string, unknown> } | null; plan: LessonPlan | null; summary?: LessonSummary | null };

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status}`);
  return (await r.json()) as T;
}

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `${r.status}`);
  return r.status === 204 ? (undefined as T) : ((await r.json()) as T);
}

export type MaterialsCheck = { state: "running" | "done" | "error"; started: string; finished?: string; summary?: string; added?: string[]; error?: string };
export type MaterialsStatus = {
  linked: boolean;
  found: boolean;
  lastChecked: string | null;
  pending: { added: number; changed: number; removed: number; firstCheck: boolean } | null;
  check: MaterialsCheck | null;
};

/** A sample test or past exam in the course's materials. */
export type TestFile = { path: string; name: string; section: string; kind: "test" | "practice" };

export const api = {
  tests: (slug: string) => get<{ linked: boolean; items: TestFile[] }>(`/api/library/courses/${slug}/tests`),
  materials: (slug: string) => get<MaterialsStatus>(`/api/library/courses/${slug}/materials`),
  checkMaterials: (slug: string) => send<{ check: MaterialsCheck }>(`/api/library/courses/${slug}/materials`, "POST", {}),
  linkMaterials: (slug: string, kseCourse: string) => send<unknown>(`/api/library/courses/${slug}`, "PATCH", { kseCourse }),
  library: () => get<Library>("/api/library"),
  course: (slug: string) => get<CourseDetail>(`/api/library/courses/${slug}`),
  practice: (slug: string, id: string) => get<Practice>(`/api/library/courses/${slug}/sessions/${id}`),
  createCourse: (title: string, kseCourse?: string) => send<{ slug: string }>("/api/library/courses", "POST", { title, kseCourse }),
  addTopic: (slug: string, title: string) => send<Topic>(`/api/library/courses/${slug}/topics`, "POST", { title }),
  renameCourse: (slug: string, title: string) => send<{ title: string }>(`/api/library/courses/${slug}`, "PATCH", { title }),
  deleteCourse: (slug: string) => send<void>(`/api/library/courses/${slug}`, "DELETE"),
  restoreCourse: (id: string) => send<{ slug: string }>(`/api/library/trash/${encodeURIComponent(id)}/restore`, "POST", {}),
  setOrder: (slugs: string[]) => send<void>("/api/library/order", "PUT", { slugs }),
  renameTopic: (slug: string, id: string, title: string) => send<unknown>(`/api/library/courses/${slug}/topics/${encodeURIComponent(id)}`, "PATCH", { title }),
  removeTopic: (slug: string, id: string) => send<void>(`/api/library/courses/${slug}/topics/${encodeURIComponent(id)}`, "DELETE"),
};
