import { describe, it, expect } from "vitest";
import { reduceChat, type ChatItem } from "../src/web/chat/Chat";

describe("reduceChat", () => {
  it("appends text chunks of the same turn into one message", () => {
    let s: ChatItem[] = [];
    s = reduceChat(s, { kind: "agent_text", id: "t1", text: "Hel" });
    s = reduceChat(s, { kind: "agent_text", id: "t1", text: "lo" });
    expect(s).toEqual([{ kind: "agent", id: "t1", text: "Hello" }]);
  });
  it("starts a new message after a tool call in the same turn", () => {
    let s: ChatItem[] = [];
    s = reduceChat(s, { kind: "agent_text", id: "t1", text: "A" });
    s = reduceChat(s, { kind: "tool", id: "c1", title: "board_plot", status: "pending" });
    s = reduceChat(s, { kind: "agent_text", id: "t1", text: "B" });
    expect(s.map((i) => i.kind)).toEqual(["agent", "tool", "agent"]);
  });
  it("updates a tool pill in place and keeps its title", () => {
    let s: ChatItem[] = [];
    s = reduceChat(s, { kind: "tool", id: "c1", title: "board_plot", status: "pending" });
    s = reduceChat(s, { kind: "tool", id: "c1", title: "", status: "completed" });
    expect(s).toEqual([{ kind: "tool", id: "c1", title: "board_plot", status: "completed" }]);
  });
});

describe("reduceChat quick verdicts", () => {
  it("adds a quick verdict item", () => {
    const s = reduceChat([], { kind: "quick", verdict: "correct", text: "Final answer ✓" });
    expect(s).toEqual([{ kind: "quick", verdict: "correct", text: "Final answer ✓" }]);
  });
});
