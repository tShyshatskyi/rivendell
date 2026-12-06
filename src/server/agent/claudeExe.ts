// The student's installed Claude Code. The ACP adapter bundles an older one whose "sonnet" is an older model;
// running the installed one keeps the tutor on current models and the student's own updates.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

type Probe = { env: NodeJS.ProcessEnv; exists(p: string): boolean; home: string; platform: NodeJS.Platform };

export function findClaudeExecutable(p: Probe = { env: process.env, exists: existsSync, home: homedir(), platform: process.platform }): string | null {
  const explicit = p.env.RIVENDELL_CLAUDE_EXE?.trim();
  if (explicit) return explicit === "bundled" ? null : explicit;
  const exe = p.platform === "win32" ? "claude.exe" : "claude";
  const candidates = [path.join(p.home, ".local", "bin", exe), path.join(p.home, ".claude", "local", exe)];
  if (p.platform === "win32" && p.env.APPDATA) candidates.push(path.join(p.env.APPDATA, "npm", "node_modules", "@anthropic-ai", "claude-code", "bin", exe));
  else candidates.push("/usr/local/lib/node_modules/@anthropic-ai/claude-code/bin/claude", "/opt/homebrew/lib/node_modules/@anthropic-ai/claude-code/bin/claude");
  return candidates.find((c) => p.exists(c)) ?? null;
}
