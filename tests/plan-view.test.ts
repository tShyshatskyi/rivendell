import { describe, expect, it } from "vitest";
import { planProgress } from "../src/web/plan/progress";
import type { LessonPlan } from "../src/shared/protocol";

const plan: LessonPlan = {
  minutes: 45,
  started: "2026-12-06T15:00:00Z",
  revised: 0,
  items: [
    { title: "Warm-up", minutes: 5, kind: "warmup", done: true },
    { title: "IS curve", minutes: 20, kind: "explain", done: false },
    { title: "Practice", minutes: 20, kind: "practice", done: false },
  ],
};

describe("plan progress", () => {
  it("knows the current item, the minutes used and whether the lesson is behind", () => {
    expect(planProgress(plan, new Date("2026-12-06T15:12:00Z"))).toEqual({ used: 12, current: 1, done: 1, kept: 3, behind: false });
    // 30 min in, but only the warm-up (planned to end at 5) and nothing else is done: item 2 should have ended at 25
    expect(planProgress(plan, new Date("2026-12-06T15:31:00Z"))).toMatchObject({ used: 31, behind: true });
  });
  it("an unticked item is passed over: the next one is current, and its minutes don't count", () => {
    const skipped = { ...plan, items: plan.items.map((i, k) => (k === 1 ? { ...i, skip: true } : i)) };
    expect(planProgress(skipped, new Date("2026-12-06T15:12:00Z"))).toMatchObject({ current: 2, kept: 2, behind: false });
  });
  it("says when everything is done", () => {
    const all = { ...plan, items: plan.items.map((i) => ({ ...i, done: true })) };
    expect(planProgress(all, new Date("2026-12-06T15:40:00Z"))).toMatchObject({ current: -1, done: 3 });
  });
});
