// The few numbers on Home, computed from the saved sessions and flashcards.
import { activeMs, type SessionMeta } from "./courses";

export type HomeStats = {
  streak: number;
  lessonsThisWeek: number;
  minutesThisWeek: number;
  /** Correct checks / checks over the last 30 days; null when nothing was checked. */
  correctShare: number | null;
  cards: number;
  cardsToRepeat: number;
};

const DAY = 86_400_000;
const SESSION_CAP_MIN = 180;

/** Calendar day (YYYY-MM-DD) of a moment in a time zone. */
function dayKey(t: number, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

/** Days since Monday (0 = Monday) in a time zone. */
function weekday(t: number, timeZone?: string): number {
  const w = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(t);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(w);
}

export function computeStats(sessions: SessionMeta[], cards: { grades: string[] }[], now: Date, timeZone?: string): HomeStats {
  const t = now.getTime();
  // a practice continued on a later day counts for that day too
  const days = new Set(sessions.flatMap((s) => [dayKey(Date.parse(s.started), timeZone), dayKey(Date.parse(s.updated), timeZone)]));
  // a streak still counts in the morning, before today's lesson
  let cursor = days.has(dayKey(t, timeZone)) ? t : t - DAY;
  let streak = 0;
  while (days.has(dayKey(cursor, timeZone))) {
    streak++;
    cursor -= DAY;
  }

  const weekStart = dayKey(t - weekday(t, timeZone) * DAY, timeZone);
  const thisWeek = sessions.filter((s) => dayKey(Date.parse(s.started), timeZone) >= weekStart);
  const minutes = thisWeek.reduce((m, s) => m + Math.min(SESSION_CAP_MIN, activeMs(s) / 60_000), 0);

  const recent = sessions.filter((s) => t - Date.parse(s.started) <= 30 * DAY);
  const checks = recent.reduce((n, s) => n + s.checks, 0);
  const correct = recent.reduce((n, s) => n + s.correct, 0);

  return {
    streak,
    lessonsThisWeek: thisWeek.length,
    minutesThisWeek: Math.round(minutes),
    correctShare: checks ? correct / checks : null,
    cards: cards.length,
    cardsToRepeat: cards.filter((c) => c.grades[c.grades.length - 1] !== "good").length,
  };
}
