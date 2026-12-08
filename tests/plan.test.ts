import { describe, expect, it } from "vitest";
import { PlanStore, planText, sessionRequestOk } from "../src/server/plan";

const T0 = new Date("2026-12-06T15:00:00Z");

describe("the session plan", () => {
  it("is set by the tutor and items are ticked off as the lesson goes", () => {
    const changes: unknown[] = [];
    const p = new PlanStore(() => T0, (plan) => changes.push(plan));
    p.set([
      { title: "Warm-up: what is GDP?", minutes: 5, kind: "warmup" },
      { title: "IS curve", minutes: 15, kind: "explain" },
      { title: "Practice: shifts", minutes: 20, kind: "practice" },
    ]);
    expect(p.plan).toMatchObject({ minutes: 40, started: T0.toISOString(), revised: 0 });
    expect(p.done(1)).toBe(true);
    expect(p.done(9)).toBe(false);
    expect(p.plan!.items.map((i) => i.done)).toEqual([true, false, false]);
    expect(changes).toHaveLength(2);
  });

  it("keeps finished items and the start time when the tutor rebuilds the plan", () => {
    let now = T0;
    const p = new PlanStore(() => now, () => {});
    p.set([
      { title: "Warm-up", minutes: 5, kind: "warmup" },
      { title: "IS curve", minutes: 15, kind: "explain" },
    ]);
    p.done(1);
    now = new Date("2026-12-06T15:20:00Z");
    p.set([
      { title: "warm-up", minutes: 5, kind: "warmup" },
      { title: "IS curve, slower", minutes: 20, kind: "explain" },
      { title: "Wrap-up", minutes: 5, kind: "wrapup" },
    ]);
    expect(p.plan!.items.map((i) => i.done)).toEqual([true, false, false]);
    expect(p.plan!.started).toBe(T0.toISOString());
    expect(p.plan!.revised).toBe(1);
  });

  it("refuses an empty plan and clamps silly numbers", () => {
    const p = new PlanStore(() => T0, () => {});
    expect(() => p.set([])).toThrow();
    p.set([{ title: "  x  ", minutes: 999, kind: "explain" }]);
    expect(p.plan!.items[0]).toMatchObject({ title: "x", minutes: 120 });
  });

  it("describes itself for the tutor", () => {
    const p = new PlanStore(() => T0, () => {});
    p.set([
      { title: "Warm-up", minutes: 5, kind: "warmup" },
      { title: "IS curve", minutes: 15, kind: "explain" },
    ]);
    p.done(1);
    expect(planText(p.plan!, new Date("2026-12-06T15:07:00Z"))).toBe(
      "Plan (20 min, 7 min in):\n1. ✓ [warmup] Warm-up — 5 min\n2. ▶ [explain] IS curve — 15 min",
    );
  });

  it("accepts only sensible session requests from the page", () => {
    expect(sessionRequestOk({ topics: ["IS-LM"], depth: "deep" })).toBe(true);
    expect(sessionRequestOk({ topics: [], depth: "standard" })).toBe(false);
    expect(sessionRequestOk({ topics: ["a"], depth: "huge" })).toBe(false);
    expect(sessionRequestOk({ topics: ["a"], minutes: 45 })).toBe(false); // the old length: there is no time limit now
    expect(sessionRequestOk({ topics: Array(30).fill("a"), depth: "standard" })).toBe(false);
  });
});

describe("the student unticks parts of the plan", () => {
  const items = [
    { title: "Warm-up", minutes: 5, kind: "warmup" as const },
    { title: "Elasticity of supply", minutes: 15, kind: "explain" as const },
    { title: "Practice: tax incidence", minutes: 20, kind: "practice" as const },
  ];

  it("an unticked item is skipped: the tutor reads it as skipped and the current item moves past it", () => {
    const p = new PlanStore(() => T0);
    p.set(items);
    p.done(1);
    expect(p.skip(2, true)).toBe(true);
    expect(p.plan!.items[1].skip).toBe(true);
    const text = planText(p.plan!, T0);
    expect(text).toMatch(/2\. ✗ .*Elasticity of supply.*skip/i);
    expect(text).toMatch(/3\. ▶/);
    expect(p.skip(9, true)).toBe(false);
  });

  it("can be ticked again, and stays skipped when the tutor rebuilds the plan with the same title", () => {
    const p = new PlanStore(() => T0);
    p.set(items);
    p.skip(3, true);
    p.set([...items, { title: "Wrap-up", minutes: 5, kind: "wrapup" }]);
    expect(p.plan!.items[2].skip).toBe(true);
    p.skip(3, false);
    expect(p.plan!.items[2].skip).toBeFalsy();
  });

  it("a finished item can't be skipped", () => {
    const p = new PlanStore(() => T0);
    p.set(items);
    p.done(1);
    expect(p.skip(1, true)).toBe(false);
  });
});
