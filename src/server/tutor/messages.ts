// Turns lesson buttons into the tagged messages the tutor prompt defines.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { LessonAction } from "../../shared/protocol";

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

export function startPrompt(topic: string, course?: string): string {
  const base = `Start a lesson on: ${topic}. First ask me 1-2 quick questions about what I already know, then begin.`;
  if (!course) return base;
  return (
    `${base}\n\nThis lesson belongs to my course "${course}". Its materials are linked: call materials_list, ` +
    `find the lecture slides and seminar answer keys for this topic, and teach in the course's notation and order. ` +
    `Show the lecturer's key slides with board_slide where they help.`
  );
}

let cached: string | null = null;
export function loadSystemPrompt(): string {
  cached ??= readFileSync(fileURLToPath(new URL("./system-prompt.md", import.meta.url)), "utf8");
  return cached;
}
