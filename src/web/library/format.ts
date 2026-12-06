// Short, friendly wording for the library screens.
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b) - startOfDay(a)) / 86_400_000);
const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export function lastStudiedText(iso: string | null, now = new Date()): string {
  if (!iso) return "not started yet";
  const n = daysBetween(new Date(iso), now);
  return n <= 0 ? "studied today" : n === 1 ? "studied yesterday" : `studied ${n} days ago`;
}

export function durationText(startIso: string, endIso: string, pausedMs = 0): string {
  const min = Math.round((Date.parse(endIso) - Date.parse(startIso) - pausedMs) / 60_000);
  if (min < 1) return "under a minute";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

export function practiceDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const n = daysBetween(d, now);
  if (n === 0) return `Today, ${hm(d)}`;
  if (n === 1) return `Yesterday, ${hm(d)}`;
  return `${d.getDate()} ${d.toLocaleString("en-GB", { month: "short" })}, ${hm(d)}`;
}
