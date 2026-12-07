import { describe, it, expect } from "vitest";
import { stepSize, textScale } from "../src/web/textSize";

describe("text size", () => {
  it("steps up and down and stops at the ends", () => {
    expect(stepSize("m", 1)).toBe("l");
    expect(stepSize("m", -1)).toBe("s");
    expect(stepSize("s", -1)).toBe("s");
    expect(stepSize("xxl", 1)).toBe("xxl");
  });

  it("grows the text", () => {
    expect(textScale("m")).toBe(1);
    expect(textScale("xxl")).toBeGreaterThan(textScale("l"));
  });
});
