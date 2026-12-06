import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { deviceDir, libraryRoot } from "../src/server/library";
import { materialsRoot } from "../src/server/materials";
import { moveDeviceFiles, readPlace, useLibrary, writePlace } from "../src/server/place";

let base: string;
const saved = { ...process.env };

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), "rv-place-"));
  delete process.env.RIVENDELL_HOME;
  delete process.env.RIVENDELL_MATERIALS;
  process.env.RIVENDELL_DEVICE_DIR = path.join(base, "device");
});
afterEach(() => {
  process.env = { ...saved };
});

describe("where this computer keeps the library", () => {
  it("the device file chooses the library and materials; the environment wins over it", () => {
    writePlace({ library: path.join(base, "drive", "Rivendell"), materials: path.join(base, "drive", "KSE") });
    expect(libraryRoot()).toBe(path.join(base, "drive", "Rivendell"));
    mkdirSync(path.join(base, "drive", "KSE"), { recursive: true });
    expect(materialsRoot()).toBe(path.join(base, "drive", "KSE"));
    process.env.RIVENDELL_HOME = path.join(base, "env");
    expect(libraryRoot()).toBe(path.join(base, "env"));
    expect(readPlace().library).toBe(path.join(base, "drive", "Rivendell"));
  });

  it("device files live outside the library", () => {
    process.env.RIVENDELL_HOME = path.join(base, "lib");
    delete process.env.RIVENDELL_DEVICE_DIR;
    expect(deviceDir().startsWith(path.join(base, "lib") + path.sep)).toBe(false);
  });

  it("moving to an empty folder copies the library there and keeps the old one; paired devices stay behind", () => {
    const old = path.join(base, "old");
    mkdirSync(path.join(old, "courses", "macro", "sessions", "2026-12-06-1200-abcd"), { recursive: true });
    writeFileSync(path.join(old, "courses", "macro", "course.json"), '{"title":"Macro","topics":[]}');
    writeFileSync(path.join(old, "devices.json"), '{"devices":[]}');
    writePlace({ library: old });
    const target = path.join(base, "drive", "Rivendell");
    const r = useLibrary(target);
    expect(r).toEqual({ ok: true, copied: true });
    expect(libraryRoot()).toBe(target);
    expect(existsSync(path.join(target, "courses", "macro", "sessions", "2026-12-06-1200-abcd"))).toBe(true);
    expect(existsSync(path.join(target, "devices.json"))).toBe(false);
    expect(existsSync(path.join(old, "courses", "macro", "course.json"))).toBe(true);
  });

  it("pointing at a folder that already has a library adopts it, copying nothing", () => {
    const here = path.join(base, "here");
    mkdirSync(path.join(here, "courses", "mine"), { recursive: true });
    writePlace({ library: here });
    const drive = path.join(base, "drive");
    mkdirSync(path.join(drive, "courses", "theirs"), { recursive: true });
    expect(useLibrary(drive)).toEqual({ ok: true, copied: false });
    expect(existsSync(path.join(drive, "courses", "mine"))).toBe(false);
  });

  it("refuses a folder with other things in it, and a relative path", () => {
    const busy = path.join(base, "busy");
    mkdirSync(busy);
    writeFileSync(path.join(busy, "notes.txt"), "x");
    expect(useLibrary(busy).ok).toBe(false);
    expect(useLibrary("relative/dir").ok).toBe(false);
  });

  it("an old devices.json in the library moves to this computer once", () => {
    process.env.RIVENDELL_HOME = path.join(base, "lib");
    mkdirSync(process.env.RIVENDELL_HOME, { recursive: true });
    writeFileSync(path.join(process.env.RIVENDELL_HOME, "devices.json"), '{"devices":[{"id":"a"}]}');
    const file = moveDeviceFiles();
    expect(readFileSync(file, "utf8")).toContain('"a"');
    expect(existsSync(path.join(process.env.RIVENDELL_HOME, "devices.json"))).toBe(false);
  });
});
