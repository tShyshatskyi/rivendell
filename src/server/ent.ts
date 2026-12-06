// The Ent of a course: its growth stage and when the student last visited, in <workspace>/ent.json.
import { readFileSync } from "node:fs";
import { writeJsonAtomic } from "./fsjson";
import path from "node:path";

export type EntState = { stage: number; lastSeen?: string };

const DAY_MS = 24 * 3600 * 1000;
const fileOf = (dir: string) => path.join(dir, "ent.json");

export function readEnt(dir: string): EntState {
  try {
    const raw = JSON.parse(readFileSync(fileOf(dir), "utf8")) as Partial<EntState>;
    const stage = Number.isInteger(raw.stage) && raw.stage! >= 1 && raw.stage! <= 7 ? raw.stage! : 5;
    return typeof raw.lastSeen === "string" ? { stage, lastSeen: raw.lastSeen } : { stage };
  } catch {
    return { stage: 5 };
  }
}

/** Records a visit now; returns the state and the whole days since the previous visit. */
export function touchEnt(dir: string, now: Date): { state: EntState; awayDays: number } {
  const prev = readEnt(dir);
  const last = prev.lastSeen ? Date.parse(prev.lastSeen) : NaN;
  const awayDays = Number.isFinite(last) ? Math.max(0, Math.floor((now.getTime() - last) / DAY_MS)) : 0;
  const state: EntState = { stage: prev.stage, lastSeen: now.toISOString() };
  try {
    writeJsonAtomic(fileOf(dir), state);
  } catch {
    // an unwritable workspace only loses the visit record
  }
  return { state, awayDays };
}
