import { describe, it, expect } from "vitest";
import { compareAnswers } from "../src/server/answer";
import { buildActionPrompt } from "../src/server/tutor/messages";

describe("compareAnswers", () => {
  it.each([
    ["0.5", "1/2", "correct"],
    ["2x+2", "2(x+1)", "correct"],
    ["2*x + 2", "2(x+1)", "correct"],
    ["1,250", "1250", "correct"],
    ["12%", "12", "correct"],
    ["3.1416", "pi", "correct"],
    ["100.4", "100", "correct"], // within 0.5%
    ["101", "100", "incorrect"],
    ["x^2", "2x", "incorrect"],
    ["Y = 400", "400", "correct"],
    ["Y* = 400", "Y = 400", "correct"],
    ["shifts right", "400", "unknown"],
    ["", "400", "unknown"],
    ["400", "the IS curve", "unknown"],
  ])("%s vs %s → %s", (student, expected, verdict) => {
    expect(compareAnswers(student, expected).verdict).toBe(verdict);
  });
});

describe("check prompt with a quick verdict", () => {
  it("carries the typed answer and the quick verdict inside the tag", () => {
    expect(buildActionPrompt("check", { frameId: "f2", confidence: 3, answer: "400", quick: "correct" })).toBe(
      '[CHECK frame=f2 confidence=3/4 answer="400" quick=✓] I finished. Take a board_snapshot of my task frame and check it.',
    );
  });
});
