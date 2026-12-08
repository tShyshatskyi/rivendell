import { describe, it, expect } from "vitest";
import { mkdtempSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { decidePermission } from "../src/server/agent/permissions";
import { toChatEvents } from "../src/server/agent/events";
import { AgentSession } from "../src/server/agent/session";
import { answerPrompt, buildActionPrompt, loadSystemPrompt, resumePrompt, startPrompt, testPrompt } from "../src/server/tutor/messages";
import { ensureCourse, slugify } from "../src/server/library";

describe("decidePermission", () => {
  it.each([
    ["mcp__rivendell__board_plot", "allow"],
    ["mcp__rivendell__board_snapshot", "allow"],
    ["Read", "allow"],
    ["Glob", "allow"],
    ["Grep", "allow"],
    ["Bash", "deny"],
    ["Write", "deny"],
    ["mcp__other__x", "deny"],
  ])("%s → %s", (tool, expected) => {
    expect(decidePermission(tool)).toBe(expected);
  });
});

describe("decidePermission with paths", () => {
  const roots = [path.resolve("/lib/courses/macro"), path.resolve("/kse/Macro")];
  it("allows reading inside the lesson folders", () => {
    expect(decidePermission("Read", { file_path: path.resolve("/kse/Macro/Week 3/L5.pdf") }, roots)).toBe("allow");
    expect(decidePermission("Glob", { path: path.resolve("/lib/courses/macro") }, roots)).toBe("allow");
    expect(decidePermission("Grep", { pattern: "IS" }, roots)).toBe("allow"); // no path = cwd
  });
  it("denies reading anywhere else", () => {
    expect(decidePermission("Read", { file_path: path.resolve("/Users/me/.ssh/id_rsa") }, roots)).toBe("deny");
    expect(decidePermission("Read", { file_path: path.resolve("/kse/Macro/../Other/x.pdf") }, roots)).toBe("deny");
    expect(decidePermission("Read", {}, roots)).toBe("deny");
  });
});

describe("toChatEvents", () => {
  it("maps text chunks to agent_text with the turn id", () => {
    const ev = toChatEvents({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hi" } } as never, "t1");
    expect(ev).toEqual([{ kind: "agent_text", id: "t1", text: "Hi" }]);
  });
  it("maps tool calls and strips the MCP prefix", () => {
    const ev = toChatEvents(
      { sessionUpdate: "tool_call", toolCallId: "c1", title: "mcp__rivendell__board_plot", status: "pending" } as never,
      "t1",
    );
    expect(ev).toEqual([{ kind: "tool", id: "c1", title: "board_plot", status: "pending" }]);
  });
  it("maps tool updates without a title", () => {
    const ev = toChatEvents({ sessionUpdate: "tool_call_update", toolCallId: "c1", status: "completed" } as never, "t1");
    expect(ev).toEqual([{ kind: "tool", id: "c1", title: "", status: "completed" }]);
  });
  it("ignores thoughts and other updates", () => {
    expect(toChatEvents({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "x" } } as never, "t1")).toEqual([]);
    expect(toChatEvents({ sessionUpdate: "usage_update" } as never, "t1")).toEqual([]);
  });
});

describe("buildActionPrompt", () => {
  it("builds the check prompt", () => {
    expect(buildActionPrompt("check", { frameId: "f2", confidence: 3 })).toBe(
      "[CHECK frame=f2 confidence=3/4] I finished. Take a board_snapshot of my task frame and check it.",
    );
  });
  it("builds the other prompts", () => {
    expect(buildActionPrompt("hint", {})).toBe("[HINT] Give me the next hint (one rung up the hint ladder).");
    expect(buildActionPrompt("rephrase", {})).toBe("[REPHRASE] I didn't get it. Explain the same idea differently, more visually.");
    expect(buildActionPrompt("disagree", {})).toBe("[DISAGREE] I think your grading is wrong. Re-check carefully against the reference solution.");
    expect(buildActionPrompt("next", {})).toBe("[NEXT] Move on to the next step of the lesson.");
    expect(buildActionPrompt("similar", {})).toMatch(/^\[SIMILAR\] /);
  });
  it("explains [SIMILAR] and sample tests to the tutor", () => {
    const sys = loadSystemPrompt();
    expect(sys).toContain("`[SIMILAR]`");
    expect(sys).toContain("`[test]`");
  });
  it("works through a test: questions as plan items, the student answers first", () => {
    const p = testPrompt("Exams/Midterm 2024.pdf", "ECON202 Macroeconomics I");
    expect(p).toContain("Exams/Midterm 2024.pdf");
    expect(p).toContain("plan_set");
    expect(p).toContain("one item per question");
    expect(p).toContain("let me answer first");
    expect(p).toContain("[GO]");
  });
  it("asks for the right kind of check: own space, free work on the board, or the last answer in chat", () => {
    expect(buildActionPrompt("check", { frameId: "f4", confidence: 2, space: true })).toBe(
      "[CHECK frame=f4 own-space confidence=2/4] I explained my thinking in my own space. Take a board_snapshot of that frame and judge my reasoning.",
    );
    expect(buildActionPrompt("check", { confidence: 3, work: true })).toBe(
      '[CHECK work confidence=3/4] I wrote my thinking on the board. Take board_snapshot with frameId "work" and judge it.',
    );
    expect(buildActionPrompt("check", { confidence: 1 })).toBe("[CHECK chat confidence=1/4] Judge my last answer in our conversation.");
    expect(answerPrompt("Because MPC < 1, each round adds less.")).toBe("[ANSWER] Because MPC < 1, each round adds less.");
  });
  it("tells the tutor how to continue a saved practice", () => {
    const p = resumePrompt({
      topic: "IS-LM",
      when: "6 Dec",
      transcript: "Tutor: The IS curve slopes down.\nStudent: why?",
      frames: ["IS curve: goods market", "Try it: shift IS"],
      plan: "Plan (30 min, 12 min in):\n1. ✓ [warmup] Warm-up — 5 min\n2. ▶ [explain] IS curve — 10 min",
      course: "Macro KSE",
    });
    expect(p).toContain("continuing");
    expect(p).toContain("6 Dec");
    expect(p).toContain("Student: why?");
    expect(p).toContain("- Try it: shift IS");
    expect(p).toContain("▶ [explain] IS curve");
    expect(p).toContain("Do not redraw");
    expect(p).toContain("materials_list");
    expect(resumePrompt({ topic: "x", when: "y", transcript: "", frames: [] })).toContain("plan_set");
  });
  it("system prompt covers the core rules", () => {
    const p = loadSystemPrompt();
    for (const s of ["[CHECK", "[HINT]", "[ANSWER]", "own-space", "[CHECK work", "My space", "ask_choice", "task_part_done", "[CHOICE]", "[SCREENS two]", "[SLIDE]", "statement", "plan_set", "plan_done", "[TIME]", "board_plot", "board_snapshot", "hint ladder", "English mistakes", "board_slide", "answer key"]) expect(p).toContain(s);
  });
  it("start prompt mentions the linked course", () => {
    expect(startPrompt("IS-LM", "ECON202 Macro")).toContain('course "ECON202 Macro"');
    expect(startPrompt("IS-LM", "ECON202 Macro")).toContain("materials_list");
    expect(startPrompt("IS-LM")).not.toContain("materials_list");
  });
  it("start prompt asks for a plan at the chosen depth, with no time limit", () => {
    const planned = startPrompt("IS-LM, Phillips curve", undefined, { topics: ["IS-LM", "Phillips curve"], depth: "deep" });
    expect(planned).toContain("Depth: deep");
    expect(planned).toContain("no time limit");
    expect(planned).toContain("1. IS-LM");
    expect(planned).toContain("plan_set");
    expect(startPrompt("Elasticity")).toContain("Depth: standard");
    // the plan comes first, so the student can untick parts before the lesson gets going
    const quick = startPrompt("Elasticity");
    expect(quick.indexOf("plan_set")).toBeLessThan(quick.indexOf("quick questions"));
    expect(quick).toContain("untick");
    // the first turn is only the plan; the lesson begins after the student's [GO]
    expect(quick).toContain("[GO]");
    expect(quick).toMatch(/Don't ask questions, draw or teach yet/);
    expect(startPrompt("Elasticity", undefined, undefined, [], "overview")).toContain("Depth: overview");
  });
  it("start prompt points the tutor at each topic's materials when the course check found them", () => {
    const p = startPrompt("IS curve", "Macro KSE", undefined, [{ topic: "IS curve", sources: ["03 Week 1/Lecture 3.pdf", "Seminar 3.pdf"] }]);
    expect(p).toContain("IS curve: 03 Week 1/Lecture 3.pdf; Seminar 3.pdf");
    expect(startPrompt("IS curve", undefined, undefined, [{ topic: "IS curve", sources: ["x.pdf"] }])).not.toContain("x.pdf");
  });
});

describe("library", () => {
  it("slugifies topics", () => {
    expect(slugify("Macro: AD-AS & shifts!")).toBe("macro-ad-as-shifts");
    expect(slugify("Макро")).toMatch(/^[a-z0-9-]+$/);
  });
  it("creates a course folder with agent instructions", () => {
    const root = mkdtempSync(path.join(tmpdir(), "rivendell-"));
    process.env.RIVENDELL_HOME = root;
    const dir = ensureCourse("macro", "Macro");
    expect(dir).toBe(path.join(root, "courses", "macro"));
    for (const f of ["AGENTS.md", "GEMINI.md"]) expect(existsSync(path.join(dir, f))).toBe(true);
    expect(existsSync(path.join(dir, "CLAUDE.md"))).toBe(false); // Claude gets the prompt via _meta.systemPrompt
    expect(readFileSync(path.join(dir, "AGENTS.md"), "utf8")).toContain("[CHECK");
  });
});

describe("AgentSession", () => {
  it("reports an error when the agent cannot start", async () => {
    const s = new AgentSession(
      { id: "claude", command: path.join(tmpdir(), "definitely-not-here.exe"), args: [] },
      { cwd: tmpdir(), mcpUrl: "http://127.0.0.1:1/mcp", systemPrompt: "x" },
    );
    const statuses: string[] = [];
    s.on("status", (st: string) => statuses.push(st));
    await expect(s.start()).rejects.toThrow();
    expect(statuses).toContain("error");
    s.stop();
  });
});
