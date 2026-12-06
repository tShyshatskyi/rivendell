import { describe, expect, it } from "vitest";
import { latestTutorWords } from "../src/web/board/BoardRail";

describe("the tutor's words on the tablet", () => {
  it("shows the last tutor message, shortened, without markdown", () => {
    const long = "**Good.** " + "The multiplier is one over one minus MPC. ".repeat(6);
    const w = latestTutorWords([{ kind: "agent", id: "1", text: "old" }, { kind: "tool", id: "t", title: "Drawing", status: "done" }, { kind: "agent", id: "2", text: long }])!;
    expect(w.cut).toBe(true);
    expect(w.text.startsWith("Good. The multiplier")).toBe(true);
    expect(w.text.length).toBeLessThanOrEqual(161);
    expect(w.text.endsWith("…")).toBe(true);
  });

  it("shows nothing once the student has spoken, and a quick verdict as it is", () => {
    expect(latestTutorWords([{ kind: "agent", id: "1", text: "Try it" }, { kind: "user", text: "Check my work" }])).toBeNull();
    expect(latestTutorWords([{ kind: "user", text: "Check" }, { kind: "quick", verdict: "correct", text: "Final answer ✓" }])).toEqual({ text: "Final answer ✓", cut: false });
  });
});
