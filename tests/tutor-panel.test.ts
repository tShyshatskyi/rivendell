import { describe, it, expect } from "vitest";
import { latestTutorMessage, shouldOpen } from "../src/web/board/TutorPanel";
import type { ChatItem } from "../src/web/chat/Chat";

describe("the tutor panel on the tablet", () => {
  it("shows the tutor's latest message, whole", () => {
    const long = "A long explanation. ".repeat(40);
    const items = [{ kind: "user", text: "hi" }, { kind: "agent", text: long }] as ChatItem[];
    expect(latestTutorMessage(items)!.text).toBe(long.trim());
  });
  it("has nothing new once the student spoke", () => {
    expect(latestTutorMessage([{ kind: "agent", text: "x" }, { kind: "user", text: "y" }] as ChatItem[])).toBeNull();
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
