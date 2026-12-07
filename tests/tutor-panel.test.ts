import { describe, it, expect } from "vitest";
import { shouldOpen, tutorTurns } from "../src/web/board/TutorPanel";
import type { ChatItem } from "../src/web/chat/Chat";

describe("the tutor panel on the tablet", () => {
  it("keeps everything the tutor said in a turn, whole and in order (nothing is skipped)", () => {
    const long = "A long explanation. ".repeat(40);
    const items = [{ kind: "user", text: "hi" }, { kind: "agent", id: "1", text: "First part." }, { kind: "tool", id: "t", title: "Drawing", status: "completed" }, { kind: "agent", id: "2", text: long }] as ChatItem[];
    const t = tutorTurns(items);
    expect(t).toHaveLength(1);
    expect(t[0].asked).toBe("hi");
    expect(t[0].texts).toEqual(["First part.", long.trim()]);
  });
  it("splits the lesson into turns at what the student said, so earlier ones can be read again", () => {
    const t = tutorTurns([{ kind: "agent", id: "1", text: "a" }, { kind: "user", text: "Next" }, { kind: "agent", id: "2", text: "b" }, { kind: "user", text: "?" }] as ChatItem[]);
    expect(t.map((x) => x.texts.join())).toEqual(["a", "b"]);
  });
  it("opens for a new message once the tutor is done, not while it is still writing", () => {
    const prev = { msgKey: "1:10", waiting: false };
    expect(shouldOpen(prev, { msgKey: "2:30", waiting: false, busy: true })).toBe(false);
    expect(shouldOpen(prev, { msgKey: "2:30", waiting: false, busy: false })).toBe(true);
    expect(shouldOpen(prev, { msgKey: "1:10", waiting: false, busy: false })).toBe(false);
  });
  it("opens for flashcards while the tutor works", () => {
    expect(shouldOpen({ msgKey: null, waiting: false }, { msgKey: null, waiting: true, busy: true })).toBe(true);
  });
});
