import { describe, expect, it } from "vitest";
import { readDeviceMode } from "../src/web/device";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("what this device is for", () => {
  it("is the whole app until told otherwise; ?board makes it the board and is remembered", () => {
    const s = store();
    expect(readDeviceMode(s, "")).toBe("whole");
    expect(readDeviceMode(s, "?board")).toBe("board");
    expect(readDeviceMode(s, "")).toBe("board");
    expect(readDeviceMode(s, "?board=0")).toBe("whole");
    expect(readDeviceMode(s, "")).toBe("whole");
  });
});
