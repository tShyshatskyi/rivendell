// What the Ent is doing, derived from the lesson: pure functions so they can be tested without a browser.
import type { AgentStatus } from "../../shared/protocol";
import type { ChatItem } from "../chat/Chat";

export type Mood = "idle" | "think" | "joy" | "sleep";

export const SLEEP_AFTER_MS = 5 * 60_000;

export const MOOD_TEXT: Record<Mood, string> = {
  idle: "listening",
  think: "thinking…",
  joy: "well done!",
  sleep: "asleep",
};

export function entMood(s: { status: AgentStatus; joyUntil: number; lastInputAt: number; asleepFromAway: boolean; now: number }): Mood {
  if (s.now < s.joyUntil) return "joy";
  if (s.status === "busy" || s.status === "starting") return "think";
  if (s.asleepFromAway || s.now - s.lastInputAt >= SLEEP_AFTER_MS) return "sleep";
  return "idle";
}

/** The tutor's latest reply, if the student has not written since, starts with the ✓ Correct verdict. */
export function lastReplyIsCorrect(items: ChatItem[]): boolean {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === "user") return false;
    if (it.kind === "agent") return it.text.trim().startsWith("✓ Correct");
  }
  return false;
}

/** Celebrate when a reply has just finished with a correct verdict. A replayed chat never changes busy → ready. */
export function shouldCelebrate(prev: AgentStatus, next: AgentStatus, items: ChatItem[]): boolean {
  return prev === "busy" && next === "ready" && lastReplyIsCorrect(items);
}
