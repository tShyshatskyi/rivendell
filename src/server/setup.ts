// First start: a short setup in the browser instead of instructions to read. It finds what it can by itself
// (a Google Drive folder, a library made by the other computer, a Claude sign-in), opens the PC's own folder picker,
// and opens Claude's sign-in in a window of its own.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Names Google Drive for desktop gives "My Drive" in the languages a student is likely to use. */
const MY_DRIVE = ["My Drive", "Мій диск", "Мой диск", "Meine Ablage", "Mi unidad", "Mon Drive", "Il mio Drive", "Mój dysk"];

export type Probe = { exists(p: string): boolean; list(p: string): string[]; home: string; platform: NodeJS.Platform };
const realProbe = (): Probe => ({
  exists: existsSync,
  list: (p) => {
    try {
      return readdirSync(p);
    } catch {
      return [];
    }
  },
  home: homedir(),
  platform: process.platform,
});

/** The "My Drive" folders of Google Drive for desktop on this computer (usually one, on G:). */
export function findDriveFolders(p: Probe = realProbe()): string[] {
  const found: string[] = [];
  if (p.platform === "win32") {
    for (const letter of "DEFGHIJKLMNOPQRSTUVWXYZ") for (const name of MY_DRIVE) {
      const dir = `${letter}:\\${name}`;
      if (p.exists(dir)) found.push(dir);
    }
  } else if (p.platform === "darwin") {
    const cloud = path.join(p.home, "Library", "CloudStorage");
    for (const acc of p.list(cloud).filter((n) => n.startsWith("GoogleDrive-")))
      for (const name of MY_DRIVE) if (p.exists(path.join(cloud, acc, name))) found.push(path.join(cloud, acc, name));
  }
  for (const name of MY_DRIVE) {
    const dir = path.join(p.home, "Google Drive", name);
    if (p.exists(dir)) found.push(dir);
  }
  return found;
}

/** A Rivendell library already in Google Drive, made by the other computer: then this one should use the same. */
export function findSharedLibrary(drives: string[], p: Pick<Probe, "exists"> = realProbe()): string | null {
  for (const d of drives) {
    const lib = path.join(d, "Rivendell");
    if (p.exists(path.join(lib, "courses"))) return lib;
  }
  return null;
}

export type FolderLook = { path: string; courses: string[]; pdfs: number; looksRight: boolean; advice?: string };

/** What a materials folder holds: the folders in it are taken as courses. Says plainly when it looks wrong. */
export function lookAtMaterials(dir: string): FolderLook {
  const entries = (() => {
    try {
      return readdirSync(dir).filter((n) => !n.startsWith("."));
    } catch {
      return null;
    }
  })();
  if (!entries) return { path: dir, courses: [], pdfs: 0, looksRight: false, advice: "This folder can't be opened." };
  const isDir = (n: string) => {
    try {
      return statSync(path.join(dir, n)).isDirectory();
    } catch {
      return false;
    }
  };
  const courses = entries.filter(isDir);
  const pdfs = entries.filter((n) => /\.(pdf|pptx?|docx?)$/i.test(n)).length;
  if (courses.length === 0 && pdfs > 0)
    return { path: dir, courses, pdfs, looksRight: false, advice: "This looks like the folder of one course. Choose the folder one level up, the one that holds a folder per course." };
  if (courses.length === 0) return { path: dir, courses, pdfs, looksRight: false, advice: "This folder is empty. Choose the folder that holds a folder per course." };
  return { path: dir, courses: courses.slice(0, 50), pdfs, looksRight: true };
}

/** Opens the PC's own folder picker (Windows) and returns the chosen folder, or null when it was closed. */
export function pickFolder(title: string, start?: string): Promise<string | null> | null {
  if (process.platform !== "win32") return null;
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "pick-folder.ps1");
  return new Promise((resolve) => {
    const ps = spawn("powershell.exe", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", script, "-Title", title, ...(start ? ["-Start", start] : [])], {
      windowsHide: true,
    });
    let out = "";
    ps.stdout.on("data", (d: Buffer) => (out += d.toString("utf8")));
    ps.on("error", () => resolve(null));
    ps.on("close", () => {
      const p = out.trim();
      resolve(p && path.isAbsolute(p) ? p : null);
    });
  });
}

/** Claude Code as it comes with Rivendell: nothing to install separately. */
export function bundledClaude(): string {
  // the SDK the tutor's ACP bridge uses carries the whole Claude Code CLI next to its entry point
  const acp = createRequire(import.meta.url).resolve("@zed-industries/claude-agent-acp/dist/index.js");
  return path.join(path.dirname(createRequire(acp).resolve("@anthropic-ai/claude-agent-sdk")), "cli.js");
}

/**
 * Opens a window running Claude Code, which asks the student to sign in (then they close it). `configDir`: sign in a
 * further account into its own folder (~/.claude-2…), keeping the first one as it is.
 */
export function openClaudeSignIn(configDir?: string): { opened: boolean; command: string } {
  const cli = bundledClaude();
  const command = `${configDir ? `CLAUDE_CONFIG_DIR="${configDir}" ` : ""}node "${cli}"`;
  if (process.platform !== "win32") return { opened: false, command };
  const env = { ...process.env };
  delete env.CLAUDE_CONFIG_DIR;
  if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
  const child = spawn("cmd.exe", ["/c", "start", "Sign in to Claude", "/D", homedir(), process.execPath, cli], { env, detached: true, stdio: "ignore", windowsHide: false });
  child.unref();
  return { opened: true, command };
}

/** The next free folder for one more Claude account: ~/.claude-2, ~/.claude-3… */
export function nextAccountDir(home: string, exists: (p: string) => boolean = existsSync): string {
  for (let n = 2; ; n++) {
    const dir = path.join(home, `.claude-${n}`);
    if (!exists(dir)) return dir;
  }
}
