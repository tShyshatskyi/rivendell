// Turns lesson buttons into the tagged messages the tutor prompt defines.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { LessonAction, SessionRequest } from "../../shared/protocol";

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
  }
}

/** Text the student marked as their answer: judged like a check. */
export function answerPrompt(text: string): string {
  return `[ANSWER] ${text}`;
}

/** The first message when a saved practice continues: what happened, what is on the board, where the plan stands. */
export function resumePrompt(r: { topic: string; when: string; transcript: string; frames: string[]; plan?: string; course?: string }): string {
  const parts = [
    `We are continuing a lesson on: ${r.topic}, which we started on ${r.when} and paused. You are a fresh session: here is what happened.`,
    r.transcript ? `The end of our conversation:\n${r.transcript}` : "",
    r.frames.length
      ? `The board still shows these frames (top to bottom), with my handwriting in them:\n${r.frames.map((t) => `- ${t}`).join("\n")}\nDo not redraw them; new frames go below.`
      : "",
    r.plan
      ? `The session plan is restored:\n${r.plan}\nRebuild it with plan_set if the rest no longer fits.`
      : "There is no plan yet: after your first question, make one with plan_set for about 30 minutes.",
    "Start with one short question that brings back the last idea, then continue with the next unfinished step.",
    r.course
      ? `This lesson belongs to my course "${r.course}". Its materials are linked: use materials_list and materials_read as before.`
      : "",
  ];
  return parts.filter(Boolean).join("\n\n");
}

export function startPrompt(
  topic: string,
  course?: string,
  session?: SessionRequest,
  /** Material paths per topic, found by the course's materials check. */
  topicSources: { topic: string; sources: string[] }[] = [],
): string {
  const plan = session
    ? `This is a planned ${session.minutes} minutes session on these topics, in this order:\n` +
      session.topics.map((t, i) => `${i + 1}. ${t}`).join("\n") +
      `\nAfter my answers, make the session plan with plan_set for ${session.minutes} minutes (fit the topics in; say so if they don't fit).`
    : `After my answers, make a short session plan with plan_set for about 30 minutes.`;
  const base = `Start a lesson on: ${topic}. First ask me 1-2 quick questions about what I already know. ${plan} Then begin.`;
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
