import { describe, expect, it } from "vitest";
import { readPref, writePref } from "../src/web/prefs";

const store = (v: string | null) => ({ getItem: () => v, setItem: () => {} });
const broken = {
  getItem: () => {
    throw new Error("denied");
  },
  setItem: () => {
    throw new Error("denied");
  },
};

describe("prefs", () => {
  it("returns an allowed stored value", () => {
    expect(readPref(store("right"), "k", ["left", "right"] as const, "left")).toBe("right");
  });
  it("falls back on an unknown or missing value", () => {
    expect(readPref(store("up"), "k", ["left", "right"] as const, "left")).toBe("left");
    expect(readPref(store(null), "k", ["left", "right"] as const, "left")).toBe("left");
  });
  it("survives a storage that throws", () => {
    expect(readPref(broken, "k", ["left", "right"] as const, "left")).toBe("left");
    expect(() => writePref(broken, "k", "right")).not.toThrow();
  });
});
