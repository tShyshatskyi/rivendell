import { describe, expect, it } from "vitest";
import { currentPart, letter } from "../src/web/task/TaskCard";

describe("the task card", () => {
  it("marks the first part not done as the current one", () => {
    const parts = (d: boolean[]) => ({ frameId: "f1", title: "t", parts: d.map((done) => ({ text: "x", done })) });
    expect(currentPart(parts([true, false, false]))).toBe(1);
    expect(currentPart(parts([true, true]))).toBe(-1);
    expect(currentPart({ frameId: "f1", title: "t" })).toBe(-1);
    expect(letter(2)).toBe("C");
  });
});
