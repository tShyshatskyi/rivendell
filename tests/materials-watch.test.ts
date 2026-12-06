import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { addTopic, readCourse, upsertCourse } from "../src/server/courses";
import { diffMaterials, mergeTopics, readSeen, snapshotMaterials, writeSeen } from "../src/server/materialsWatch";

let mat: string;
beforeEach(() => {
  process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-watch-"));
  mat = mkdtempSync(path.join(tmpdir(), "rv-mat-"));
  mkdirSync(path.join(mat, "03 Week 1"));
});

const put = (rel: string, text: string, mtime?: Date) => {
  mkdirSync(path.dirname(path.join(mat, rel)), { recursive: true });
  writeFileSync(path.join(mat, rel), text);
  if (mtime) utimesSync(path.join(mat, rel), mtime, mtime);
};

describe("what changed in the course materials", () => {
  it("finds added, changed and removed files since the last check", () => {
    put("Syllabus.pdf", "s", new Date("2026-09-01"));
    put("03 Week 1/Lecture 1.pdf", "l1", new Date("2026-09-02"));
    put("03 Week 1/Seminar 1.pdf", "s1", new Date("2026-09-03"));
    const first = snapshotMaterials(mat);
    expect(diffMaterials(null, first).added.map((m) => m.path)).toEqual(["03 Week 1/Lecture 1.pdf", "03 Week 1/Seminar 1.pdf", "Syllabus.pdf"]);

    put("04 Week 2/Lecture 2.pdf", "l2");
    put("03 Week 1/Seminar 1.pdf", "s1 with answers fixed", new Date("2026-10-01"));
    writeFileSync(path.join(mat, "Syllabus.pdf"), "s"); // same size, touched: counts as changed only if size or time differ
    utimesSync(path.join(mat, "Syllabus.pdf"), new Date("2026-09-01"), new Date("2026-09-01"));
    const d = diffMaterials(first, snapshotMaterials(mat));
    expect(d.added.map((m) => m.path)).toEqual(["04 Week 2/Lecture 2.pdf"]);
    expect(d.added[0].kind).toBe("lecture");
    expect(d.changed.map((m) => m.path)).toEqual(["03 Week 1/Seminar 1.pdf"]);
    expect(d.removed).toEqual([]);
  });

  it("remembers the last check per course", () => {
    upsertCourse("macro", "Macro");
    expect(readSeen("macro")).toBeNull();
    put("a.pdf", "a");
    writeSeen("macro", snapshotMaterials(mat), new Date("2026-12-06T10:00:00Z"));
    expect(readSeen("macro")).toMatchObject({ checked: "2026-12-06T10:00:00.000Z" });
    expect(Object.keys(readSeen("macro")!.files)).toEqual(["a.pdf"]);
  });
});

describe("the topic list the agent proposes", () => {
  it("keeps ids, adds new topics in its order, and never drops the student's topics", () => {
    upsertCourse("macro", "Macro");
    const isLm = addTopic("macro", "IS-LM");
    addTopic("macro", "My own question");
    const r = mergeTopics("macro", [
      { title: "Aggregate demand", sources: ["03 Week 1/Lecture 1.pdf"], note: "Week 1" },
      { title: "is-lm", sources: ["04 Week 2/Lecture 2.pdf"] },
      { title: "Phillips curve" },
    ]);
    const topics = readCourse("macro")!.topics;
    expect(topics.map((t) => t.title)).toEqual(["Aggregate demand", "IS-LM", "Phillips curve", "My own question"]);
    expect(topics[1].id).toBe(isLm.id);
    expect(topics[1].sources).toEqual(["04 Week 2/Lecture 2.pdf"]);
    expect(topics[0]).toMatchObject({ note: "Week 1", sources: ["03 Week 1/Lecture 1.pdf"] });
    expect(r).toEqual({ added: ["Aggregate demand", "Phillips curve"], kept: ["My own question"] });
  });
});
