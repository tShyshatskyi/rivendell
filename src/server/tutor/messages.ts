// Turns lesson buttons into the tagged messages the tutor prompt defines.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { LessonAction, SessionRequest } from "../../shared/protocol";

export function buildActionPrompt(
  a: LessonAction,
  ctx: { frameId?: string; confidence?: number; answer?: string; quick?: "correct" | "incorrect" | "unknown" },
): string {
  switch (a) {
    case "check": {
      const ans = ctx.answer ? ` answer="${ctx.answer.replace(/"/g, "'")}"` : "";
      const quick = ctx.quick === "correct" ? " quick=✓" : ctx.quick === "incorrect" ? " quick=✗" : "";
      return `[CHECK frame=${ctx.frameId ?? "latest"} confidence=${ctx.confidence ?? "?"}/4${ans}${quick}] I finished. Take a board_snapshot of my task frame and check it.`;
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
