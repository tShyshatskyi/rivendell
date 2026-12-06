import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  BOARD_LIMIT,
  SessionRecorder,
  addTopic,
  isSessionId,
  listLibrary,
  listSessions,
  readCourse,
  readSession,
  removeTopic,
  sessionDir,
  upsertCourse,
} from "../src/server/courses";

beforeEach(() => {
  process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-lib-"));
});
const courseDir = (slug: string) => path.join(process.env.RIVENDELL_HOME!, "courses", slug);

describe("courses and topics", () => {
  it("creates a course and adds topics once each", () => {
    upsertCourse("macro", "Macroeconomics I", "ECON202 Macro");
    const a = addTopic("macro", "IS-LM model");
    const b = addTopic("macro", "is-lm MODEL ");
    addTopic("macro", "Phillips curve");
    expect(b.id).toBe(a.id);
    expect(readCourse("macro")).toMatchObject({ title: "Macroeconomics I", kseCourse: "ECON202 Macro" });
    expect(readCourse("macro")!.topics.map((t) => t.title)).toEqual(["IS-LM model", "Phillips curve"]);
    expect(removeTopic("macro", a.id)).toBe(true);
    expect(readCourse("macro")!.topics).toHaveLength(1);
  });

  it("shows old topic folders as courses, titled from their AGENTS.md", () => {
    mkdirSync(courseDir("why-some-goods-are-cheaper"), { recursive: true });
    writeFileSync(path.join(courseDir("why-some-goods-are-cheaper"), "AGENTS.md"), "<!-- Rivendell course: why some goods are cheaper. Generated; edits are overwritten on start. -->\n");
    expect(listLibrary().map((c) => c.title)).toEqual(["why some goods are cheaper"]);
  });

  it("refuses path tricks in slugs and session ids", () => {
    expect(readCourse("../etc")).toBeNull();
    expect(sessionDir("macro", "../../x")).toBeNull();
    expect(isSessionId("2026-12-06-1530-ab12")).toBe(true);
    expect(isSessionId("2026-12-06-1530-ab12/..")).toBe(false);
  });
});

describe("a recorded lesson", () => {
  it("keeps chat, counts messages and correct checks, and saves the board", () => {
    upsertCourse("macro", "Macro");
    const t = new Date("2026-12-06T15:30:00");
    const r = new SessionRecorder("macro", "IS-LM", () => t);
    r.add({ kind: "user", text: "hi" });
    r.check();
    r.add({ kind: "agent_text", id: "a1", text: "✓ Cor" });
    r.add({ kind: "agent_text", id: "a1", text: "rect — nice" });
    r.check();
    r.add({ kind: "agent_text", id: "a2", text: "✗ Not quite" });
    expect(r.saveBoard(JSON.stringify({ elements: [], files: {} }))).toBe(true);
    r.flush();

    const s = readSession("macro", r.meta.id)!;
    expect(s.meta).toMatchObject({ topic: "IS-LM", messages: 1, checks: 2, correct: 1, hasBoard: true });
    expect(s.chat).toHaveLength(4);
    expect(s.board).toEqual({ elements: [], files: {} });
    expect(listSessions("macro").map((m) => m.id)).toEqual([r.meta.id]);
    expect(listLibrary()[0]).toMatchObject({ slug: "macro", sessions: 1 });
  });

  it("refuses a huge board without breaking the lesson", () => {
    upsertCourse("macro", "Macro");
    const r = new SessionRecorder("macro", "x");
    expect(r.saveBoard("x".repeat(BOARD_LIMIT + 1))).toBe(false);
    r.flush();
    expect(JSON.parse(readFileSync(path.join(r.dir, "meta.json"), "utf8")).hasBoard).toBe(false);
  });
});
