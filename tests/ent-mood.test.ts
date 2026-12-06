import { describe, expect, it } from "vitest";
import { entMood, lastReplyIsCorrect, shouldCelebrate } from "../src/web/ent/mood";
import type { ChatItem } from "../src/web/chat/Chat";

const MIN = 60_000;
const base = { status: "ready" as const, joyUntil: 0, lastInputAt: 0, asleepFromAway: false, now: 0 };

describe("entMood", () => {
  it("joy wins over thinking", () => {
    expect(entMood({ ...base, status: "busy", joyUntil: 100, now: 50 })).toBe("joy");
  });
  it("thinks while the tutor works even if the student is quiet", () => {
    expect(entMood({ ...base, status: "busy", now: 6 * MIN })).toBe("think");
    expect(entMood({ ...base, status: "starting", now: 1 })).toBe("think");
  });
  it("sleeps after exactly 5 quiet minutes", () => {
    expect(entMood({ ...base, now: 5 * MIN })).toBe("sleep");
    expect(entMood({ ...base, now: 4 * MIN })).toBe("idle");
  });
  it("sleeps after a long absence until woken", () => {
    expect(entMood({ ...base, asleepFromAway: true, now: 1 })).toBe("sleep");
  });
});

const user = (text: string): ChatItem => ({ kind: "user", text });
const agent = (text: string, id = "a"): ChatItem => ({ kind: "agent", id, text });

describe("celebration", () => {
  it("sees a correct verdict in the last reply", () => {
    expect(lastReplyIsCorrect([user("check"), agent("  ✓ Correct — nice.")])).toBe(true);
  });
  it("ignores a correct reply the student has already answered", () => {
    expect(lastReplyIsCorrect([agent("✓ Correct"), user("thanks")])).toBe(false);
  });
  it("ignores partly correct", () => {
    expect(lastReplyIsCorrect([user("check"), agent("◐ Partly correct")])).toBe(false);
  });
  it("celebrates only when a reply finishes, not on a replayed chat", () => {
    const items = [user("check"), agent("✓ Correct")];
    expect(shouldCelebrate("ready", "ready", items)).toBe(false);
    expect(shouldCelebrate("busy", "ready", items)).toBe(true);
  });
});
