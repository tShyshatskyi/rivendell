import { describe, it, expect } from "vitest";
import { penTouchAction } from "../src/web/board/penTouch";

describe("pen and fingers", () => {
  it("the pen always writes: with the hand tool picked it goes back to the last drawing tool", () => {
    expect(penTouchAction("pen", "hand", "freedraw", false, 0)).toEqual({ kind: "pen", switchTo: "freedraw" });
    expect(penTouchAction("pen", "eraser", "freedraw", true, 0)).toEqual({ kind: "pen", switchTo: null });
    expect(penTouchAction("pen", "selection", "freedraw", true, 0)).toEqual({ kind: "pen", switchTo: null });
  });

  it("once a pen was seen, one finger on a drawing tool moves the board", () => {
    expect(penTouchAction("touch", "freedraw", "freedraw", true, 1)).toEqual({ kind: "pan" });
    expect(penTouchAction("touch", "eraser", "freedraw", true, 1)).toEqual({ kind: "pan" });
  });

  it("two fingers, a finger before any pen, a mouse, and finger tools stay Excalidraw's", () => {
    expect(penTouchAction("touch", "freedraw", "freedraw", true, 2)).toEqual({ kind: "pass" });
    expect(penTouchAction("touch", "freedraw", "freedraw", false, 1)).toEqual({ kind: "pass" });
    expect(penTouchAction("mouse", "freedraw", "freedraw", true, 0)).toEqual({ kind: "pass" });
    expect(penTouchAction("touch", "selection", "freedraw", true, 1)).toEqual({ kind: "pass" });
    expect(penTouchAction("touch", "hand", "freedraw", true, 1)).toEqual({ kind: "pass" });
  });
});
