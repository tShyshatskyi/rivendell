import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { SessionRecorder, addTopic, courseProgress, listLibrary, readCourse, readSession, saveSummary, stageFor, unknownTopics, upsertCourse } from "../src/server/courses";

beforeEach(() => {
  process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-prog-"));
});

describe("how far a course is, and the Ent that grows with it", () => {
  it("progress is the topics' levels averaged; a topic not started counts 0", () => {
    expect(courseProgress({ topics: [] })).toBe(0);
    const t = (level?: "introduced" | "practised" | "mastered") => ({ id: "x", title: "x", created: "", ...(level ? { level } : {}) });
    expect(courseProgress({ topics: [t("mastered"), t()] })).toBeCloseTo(0.5);
    expect(courseProgress({ topics: [t("practised"), t("introduced"), t()] })).toBeCloseTo(1 / 3);
  });

  it("a new course's Ent is an acorn; a mastered one is ancient", () => {
    expect(stageFor(0)).toBe(1);
    expect(stageFor(0.5)).toBe(4);
    expect(stageFor(1)).toBe(7);
  });

  it("a lesson summary is saved with the session and moves its topics on (never back)", () => {
    upsertCourse("micro", "Micro");
    addTopic("micro", "Elasticity");
    addTopic("micro", "Tax incidence");
    const rec = new SessionRecorder("micro", "Elasticity");
    rec.flush();
    saveSummary("micro", rec.meta.id, { notes: "# Elasticity\n- E = %ΔQ/%ΔP", topics: [{ title: "elasticity", level: "practised", weak: ["midpoint formula"] }], at: "2026-12-08T10:00:00Z" });
    let c = readCourse("micro")!;
    const el = c.topics.find((t) => t.title === "Elasticity")!;
    expect(el.level).toBe("practised");
    expect(el.weak).toEqual(["midpoint formula"]);
    expect(readSession("micro", rec.meta.id)!.summary!.notes).toContain("E = %ΔQ/%ΔP");
    // a later, weaker lesson doesn't undo it
    saveSummary("micro", rec.meta.id, { notes: "", topics: [{ title: "Elasticity", level: "introduced" }], at: "2026-12-09T10:00:00Z" });
    c = readCourse("micro")!;
    expect(c.topics.find((t) => t.title === "Elasticity")!.level).toBe("practised");
    expect(listLibrary()[0].progress).toBeCloseTo(1 / 3);
    expect(listLibrary()[0].stage).toBe(3);
  });

  it("a course with no topics yet gets the lesson's topic", () => {
    upsertCourse("micro", "Micro");
    const rec = new SessionRecorder("micro", "x");
    rec.flush();
    saveSummary("micro", rec.meta.id, { notes: "", topics: [{ title: "Price ceilings", level: "introduced" }], at: "2026-12-08T10:00:00Z" });
    expect(readCourse("micro")!.topics.map((t) => t.title)).toContain("Price ceilings");
  });

  it("a course that has topics never gets new ones from a summary: the lesson's parts are not topics", () => {
    upsertCourse("macro", "Macro");
    addTopic("macro", "GDP, nominal vs real, deflator and growth");
    const rec = new SessionRecorder("macro", "GDP, nominal vs real, deflator and growth");
    rec.flush();
    expect(unknownTopics("macro", ["GDP deflator vs CPI", "GDP, nominal vs real, deflator and growth"])).toEqual(["GDP deflator vs CPI"]);
    saveSummary("macro", rec.meta.id, {
      notes: "",
      topics: [
        { title: "GDP deflator vs CPI", level: "practised" },
        { title: "GDP, nominal vs real, deflator and growth", level: "practised" },
      ],
      at: "2026-12-11T10:00:00Z",
    });
    const c = readCourse("macro")!;
    expect(c.topics.map((t) => t.title)).toEqual(["GDP, nominal vs real, deflator and growth"]);
    expect(c.topics[0].level).toBe("practised");
  });
});

describe("courses from before the summaries", () => {
  it("a topic that already had a lesson counts as introduced, so an old course's Ent doesn't shrink to an acorn", async () => {
    const { withPractised } = await import("../src/server/courses");
    const c = {
      title: "Micro",
      topics: [
        { id: "a", title: "Elasticity", created: "" },
        { id: "b", title: "Tax incidence", created: "" },
        { id: "c", title: "Price controls", created: "" },
        { id: "d", title: "Surplus", created: "", level: "mastered" as const },
      ],
    };
    const out = withPractised(c, [
      { topic: "elasticity", messages: 12 },
      { topic: "Tax incidence, Surplus", messages: 30 },
      { topic: "Price controls", messages: 0 }, // just opened: not studied yet
    ]);
    expect(out.topics.map((t) => t.level)).toEqual(["introduced", "introduced", undefined, "mastered"]);
    expect(courseProgress(out)).toBeGreaterThan(courseProgress(c));
  });
});
