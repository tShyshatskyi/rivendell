import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-class-"));
const { addTopic, classOutline, readCourse, renameTopic, setClasses, upsertCourse } = await import("../src/server/courses");
const { resumePrompt, startPrompt } = await import("../src/server/tutor/messages");
const { sessionRequestOk } = await import("../src/server/plan");

describe("the classes of a course", () => {
  upsertCourse("micro", "Micro 2");
  const costs = addTopic("micro", "Costs of production");
  addTopic("micro", "Monopoly");

  it("keep a class's id while its title stays, and follow a renamed topic", () => {
    const [a] = setClasses("micro", [{ title: "Weeks 1-3: Recap", summary: "Micro 1 recap", topics: ["costs of production"], sources: [] }]);
    const [b, c] = setClasses("micro", [
      { title: "Weeks 1-3: Recap", summary: "Micro 1 recap", topics: ["Costs of production"], sources: [], brief: "Notation: ATC, AVC, AFC, MC" },
      { title: "Week 4: Monopoly", summary: "market power", topics: ["Monopoly"], sources: [] },
    ]);
    expect(b.id).toBe(a.id);
    expect(c.id).not.toBe(a.id);
    renameTopic("micro", costs.id, "Short-run costs");
    expect(readCourse("micro")!.classes![0].topics).toEqual(["Short-run costs"]);
  });

  it("the outline marks the class being taught", () => {
    const classes = readCourse("micro")!.classes!;
    expect(classOutline(classes, classes[1].id)).toBe("1. Weeks 1-3: Recap: Micro 1 recap\n2. ▶ Week 4: Monopoly: market power");
  });
});

describe("a lesson on a class", () => {
  const cls = { title: "Week 4: Monopoly", when: "Week 4", brief: "Covered: slides 3-20, MR = MC.", sources: ["L2.pdf"], readings: ["Pindyck 10.pdf"], outline: "1. Recap\n2. ▶ Week 4: Monopoly" };

  it("gets the class's brief, files and the course outline, and plans from the lecture", () => {
    const p = startPrompt("Week 4: Monopoly", "ECON201", { topics: ["Monopoly"], depth: "standard", classId: "ab12" }, [], "standard", cls);
    expect(p).toContain('one class of my course: "Week 4: Monopoly"');
    expect(p).toContain("Covered: slides 3-20, MR = MC.");
    expect(p).toContain("Background reading (not the class's content): Pindyck 10.pdf");
    expect(p).toContain("2. ▶ Week 4: Monopoly");
    expect(p).toContain("tasks modelled on the seminar problems");
    expect(p).not.toContain("beyond the course");
  });

  it("a topic lesson reads the slides first and marks textbook-only parts", () => {
    const p = startPrompt("Monopoly", "ECON201");
    expect(p).toContain("(beyond the course)");
    expect(p).not.toContain("class by class");
  });

  it("a continued class lesson gets the brief again", () => {
    const p = resumePrompt({ topic: "Week 4: Monopoly", when: "8 Dec", transcript: "", frames: [], course: "ECON201", cls });
    expect(p).toContain("Covered: slides 3-20, MR = MC.");
    expect(p).toContain("open the lecturer's slides");
  });

  it("the start request may name a class", () => {
    expect(sessionRequestOk({ topics: ["Monopoly"], depth: "standard", classId: "ab12" })).toBe(true);
    expect(sessionRequestOk({ topics: ["Monopoly"], depth: "standard", classId: "../x" })).toBe(false);
  });
});
