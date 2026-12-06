import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { addTopic, listLibrary, readCourse, renameCourse, renameTopic, setCourseOrder, trashCourse, upsertCourse } from "../src/server/courses";

beforeEach(() => {
  process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-manage-"));
});

describe("managing courses", () => {
  it("renames a course and a topic, refusing empty names and clashes", () => {
    upsertCourse("macro", "Macro");
    const a = addTopic("macro", "IS-LM");
    addTopic("macro", "AD-AS");
    expect(renameCourse("macro", "  Macroeconomics I ")).toBe(true);
    expect(readCourse("macro")!.title).toBe("Macroeconomics I");
    expect(renameCourse("macro", "  ")).toBe(false);
    expect(renameCourse("nope", "X")).toBe(false);
    expect(renameTopic("macro", a.id, "IS-LM model")).toBe("ok");
    expect(renameTopic("macro", a.id, "ad-as")).toBe("taken");
    expect(renameTopic("macro", "zzz", "Y")).toBe("missing");
    expect(readCourse("macro")!.topics.map((t) => t.title)).toEqual(["IS-LM model", "AD-AS"]);
  });

  it("moves a deleted course to the trash folder instead of erasing it", () => {
    upsertCourse("macro", "Macro");
    expect(trashCourse("macro", new Date("2026-12-06T10:00:00Z"))).toBe(true);
    expect(readCourse("macro")).toBeNull();
    const trash = path.join(process.env.RIVENDELL_HOME!, "trash");
    expect(readdirSync(trash)).toEqual(["macro-20261206-100000"]);
    expect(existsSync(path.join(trash, "macro-20261206-100000", "course.json"))).toBe(true);
    expect(trashCourse("macro")).toBe(false);
  });

  it("keeps the order the student set; new courses come first", () => {
    for (const s of ["a", "b", "c"]) upsertCourse(s, s.toUpperCase());
    setCourseOrder(["c", "a", "b", "ghost"]);
    expect(listLibrary().map((c) => c.slug)).toEqual(["c", "a", "b"]);
    upsertCourse("d", "D");
    expect(listLibrary().map((c) => c.slug)).toEqual(["d", "c", "a", "b"]);
  });
});

describe("the trash", () => {
  it("lists deleted courses and brings one back under its old name", async () => {
    const { listTrash, restoreCourse } = await import("../src/server/courses");
    upsertCourse("macro", "Macro");
    addTopic("macro", "IS-LM");
    trashCourse("macro", new Date("2026-12-06T10:00:00Z"));
    const [item] = listTrash();
    expect(item).toMatchObject({ id: "macro-20261206-100000", title: "Macro", deleted: "2026-12-06T10:00:00.000Z" });
    expect(restoreCourse(item.id)).toBe("macro");
    expect(readCourse("macro")!.topics).toHaveLength(1);
    expect(listTrash()).toEqual([]);
    expect(restoreCourse("../x")).toBeNull();
  });

  it("restores under a new slug when a course with the old one exists again", async () => {
    const { listTrash, restoreCourse } = await import("../src/server/courses");
    upsertCourse("macro", "Macro");
    trashCourse("macro");
    upsertCourse("macro", "Macro again");
    expect(restoreCourse(listTrash()[0].id)).toBe("macro-2");
  });
});
