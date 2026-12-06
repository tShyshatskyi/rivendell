import { describe, expect, it } from "vitest";
import { findClaudeExecutable } from "../src/server/agent/claudeExe";

const env = (o: Record<string, string>) => o as NodeJS.ProcessEnv;
const norm = (p: string | null) => p?.replace(/\\/g, "/") ?? null;

describe("finding the student's installed Claude Code", () => {
  it("prefers an explicit path", () => {
    expect(findClaudeExecutable({ env: env({ RIVENDELL_CLAUDE_EXE: "D:/c/claude.exe" }), exists: () => true, home: "H", platform: "win32" })).toBe("D:/c/claude.exe");
  });
  it("finds the native installer's binary", () => {
    const got = findClaudeExecutable({ env: env({}), exists: (p) => norm(p) === "H/.local/bin/claude.exe", home: "H", platform: "win32" });
    expect(norm(got)).toBe("H/.local/bin/claude.exe");
  });
  it("finds the npm-installed binary behind the claude.cmd shim", () => {
    const exe = "A/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe";
    const got = findClaudeExecutable({ env: env({ APPDATA: "A" }), exists: (p) => norm(p) === exe, home: "H", platform: "win32" });
    expect(norm(got)).toBe(exe);
  });
  it("returns null when none is installed (the bundled one is used)", () => {
    expect(findClaudeExecutable({ env: env({ APPDATA: "A" }), exists: () => false, home: "H", platform: "win32" })).toBeNull();
  });
  it("can be turned off", () => {
    expect(findClaudeExecutable({ env: env({ RIVENDELL_CLAUDE_EXE: "bundled" }), exists: () => true, home: "H", platform: "win32" })).toBeNull();
  });
});
