// A new lesson knows what earlier lessons taught and which topics beside it are their own lessons, so its plan
// doesn't teach them again (a "Multiplier" lesson once re-planned everything the "Goods market" lesson had covered).
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { SessionRecorder, addTopic, courseGround, coursesDir, upsertCourse } from "../src/server/courses";
import { startPrompt } from "../src/server/tutor/messages";

beforeEach(() => {
  process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-ground-"));
});

function macro() {
  upsertCourse("macro", "Macro");
  for (const t of ["Goods market: demand and equilibrium output", "Multiplier, I=S lens and paradox of thrift", "Money demand"]) addTopic("macro", t);
  const file = path.join(coursesDir(), "macro", "course.json");
  const c = JSON.parse(readFileSync(file, "utf8"));
  c.topics[0].level = "practised";
  c.classes = [{ id: "w2", title: "Week 2", summary: "", topics: c.topics.map((t: { title: string }) => t.title), sources: [] }];
  writeFileSync(file, JSON.stringify(c));
  const rec = new SessionRecorder("macro", "Goods market: demand and equilibrium output", () => new Date("2026-12-12T14:15:00Z"));
  rec.flush();
  const plan = {
    minutes: 60,
    started: "2026-12-12T14:15:00Z",
    items: [
      { title: "Warm-up", minutes: 5, kind: "warmup", done: true },
      { title: "Equilibrium output and the multiplier", minutes: 10, kind: "explain", done: true },
      { title: "The paradox of saving (thrift)", minutes: 10, kind: "explain", done: true },
      { title: "Limits of fiscal policy", minutes: 10, kind: "explain", done: false },
    ],
  };
  writeFileSync(path.join(coursesDir(), "macro", "sessions", rec.meta.id, "plan.json"), JSON.stringify(plan));
  return rec.meta.id;
}

describe("the ground around a new lesson", () => {
  it("lists what earlier lessons finished and the other topics of the class", () => {
    macro();
    const now = new SessionRecorder("macro", "Multiplier, I=S lens and paradox of thrift", () => new Date("2026-12-12T18:42:00Z"));
    now.flush();
    const g = courseGround("macro", ["Multiplier, I=S lens and paradox of thrift"], now.meta.id);
    expect(g.taught).toEqual([
      { topic: "Goods market: demand and equilibrium output", when: "2026-12-12", items: ["Equilibrium output and the multiplier", "The paradox of saving (thrift)"] },
    ]);
    expect(g.siblings).toEqual([
      { title: "Goods market: demand and equilibrium output", level: "practised" },
      { title: "Money demand", level: undefined },
    ]);
  });

  it("the lesson's first message tells the tutor not to teach them again", () => {
    macro();
    const g = courseGround("macro", ["Multiplier, I=S lens and paradox of thrift"]);
    const p = startPrompt("Multiplier, I=S lens and paradox of thrift", "Macro", undefined, [], "standard", undefined, g);
    expect(p).toMatch(/Already taught in my earlier lessons[\s\S]*The paradox of saving \(thrift\)/);
    expect(p).toMatch(/Don't teach these again/);
    expect(p).toMatch(/- Money demand \(not started\)/);
    expect(p).toMatch(/Teach only this topic's part/);
  });

  it("a first lesson gets no such lists", () => {
    upsertCourse("micro", "Micro");
    addTopic("micro", "Elasticity");
    const g = courseGround("micro", ["Elasticity"]);
    expect(g).toEqual({ taught: [], siblings: [] });
    expect(startPrompt("Elasticity", "Micro", undefined, [], "standard", undefined, g)).not.toMatch(/Already taught/);
  });
});
