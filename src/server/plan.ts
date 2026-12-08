// The session plan: the tutor sets it at the start of a lesson (plan_set), ticks items off (plan_done)
// and rebuilds it when the lesson runs slower or faster. The browser shows it above the chat.
import type { Depth, LessonPlan, PlanKind, SessionRequest } from "../shared/protocol";

export const PLAN_KINDS: PlanKind[] = ["warmup", "explain", "practice", "review", "wrapup"];
type NewItem = { title: string; minutes: number; kind: PlanKind };

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));

export class PlanStore {
  plan: LessonPlan | null = null;

  constructor(
    private now: () => Date = () => new Date(),
    private onChange: (plan: LessonPlan | null) => void = () => {},
  ) {}

  /** Sets (or rebuilds) the plan. Items already done stay done when their title comes back. */
  set(items: NewItem[]): LessonPlan {
    const clean = items.map((i) => ({ title: i.title.trim().slice(0, 120), minutes: clamp(i.minutes, 1, 120), kind: i.kind })).filter((i) => i.title);
    if (!clean.length) throw new Error("A plan needs at least one item.");
    const before = this.plan?.items ?? [];
    const doneBefore = new Set(before.filter((i) => i.done).map((i) => i.title.toLowerCase()));
    const skippedBefore = new Set(before.filter((i) => i.skip).map((i) => i.title.toLowerCase()));
    this.plan = {
      minutes: clean.reduce((s, i) => s + i.minutes, 0),
      items: clean.map((i) => {
        const key = i.title.toLowerCase();
        return { ...i, done: doneBefore.has(key), ...(skippedBefore.has(key) && !doneBefore.has(key) ? { skip: true } : {}) };
      }),
      started: this.plan?.started ?? this.now().toISOString(),
      revised: this.plan ? this.plan.revised + 1 : 0,
    };
    this.onChange(this.plan);
    return this.plan;
  }

  /** Ticks off item n (1-based). */
  done(n: number): boolean {
    const item = this.plan?.items[n - 1];
    if (!item) return false;
    item.done = true;
    this.onChange(this.plan);
    return true;
  }

  /** The student unticks item n (1-based) so the tutor leaves it out, or ticks it again. A finished item stays. */
  skip(n: number, on: boolean): boolean {
    const item = this.plan?.items[n - 1];
    if (!item || item.done) return false;
    if (on) item.skip = true;
    else delete item.skip;
    this.onChange(this.plan);
    return true;
  }

  clear(): void {
    this.plan = null;
    this.onChange(null);
  }
}

/** The plan as the tutor reads it back. */
export function planText(plan: LessonPlan, now = new Date()): string {
  const inMin = Math.max(0, Math.round((now.getTime() - Date.parse(plan.started)) / 60_000));
  const current = plan.items.findIndex((i) => !i.done && !i.skip);
  const lines = plan.items.map((i, k) =>
    i.skip
      ? `${k + 1}. ✗ [${i.kind}] ${i.title} — the student unticked it: skip it`
      : `${k + 1}. ${i.done ? "✓" : k === current ? "▶" : "·"} [${i.kind}] ${i.title} — ${i.minutes} min`,
  );
  return [`Plan (${plan.minutes} min, ${inMin} min in):`, ...lines].join("\n");
}

export const isDepth = (d: unknown): d is Depth => d === "overview" || d === "standard" || d === "deep";

export function sessionRequestOk(r: unknown): r is SessionRequest {
  const s = r as SessionRequest;
  return (
    !!s &&
    Array.isArray(s.topics) &&
    s.topics.length >= 1 &&
    s.topics.length <= 12 &&
    s.topics.every((t) => typeof t === "string" && t.trim().length > 0 && t.length <= 200) &&
    isDepth(s.depth) &&
    (s.classId === undefined || (typeof s.classId === "string" && /^[a-f0-9]{1,32}$/.test(s.classId)))
  );
}
