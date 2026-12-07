// The size of the tutor's text (chat, and the tutor's words on the tablet), per device.
import { useEffect, useState } from "react";
import { readPref, writePref } from "./prefs";

export const TEXT_SIZES = ["s", "m", "l", "xl", "xxl"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
const SCALE: Record<TextSize, number> = { s: 0.9, m: 1, l: 1.15, xl: 1.32, xxl: 1.5 };
const KEY = "rivendell.textSize";

/** One step bigger (+1) or smaller (−1), stopping at the ends. */
export function stepSize(size: TextSize, by: 1 | -1): TextSize {
  const i = TEXT_SIZES.indexOf(size) + by;
  return TEXT_SIZES[Math.max(0, Math.min(TEXT_SIZES.length - 1, i))];
}

export function textScale(size: TextSize): number {
  return SCALE[size];
}

const listeners = new Set<(s: TextSize) => void>();
let current: TextSize = typeof localStorage === "undefined" ? "m" : readPref(localStorage, KEY, TEXT_SIZES, "m");
const applyScale = () => document.documentElement.style.setProperty("--text-scale", String(SCALE[current]));
if (typeof document !== "undefined") applyScale();

export function setTextSize(s: TextSize): void {
  current = s;
  writePref(localStorage, KEY, s);
  applyScale();
  listeners.forEach((l) => l(s));
}

/** The current size, kept in step across the components that show a control for it. */
export function useTextSize(): TextSize {
  const [s, set] = useState(current);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  return s;
}

/** A− / A+ buttons. */
export function TextSizeControl() {
  const s = useTextSize();
  return (
    <span className="text-size" role="group" aria-label="Text size">
      <button type="button" onClick={() => setTextSize(stepSize(s, -1))} disabled={s === TEXT_SIZES[0]} title="Smaller text" aria-label="Smaller text">
        A−
      </button>
      <button type="button" onClick={() => setTextSize(stepSize(s, 1))} disabled={s === TEXT_SIZES[TEXT_SIZES.length - 1]} title="Bigger text" aria-label="Bigger text">
        A+
      </button>
    </span>
  );
}
