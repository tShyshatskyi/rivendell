import type { LessonPlan } from "../../shared/protocol";

/** Where the lesson stands against its plan. `behind`: the current item should already have ended (5 min grace). */
export function planProgress(plan: LessonPlan, now = new Date()) {
  const used = Math.max(0, Math.floor((now.getTime() - Date.parse(plan.started)) / 60_000));
  const current = plan.items.findIndex((i) => !i.done);
  const done = plan.items.filter((i) => i.done).length;
  const endOfCurrent = current < 0 ? Infinity : plan.items.slice(0, current + 1).reduce((s, i) => s + i.minutes, 0);
  return { used, current, done, behind: used > endOfCurrent + 5 };
}
