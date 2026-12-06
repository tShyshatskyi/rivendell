import { describe, expect, it } from "vitest";
import { computeStats } from "../src/server/stats";
import type { SessionMeta } from "../src/server/courses";

const s = (started: string, minutes: number, checks = 0, correct = 0): SessionMeta => ({
  id: "x",
  course: "c",
  topic: "t",
  started,
  updated: new Date(Date.parse(started) + minutes * 60_000).toISOString(),
  messages: 1,
  checks,
  correct,
  hasBoard: false,
});

const NOW = new Date("2026-12-06T20:00:00Z"); // a Sunday

describe("home statistics", () => {
  it("counts the day streak up to today, or yesterday if not studied yet today", () => {
    const days = ["2026-12-04T10:00:00Z", "2026-12-05T10:00:00Z", "2026-12-06T10:00:00Z"];
    expect(computeStats(days.map((d) => s(d, 10)), [], NOW, "UTC").streak).toBe(3);
    expect(computeStats(days.slice(0, 2).map((d) => s(d, 10)), [], NOW, "UTC").streak).toBe(2);
    expect(computeStats([s("2026-12-03T10:00:00Z", 10)], [], NOW, "UTC").streak).toBe(0);
  });

  it("sums this week's lessons and minutes, capping a forgotten open lesson at 3 hours", () => {
    const st = computeStats([s("2026-12-06T10:00:00Z", 30), s("2026-12-05T10:00:00Z", 600), s("2026-11-20T10:00:00Z", 50)], [], NOW, "UTC");
    expect(st.lessonsThisWeek).toBe(2);
    expect(st.minutesThisWeek).toBe(30 + 180);
  });

  it("gives the share of correct checks over 30 days, or null without checks", () => {
    expect(computeStats([s("2026-12-01T10:00:00Z", 10, 4, 3), s("2026-10-01T10:00:00Z", 10, 10, 0)], [], NOW, "UTC").correctShare).toBe(0.75);
    expect(computeStats([s("2026-12-01T10:00:00Z", 10)], [], NOW, "UTC").correctShare).toBeNull();
  });

  it("counts flashcards still to repeat", () => {
    const cards = [{ grades: [] }, { grades: ["good"] }, { grades: ["good", "again"] }, { grades: ["hard"] }] as { grades: string[] }[];
    expect(computeStats([], cards, NOW, "UTC")).toMatchObject({ cardsToRepeat: 3, cards: 4 });
  });
});
