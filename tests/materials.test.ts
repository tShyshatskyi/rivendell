import { describe, it, expect, beforeAll } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { classify, listCourses, listMaterials, resolveMaterial, materialsRoot } from "../src/server/materials";

let root: string;
let course: string;

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "kse-"));
  course = path.join(root, "ECON202 Macro");
  mkdirSync(path.join(course, "00 Syllabus"), { recursive: true });
  mkdirSync(path.join(course, "03 Week 3 -- IS-LM"), { recursive: true });
  mkdirSync(path.join(root, "Actuarial"), { recursive: true });
  writeFileSync(path.join(course, "00 Syllabus", "Macro_Syllabus.pdf"), "%PDF");
  writeFileSync(path.join(course, "03 Week 3 -- IS-LM", "BA_Macro1_Lecture5_moodle.pdf"), "%PDF");
  writeFileSync(path.join(course, "03 Week 3 -- IS-LM", "Seminar5.pdf"), "%PDF");
  writeFileSync(path.join(course, "03 Week 3 -- IS-LM", "Seminar5_answers.pdf"), "%PDF");
  writeFileSync(path.join(course, "03 Week 3 -- IS-LM", "notes.md"), "# notes");
  writeFileSync(path.join(course, "manifest.json"), "{}");
});

describe("classify", () => {
  it.each([
    ["BA_Macro1_Lecture5_moodle.pdf", "lecture"],
    ["Seminar5.pdf", "seminar"],
    ["Seminar5_answers.pdf", "answers"],
    ["Macro_I_Syllabus_26_27.pdf", "syllabus"],
    ["HW2.pdf", "homework"],
    ["SQ03_practice.pdf", "practice"],
    ["Midterm_2024_sample.pdf", "test"],
    ["Practice test 2.pdf", "test"],
    ["Hypothesis testing.pdf", "other"],
    ["Midterm_2024_solutions.pdf", "answers"],
    ["random.pdf", "other"],
  ])("%s → %s", (name, kind) => expect(classify(name)).toBe(kind));
});

describe("materials", () => {
  it("lists course folders", () => {
    expect(listCourses(root).map((c) => c.name).sort()).toEqual(["Actuarial", "ECON202 Macro"]);
  });

  it("lists pdf and md materials with kinds and sections, skipping manifests", () => {
    const m = listMaterials(course);
    expect(m.map((x) => x.path).sort()).toEqual([
      "00 Syllabus/Macro_Syllabus.pdf",
      "03 Week 3 -- IS-LM/BA_Macro1_Lecture5_moodle.pdf",
      "03 Week 3 -- IS-LM/Seminar5.pdf",
      "03 Week 3 -- IS-LM/Seminar5_answers.pdf",
      "03 Week 3 -- IS-LM/notes.md",
    ]);
    expect(m.find((x) => x.path.endsWith("Lecture5_moodle.pdf"))).toMatchObject({ kind: "lecture", section: "03 Week 3 -- IS-LM" });
  });

  it("resolves a relative path inside the course", () => {
    expect(resolveMaterial(course, "03 Week 3 -- IS-LM/Seminar5.pdf")).toBe(path.join(course, "03 Week 3 -- IS-LM", "Seminar5.pdf"));
  });

  it("refuses paths that escape the course folder or do not exist", () => {
    expect(() => resolveMaterial(course, "../Actuarial")).toThrow();
    expect(() => resolveMaterial(course, "..\\..\\secret.pdf")).toThrow();
    expect(() => resolveMaterial(course, path.join(root, "Actuarial"))).toThrow();
    expect(() => resolveMaterial(course, "03 Week 3 -- IS-LM/missing.pdf")).toThrow();
  });

  it("reads the materials root from RIVENDELL_MATERIALS", () => {
    process.env.RIVENDELL_MATERIALS = root;
    expect(materialsRoot()).toBe(root);
  });
});
