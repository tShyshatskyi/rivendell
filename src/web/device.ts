// What this device is for: the whole app, or only the board (a tablet with a pen next to the PC).
// Remembered on the device; opening the page with ?board (or ?board=0) sets it.
import { readPref, writePref } from "./prefs";

export type DeviceMode = "whole" | "board";
const KEY = "rivendell.device";

export function readDeviceMode(store: Pick<Storage, "getItem" | "setItem">, search: string): DeviceMode {
  const q = new URLSearchParams(search);
  if (q.has("board")) {
    const mode: DeviceMode = q.get("board") === "0" ? "whole" : "board";
    writePref(store, KEY, mode);
    return mode;
  }
  return readPref(store, KEY, ["whole", "board"] as const, "whole");
}

export function writeDeviceMode(store: Pick<Storage, "setItem">, mode: DeviceMode): void {
  writePref(store, KEY, mode);
}
