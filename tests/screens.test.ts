import { describe, expect, it } from "vitest";
import { Screens } from "../src/server/screens";

function setup() {
  const log: string[] = [];
  const s = new Screens<string>({
    role: (c, r) => log.push(`${c}:${r}`),
    kick: (c, by) => log.push(`kick ${c} by ${by}`),
  });
  return { s, log };
}

describe("which screen does what", () => {
  it("one screen is the whole app", () => {
    const { s, log } = setup();
    s.join("pc", false, "PC");
    expect(log).toEqual(["pc:full"]);
    expect(s.holder()).toBe("pc");
    expect(s.desk()).toBeNull();
  });

  it("a board joining makes the PC the desk; the board edits", () => {
    const { s, log } = setup();
    s.join("pc", false, "PC");
    s.join("yoga", true, "Yoga");
    expect(log).toEqual(["pc:full", "pc:desk", "yoga:board"]);
    expect(s.holder()).toBe("yoga");
    expect(s.desk()).toBe("pc");
  });

  it("the board leaving gives the board back to the PC", () => {
    const { s, log } = setup();
    s.join("pc", false, "PC");
    s.join("yoga", true, "Yoga");
    s.leave("yoga");
    expect(log.at(-1)).toBe("pc:full");
    expect(s.holder()).toBe("pc");
    expect(s.desk()).toBeNull();
  });

  it("a second board replaces the first; a new PC tab replaces the old one and stays the desk", () => {
    const { s, log } = setup();
    s.join("pc", false, "PC");
    s.join("yoga", true, "Yoga");
    s.join("ipad", true, "iPad");
    s.join("pc2", false, "Laptop");
    expect(log.slice(3)).toEqual(["kick yoga by iPad", "ipad:board", "kick pc by Laptop", "pc2:desk"]);
    s.leave("yoga"); // already gone: changes nothing
    s.leave("pc");
    expect(s.holder()).toBe("ipad");
    expect(s.desk()).toBe("pc2");
  });

  it("a board alone edits; the PC leaving keeps it", () => {
    const { s } = setup();
    s.join("yoga", true, "Yoga");
    expect(s.holder()).toBe("yoga");
    s.join("pc", false, "PC");
    s.leave("pc");
    expect(s.holder()).toBe("yoga");
    expect(s.all()).toEqual(["yoga"]);
  });
});
