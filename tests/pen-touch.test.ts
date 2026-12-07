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

import { pinchView } from "../src/web/board/penTouch";

describe("two fingers zoom in pen mode", () => {
  const start = { zoom: 1, scrollX: 0, scrollY: 0, center: [500, 400] as [number, number], dist: 100 };
  it("spreading the fingers to twice the distance doubles the zoom", () => {
    expect(pinchView(start, { center: [500, 400], dist: 200 }, { left: 0, top: 0 }).zoom).toBeCloseTo(2);
  });
  it("the board point under the fingers stays under them", () => {
    const v = pinchView(start, { center: [600, 450], dist: 150 }, { left: 0, top: 0 });
    // board point under the start center was (500, 400); it is now under (600, 450)
    expect((500 + v.scrollX) * v.zoom).toBeCloseTo(600);
    expect((400 + v.scrollY) * v.zoom).toBeCloseTo(450);
  });
  it("stays within sensible zoom limits", () => {
    expect(pinchView(start, { center: [500, 400], dist: 5000 }, { left: 0, top: 0 }).zoom).toBeLessThanOrEqual(5);
    expect(pinchView(start, { center: [500, 400], dist: 1 }, { left: 0, top: 0 }).zoom).toBeGreaterThanOrEqual(0.1);
  });
});
