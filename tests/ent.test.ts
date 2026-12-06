import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readEnt, touchEnt } from "../src/server/ent";

const dir = () => mkdtempSync(path.join(tmpdir(), "rv-ent-"));
const DAY = 24 * 3600 * 1000;

describe("ent state", () => {
  it("defaults to stage 5 without a file", () => {
    expect(readEnt(dir())).toEqual({ stage: 5 });
  });

  it("defaults to stage 5 with a corrupt file", () => {
    const d = dir();
    writeFileSync(path.join(d, "ent.json"), "{nope");
    expect(readEnt(d)).toEqual({ stage: 5 });
  });

  it("records visits and counts days away, keeping the stage", () => {
    const d = dir();
    writeFileSync(path.join(d, "ent.json"), JSON.stringify({ stage: 4 }));
    const t0 = new Date("2026-12-01T10:00:00Z");
    const first = touchEnt(d, t0);
    expect(first.awayDays).toBe(0);
    expect(JSON.parse(readFileSync(path.join(d, "ent.json"), "utf8")).lastSeen).toBe(t0.toISOString());
    const second = touchEnt(d, new Date(t0.getTime() + 3 * DAY + 3600_000));
    expect(second.awayDays).toBe(3);
    expect(second.state.stage).toBe(4);
  });
});
