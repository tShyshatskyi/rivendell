import { beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Presence } from "../src/server/presence";

let lib: string;
beforeEach(() => {
  lib = mkdtempSync(path.join(tmpdir(), "rv-pres-"));
});

const T = Date.parse("2026-12-07T10:00:00Z");

describe("which other computer has Rivendell open", () => {
  it("each computer writes its own file; others see it while it is fresh", () => {
    const pc = new Presence(() => lib, "PC");
    const yoga = new Presence(() => lib, "YOGA");
    pc.beat(T, { course: "macro", topic: "IS-LM", sessionId: "2026-12-07-1000-abcd" });
    expect(readdirSync(path.join(lib, "hosts"))).toEqual(["PC.json"]);
    expect(yoga.others(T + 60_000)).toEqual([{ name: "PC", seen: new Date(T).toISOString(), lesson: { course: "macro", topic: "IS-LM", sessionId: "2026-12-07-1000-abcd" } }]);
    expect(pc.others(T)).toEqual([]);
    expect(yoga.others(T + 4 * 60_000)).toEqual([]);
  });

  it("a practice open on the other computer is busy; leaving clears it", () => {
    const pc = new Presence(() => lib, "PC");
    const yoga = new Presence(() => lib, "YOGA");
    pc.beat(T, { course: "macro", topic: "IS-LM", sessionId: "s1" });
    expect(yoga.busyElsewhere("macro", "s1", T)).toBe("PC");
    expect(yoga.busyElsewhere("macro", "s2", T)).toBeNull();
    pc.leave();
    expect(yoga.others(T)).toEqual([]);
  });

  it("ignores broken files and odd names", () => {
    const yoga = new Presence(() => lib, "YOGA");
    new Presence(() => lib, "PC").beat(T, null);
    writeFileSync(path.join(lib, "hosts", "BROKEN.json"), "{half");
    expect(yoga.others(T).map((o) => o.name)).toEqual(["PC"]);
    expect(new Presence(() => lib, "my pc/../x").fileName()).toBe("my-pc----x.json");
  });
});

describe("moving a lesson to the other computer", () => {
  it("the computer that hands over says which practice and how far it got; the other sees it with its address", () => {
    const pc = new Presence(() => lib, "PC");
    const yoga = new Presence(() => lib, "YOGA");
    pc.beat(T, null, { url: "https://pc.tail.ts.net", handedOver: { course: "macro", topic: "IS-LM", sessionId: "s1", updated: "2026-12-07T09:59:58.000Z" } });
    const [h] = yoga.others(T + 1000);
    expect(h.url).toBe("https://pc.tail.ts.net");
    expect(h.handedOver).toEqual({ course: "macro", topic: "IS-LM", sessionId: "s1", updated: "2026-12-07T09:59:58.000Z" });
    expect(yoga.busyElsewhere("macro", "s1", T)).toBeNull();
  });

  it("a hand-over is still shown after the computer closes, for a while", () => {
    const pc = new Presence(() => lib, "PC");
    pc.beat(T, null, { handedOver: { course: "macro", topic: "IS-LM", sessionId: "s1", updated: "x" } });
    pc.leave(true);
    const yoga = new Presence(() => lib, "YOGA");
    expect(yoga.handOvers(T + 60 * 60_000).map((h) => h.handedOver?.sessionId)).toEqual(["s1"]);
    expect(yoga.handOvers(T + 13 * 3600_000)).toEqual([]);
    expect(yoga.others(T + 60 * 60_000)).toEqual([]);
  });
});
