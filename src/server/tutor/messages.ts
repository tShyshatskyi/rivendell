// Turns lesson buttons into the tagged messages the tutor prompt defines.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Depth, LessonAction, SessionRequest } from "../../shared/protocol";

export function buildActionPrompt(
  a: LessonAction,
  ctx: {
    frameId?: string;
    confidence?: number;
    answer?: string;
    quick?: "correct" | "incorrect" | "unknown";
    /** The frame is the student's own space (My space), not a task. */
    space?: boolean;
    /** No frame: the student wrote somewhere on the board (the region is kept by the server). */
    work?: boolean;
  },
): string {
  const conf = `confidence=${ctx.confidence ?? "?"}/4`;
  switch (a) {
    case "check": {
      if (ctx.space && ctx.frameId)
        return `[CHECK frame=${ctx.frameId} own-space ${conf}] I explained my thinking in my own space. Take a board_snapshot of that frame and judge my reasoning.`;
      if (!ctx.frameId && ctx.work) return `[CHECK work ${conf}] I wrote my thinking on the board. Take board_snapshot with frameId "work" and judge it.`;
      if (!ctx.frameId) return `[CHECK chat ${conf}] Judge my last answer in our conversation.`;
      const ans = ctx.answer ? ` answer="${ctx.answer.replace(/"/g, "'")}"` : "";
      const quick = ctx.quick === "correct" ? " quick=✓" : ctx.quick === "incorrect" ? " quick=✗" : "";
      return `[CHECK frame=${ctx.frameId} ${conf}${ans}${quick}] I finished. Take a board_snapshot of my task frame and check it.`;
    }
    case "hint":
      return "[HINT] Give me the next hint (one rung up the hint ladder).";
    case "rephrase":
      return "[REPHRASE] I didn't get it. Explain the same idea differently, more visually.";
    case "disagree":
      return "[DISAGREE] I think your grading is wrong. Re-check carefully against the reference solution.";
    case "next":
      return "[NEXT] Move on to the next step of the lesson.";
    case "similar":
      return "[SIMILAR] Give me a new question like the one we just did, to try on my own.";
  }
}

/** Text the student marked as their answer: judged like a check. */
export function answerPrompt(text: string): string {
  return `[ANSWER] ${text}`;
}

/** The first message when a saved practice continues: what happened, what is on the board, where the plan stands. */
export function resumePrompt(r: { topic: string; when: string; transcript: string; frames: string[]; plan?: string; course?: string; switched?: boolean }): string {
  const parts = [
    r.switched
      ? `We are in the middle of a lesson on: ${r.topic}. The app has just moved the tutor to another Claude account, so you are a fresh session: here is what happened.`
      : `We are continuing a lesson on: ${r.topic}, which we started on ${r.when} and paused. You are a fresh session: here is what happened.`,
    r.transcript ? `The end of our conversation:\n${r.transcript}` : "",
    r.frames.length
      ? `The board still shows these frames (top to bottom), with my handwriting in them:\n${r.frames.map((t) => `- ${t}`).join("\n")}\nDo not redraw them; new frames go below.`
      : "",
    r.plan
      ? `The session plan is restored:\n${r.plan}\nRebuild it with plan_set if the rest no longer fits.`
      : "There is no plan yet: after your first question, make one with plan_set.",
    r.switched
      ? "Carry on exactly where we stopped, without greeting me again: if my last message has no answer yet, answer it; otherwise go on with the next step. Don't repeat what was already said."
      : "Start with one short question that brings back the last idea, then continue with the next unfinished step.",
    r.course
      ? `This lesson belongs to my course "${r.course}". Its materials are linked: use materials_list and materials_read as before.`
      : "",
  ];
  return parts.filter(Boolean).join("\n\n");
}

/** The first message of a lesson that works through a sample test from the course materials. */
export function testPrompt(file: string, course: string): string {
  return (
    `This lesson works through a sample test from my course "${course}": ${file}. Read it with materials_read ` +
    `(materials_list shows the course's files; if there is an [answers] file for this test, use it as your reference ` +
    `solution and never show it before I have tried).\n` +
    `First make the plan with plan_set: one item per question of the test, in its order (kind "practice"; group very ` +
    `short questions on the same idea), each titled with its number and what it tests, e.g. "Q3 – multiplier with taxes", ` +
    `so I can untick the ones I don't need. In this first turn do only that: call plan_set, then end your turn with one ` +
    `short sentence. My next message begins with [GO].\n` +
    `Then go through the questions one at a time: give me the question exactly as the test has it (a multiple-choice one ` +
    `with ask_choice and the test's own options; a problem as a task frame with its full statement), and let me answer ` +
    `first: no hints, explanation or worked steps before I try. After my answer: the verdict, then why the right answer is ` +
    `right and why each tempting wrong option is wrong, the idea behind it, with a graph or a formula on the board when ` +
    `that makes it clearer. End by asking whether I want a similar question (I press "Similar" for that) or the next one. ` +
    `Tick each question off with plan_done. At the end, write lesson_summary: the topics this test covers, which kinds of ` +
    `question went wrong and what to revise for them.`
  );
}

/** What each depth asks of the tutor. */
export const DEPTH_TEXT: Record<Depth, string> = {
  overview: "Depth: overview. Teach the main ideas and how they connect, with one short practice each; at the end, name what an overview leaves out.",
  standard: "Depth: standard. Cover everything the course expects on this (follow the syllabus and the materials), from a worked example to a problem I solve alone.",
  deep: "Depth: deep. Go through every sub-idea in the materials, with harder problems and edge cases, until I solve them without help.",
};

export function startPrompt(
  topic: string,
  course?: string,
  session?: SessionRequest,
  /** Material paths per topic, found by the course's materials check. */
  topicSources: { topic: string; sources: string[] }[] = [],
  depth: Depth = session?.depth ?? "standard",
): string {
  const how =
    `${DEPTH_TEXT[depth]} There is no time limit: take as long as this depth needs. Never quietly simplify or skip a part ` +
    `of the topic; if something is left out, say so, and record it as not covered in lesson_summary. ` +
    `Parts I untick in the plan are my own choice: leave them out.`;
  const plan = session
    ? `This session covers these topics, in this order:\n` +
      session.topics.map((t, i) => `${i + 1}. ${t}`).join("\n") +
      `\n${how}\nFirst make the session plan with plan_set, so I can untick the parts I don't need (its minutes are rough estimates).`
    : `${how}\nFirst make a session plan with plan_set, so I can untick the parts I don't need (its minutes are rough estimates).`;
  const base =
    `Start a lesson on: ${topic}. ${plan} In this first turn do only that: call plan_set (after looking at the materials, ` +
    `if this lesson has any), then end your turn with one short sentence. Don't ask questions, draw or teach yet: I see the plan in a ` +
    `window, untick what I don't need and press Start. My next message begins with [GO]; then ask me 1-2 quick questions ` +
    `about what I already know, and begin.`;
  if (!course) return base;
  return (
    `${base}\n\nThis lesson belongs to my course "${course}". Its materials are linked: call materials_list, ` +
    `find the lecture slides and seminar answer keys for this topic, and teach in the course's notation and order. ` +
    `Show the lecturer's key slides with board_slide where they help.` +
    (topicSources.length
      ? `\n\nWhere each topic is in the materials (start there):\n` + topicSources.map((t) => `- ${t.topic}: ${t.sources.join("; ")}`).join("\n")
      : "")
  );
}

let cached: string | null = null;
export function loadSystemPrompt(): string {
  cached ??= readFileSync(fileURLToPath(new URL("./system-prompt.md", import.meta.url)), "utf8");
  return cached;
}
