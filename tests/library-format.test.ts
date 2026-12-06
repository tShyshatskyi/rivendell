import { describe, expect, it } from "vitest";
import { durationText, lastStudiedText, practiceDate } from "../src/web/library/format";

const NOW = new Date("2026-12-06T20:00:00");

describe("library wording", () => {
  it("says when a course was last studied", () => {
    expect(lastStudiedText(null, NOW)).toBe("not started yet");
    expect(lastStudiedText(new Date("2026-12-06T09:00:00").toISOString(), NOW)).toBe("studied today");
    expect(lastStudiedText(new Date("2026-12-05T23:00:00").toISOString(), NOW)).toBe("studied yesterday");
    expect(lastStudiedText(new Date("2026-12-01T10:00:00").toISOString(), NOW)).toBe("studied 5 days ago");
  });
  it("gives a practice's length in minutes or hours", () => {
    expect(durationText("2026-12-06T10:00:00Z", "2026-12-06T10:00:20Z")).toBe("under a minute");
    expect(durationText("2026-12-06T10:00:00Z", "2026-12-06T10:34:00Z")).toBe("34 min");
    expect(durationText("2026-12-06T10:00:00Z", "2026-12-06T11:50:00Z")).toBe("1 h 50 min");
  });
  it("dates a practice briefly", () => {
    expect(practiceDate(new Date("2026-12-06T15:30:00").toISOString(), NOW)).toBe("Today, 15:30");
    expect(practiceDate(new Date("2026-12-05T09:05:00").toISOString(), NOW)).toBe("Yesterday, 09:05");
    expect(practiceDate(new Date("2026-11-28T18:00:00").toISOString(), NOW)).toBe("28 Nov, 18:00");
  });
});
