import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bundledClaude, findDriveFolders, findSharedLibrary, lookAtMaterials, nextAccountDir, type Probe } from "../src/server/setup";

const probe = (dirs: string[], platform: NodeJS.Platform = "win32", home = "C:\\Users\\st"): Probe => ({
  exists: (p) => dirs.includes(p),
  list: (p) => dirs.filter((d) => path.dirname(d) === p).map((d) => path.basename(d)),
  home,
  platform,
});

describe("first-start setup", () => {
  it("finds Google Drive's My Drive, also with a Ukrainian name", () => {
    expect(findDriveFolders(probe(["G:\\Мій диск"]))).toEqual(["G:\\Мій диск"]);
    expect(findDriveFolders(probe(["G:\\My Drive"]))).toEqual(["G:\\My Drive"]);
    expect(findDriveFolders(probe([]))).toEqual([]);
  });

  it("finds a library the other computer already keeps in Google Drive", () => {
    const p = { exists: (x: string) => x === path.join("G:\\My Drive", "Rivendell", "courses") };
    expect(findSharedLibrary(["G:\\My Drive"], p)).toBe(path.join("G:\\My Drive", "Rivendell"));
    expect(findSharedLibrary(["G:\\My Drive"], { exists: () => false })).toBeNull();
  });

  it("checks a materials folder: a folder per course is right; one course's files or an empty folder get advice", () => {
    const root = mkdtempSync(path.join(tmpdir(), "rv-mat-"));
    mkdirSync(path.join(root, "ECON202 Macroeconomics I"));
    mkdirSync(path.join(root, "MATH101 Calculus"));
    const good = lookAtMaterials(root);
    expect(good.looksRight).toBe(true);
    expect(good.courses.sort()).toEqual(["ECON202 Macroeconomics I", "MATH101 Calculus"]);

    const one = mkdtempSync(path.join(tmpdir(), "rv-one-"));
    writeFileSync(path.join(one, "Lecture 1.pdf"), "x");
    expect(lookAtMaterials(one)).toMatchObject({ looksRight: false, advice: expect.stringMatching(/one level up/) });
    expect(lookAtMaterials(mkdtempSync(path.join(tmpdir(), "rv-empty-")))).toMatchObject({ looksRight: false, advice: expect.stringMatching(/empty/) });
  });

  it("signs in a further Claude account into the next free folder", () => {
    const taken = [path.join("H", ".claude-2")];
    expect(nextAccountDir("H", (p) => taken.includes(p))).toBe(path.join("H", ".claude-3"));
  });

  it("Claude Code comes with Rivendell: nothing to install for the sign-in", () => {
    expect(existsSync(bundledClaude())).toBe(true);
  });
});
