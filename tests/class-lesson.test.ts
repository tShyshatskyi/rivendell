import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-class-"));
const { addTopic, classOutline, markClassFilesChanged, readCourse, renameTopic, saveClassBrief, setClasses, upsertCourse } = await import("../src/server/courses");
const { resumePrompt, startPrompt } = await import("../src/server/tutor/messages");
const { sessionRequestOk } = await import("../src/server/plan");

describe("the classes of a course", () => {
  upsertCourse("micro", "Micro 2");
  const costs = addTopic("micro", "Costs of production");
  addTopic("micro", "Monopoly");

  it("keep a class's id while its title stays, and follow a renamed topic", () => {
    const [a] = setClasses("micro", [{ title: "Weeks 1-3: Recap", summary: "Micro 1 recap", topics: ["costs of production"], sources: [] }]);
    const [b, c] = setClasses("micro", [
      { title: "Weeks 1-3: Recap", summary: "Micro 1 recap", topics: ["Costs of production"], sources: [] },
      { title: "Week 4: Monopoly", summary: "market power", topics: ["Monopoly"], sources: [] },
    ]);
    expect(b.id).toBe(a.id);
    expect(c.id).not.toBe(a.id);
    renameTopic("micro", costs.id, "Short-run costs");
    expect(readCourse("micro")!.classes![0].topics).toEqual(["Short-run costs"]);
  });

  it("keep the tutor's brief, and mark files it missed for the next lesson", () => {
    const id = readCourse("micro")!.classes![1].id;
    expect(saveClassBrief("micro", id, "Covered: slides 3-20.")).toBe(true);
    const base = { title: "Week 4: Monopoly", summary: "market power", topics: ["Monopoly"], sources: ["L2.pdf"] };
    const recap = { title: "Weeks 1-3: Recap", summary: "Micro 1 recap", topics: ["Short-run costs"], sources: [] };
    setClasses("micro", [recap, base]);
    markClassFilesChanged("micro", ["L2.pdf", "other.pdf"]);
    setClasses("micro", [recap, { ...base, sources: ["L2.pdf", "Seminar 4.pdf"] }]);
    const k = readCourse("micro")!.classes![1];
    expect(k).toMatchObject({ id, brief: "Covered: slides 3-20.", briefStale: ["L2.pdf", "Seminar 4.pdf"] });
    // a class with no brief has nothing to go stale
    expect(readCourse("micro")!.classes![0].briefStale).toBeUndefined();
    saveClassBrief("micro", id, "Covered: slides 3-20, seminar 4.");
    expect(readCourse("micro")!.classes![1].briefStale).toBeUndefined();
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
    expect(p).toContain("practice that covers every task type");
    // an old brief without the list of task types: the tutor goes through the practice materials first
    expect(p).toContain('no "Task types" list yet');
    expect(startPrompt("x", "ECON201", undefined, [], "standard", { ...cls, brief: cls.brief + " Task types: Q* and P* from demand and TC." })).not.toContain('no "Task types" list yet');
    expect(p).not.toContain("beyond the course");
    expect(p).toContain("end-of-chapter problems");
  });

  it("reads the class's recordings when the brief was made without them", () => {
    const withRec = { ...cls, sources: ["L2.pdf", "01 Video/(L) 21.09.2026 Lecture.transcript.md"] };
    expect(startPrompt("x", "ECON201", undefined, [], "standard", withRec)).toContain("made without the class's recordings");
    expect(startPrompt("x", "ECON201", undefined, [], "standard", { ...withRec, brief: "Source: lecture transcripts 21.09." })).not.toContain("made without");
    expect(startPrompt("x", "ECON201", undefined, [], "standard", cls)).not.toContain("made without"); // no recordings at all
    expect(startPrompt("x", "ECON201", undefined, [], "standard", { ...withRec, brief: undefined })).toContain("recordings of its lectures and seminars");
  });

  it("a topic lesson reads the slides first and marks textbook-only parts", () => {
    const p = startPrompt("Monopoly", "ECON201");
    expect(p).toContain("(beyond the course)");
    expect(p).toContain("past tests or exams");
    expect(p).toContain("list every task type");
    expect(p).not.toContain("class by class");
  });

  it("a continued class lesson gets the brief again", () => {
    const p = resumePrompt({ topic: "Week 4: Monopoly", when: "8 Dec", transcript: "", frames: [], course: "ECON201", cls });
    expect(p).toContain("Covered: slides 3-20, MR = MC.");
    expect(p).toContain("open the lecturer's slides");
    expect(resumePrompt({ topic: "x", when: "8 Dec", transcript: "", frames: [], cls: { ...cls, stale: ["Seminar 4.pdf"] } })).toContain(
      "new or changed since the brief: Seminar 4.pdf",
    );
    expect(startPrompt("x", "ECON201", undefined, [], "standard", { ...cls, brief: undefined })).toContain("class_save_brief before plan_set");
  });

  it("the start request may name a class", () => {
    expect(sessionRequestOk({ topics: ["Monopoly"], depth: "standard", classId: "ab12" })).toBe(true);
    expect(sessionRequestOk({ topics: ["Monopoly"], depth: "standard", classId: "../x" })).toBe(false);
  });
});
