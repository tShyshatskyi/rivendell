// Where this computer keeps things. The library (courses, practices) can live in a synced folder such as Google Drive
// and be shared by two computers; what belongs to this computer only (paired tablets) stays in ~/.rivendell.
//   ~/.rivendell/device.json   { library?: string, materials?: string, claudeAccount?: string }
//   ~/.rivendell/devices.json  paired devices (token hashes)
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { writeJsonAtomic } from "./fsjson";

/** claudeAccount: the Claude Code config folder the tutor runs on (".claude", ".claude-acc2"…). */
export type Place = { library?: string; materials?: string; claudeAccount?: string; setupDone?: boolean };

/** This computer's own folder. Tests (which set RIVENDELL_HOME) keep it next to their library, never in the real home. */
export function deviceDir(): string {
  if (process.env.RIVENDELL_DEVICE_DIR) return process.env.RIVENDELL_DEVICE_DIR;
  if (process.env.RIVENDELL_HOME) return path.join(path.dirname(process.env.RIVENDELL_HOME), `${path.basename(process.env.RIVENDELL_HOME)}-device`);
  return path.join(homedir(), ".rivendell");
}

const placeFile = () => path.join(deviceDir(), "device.json");

export function readPlace(): Place {
  try {
    const raw = JSON.parse(readFileSync(placeFile(), "utf8")) as Record<string, unknown>;
    const out: Place = {};
    if (typeof raw.library === "string" && path.isAbsolute(raw.library)) out.library = raw.library;
    if (typeof raw.materials === "string" && path.isAbsolute(raw.materials)) out.materials = raw.materials;
    if (typeof raw.claudeAccount === "string" && /^\.claude(-[A-Za-z0-9._-]{1,40})?$/.test(raw.claudeAccount)) out.claudeAccount = raw.claudeAccount;
    if (raw.setupDone === true) out.setupDone = true;
    return out;
  } catch {
    return {};
  }
}

export function writePlace(next: Place): void {
  writeJsonAtomic(placeFile(), { ...readPlace(), ...next });
}

export function currentLibrary(): string {
  return process.env.RIVENDELL_HOME ?? readPlace().library ?? path.join(homedir(), "Rivendell");
}

/** Files of the library that belong to one computer and are never copied along. */
const DEVICE_ONLY = new Set(["devices.json", "hosts"]);

const hasLibrary = (dir: string) => existsSync(path.join(dir, "courses"));

/** File by file: Node's own folder copy fails on Google Drive's virtual drive. */
function copyTree(from: string, to: string): void {
  if (statSync(from).isDirectory()) {
    mkdirSync(to, { recursive: true });
    for (const name of readdirSync(from)) copyTree(path.join(from, name), path.join(to, name));
  } else {
    copyFileSync(from, to);
  }
}

/**
 * Makes `target` this computer's library. An empty (or missing) folder gets a copy of the current library, which
 * stays where it was as a backup; a folder that already holds a library (made by the other computer) is used as is.
 */
export function useLibrary(target: string): { ok: true; copied: boolean } | { ok: false; error: string } {
  if (!path.isAbsolute(target)) return { ok: false, error: "Give the full path of the folder, e.g. G:\\My Drive\\Rivendell." };
  const dest = path.resolve(target);
  const from = path.resolve(currentLibrary());
  if (dest === from) return { ok: true, copied: false };
  if (existsSync(dest) && !statSync(dest).isDirectory()) return { ok: false, error: "That is a file, not a folder." };
  let copied = false;
  if (!hasLibrary(dest)) {
    if (existsSync(dest) && readdirSync(dest).length > 0) return { ok: false, error: "That folder has other things in it. Pick an empty folder, or one with a Rivendell library." };
    if (dest.startsWith(from + path.sep)) return { ok: false, error: "The new folder can't be inside the current library." };
    mkdirSync(dest, { recursive: true });
    if (existsSync(from)) {
      for (const name of readdirSync(from)) {
        if (DEVICE_ONLY.has(name)) continue;
        copyTree(path.join(from, name), path.join(dest, name));
      }
    }
    mkdirSync(path.join(dest, "courses"), { recursive: true });
    copied = true;
  }
  writePlace({ library: dest });
  return { ok: true, copied };
}

/** devices.json used to live in the library; it moves to this computer (once) so another computer never shares it. */
export function moveDeviceFiles(): string {
  const file = path.join(deviceDir(), "devices.json");
  const old = path.join(currentLibrary(), "devices.json");
  if (!existsSync(file) && existsSync(old)) {
    mkdirSync(deviceDir(), { recursive: true });
    try {
      renameSync(old, file);
    } catch {
      copyFileSync(old, file);
    }
  }
  return file;
}
