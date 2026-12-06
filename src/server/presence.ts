// Which computers have Rivendell open on this library right now. With the library in Google Drive, two computers may
// run Rivendell on it; each keeps <library>/hosts/<computer>.json fresh with the lesson it has open. One file per
// computer, so Drive never has two writers for one file.
import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { writeJsonAtomic } from "./fsjson";

export type OpenLesson = { course: string; topic: string; sessionId: string };
/** A practice this computer let go of so the other one can continue it; `updated` is how far its record got. */
export type HandOver = OpenLesson & { updated: string };
export type Host = {
  name: string;
  seen: string;
  lesson: OpenLesson | null;
  /** This computer's Rivendell address for other devices (Tailscale), to open the running lesson there. */
  url?: string;
  handedOver?: HandOver;
  /** Rivendell was closed; the file stays only to show a hand-over. */
  closed?: boolean;
};
export type BeatExtra = { url?: string | null; handedOver?: HandOver | null };

/** A computer that hasn't written for this long is gone (closed, asleep, offline). */
export const FRESH_MS = 3 * 60_000;
export const BEAT_MS = 60_000;
/** How long a hand-over is offered on the other computer. */
export const HANDOVER_MS = 12 * 3600_000;

export class Presence {
  constructor(
    private readonly library: () => string,
    readonly name: string,
  ) {}

  fileName(): string {
    return `${this.name.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 60) || "computer"}.json`;
  }

  private dir = () => path.join(this.library(), "hosts");

  private last: Host | null = null;

  beat(now: number, lesson: OpenLesson | null, extra: BeatExtra = {}): void {
    const h: Host = { name: this.name, seen: new Date(now).toISOString(), lesson };
    if (extra.url) h.url = extra.url;
    if (extra.handedOver) h.handedOver = extra.handedOver;
    this.last = h;
    this.write(h);
  }

  private write(h: Host): void {
    try {
      writeJsonAtomic(path.join(this.dir(), this.fileName()), h);
    } catch {
      // an unwritable library only loses the note
    }
  }

  /** Rivendell closes: the note goes, unless it still offers a hand-over. */
  leave(keepHandOver = false): void {
    if (keepHandOver && this.last?.handedOver) this.write({ ...this.last, lesson: null, closed: true });
    else rmSync(path.join(this.dir(), this.fileName()), { force: true });
  }

  private read(): Host[] {
    let names: string[];
    try {
      names = readdirSync(this.dir());
    } catch {
      return [];
    }
    const out: Host[] = [];
    for (const n of names) {
      if (!n.endsWith(".json") || n === this.fileName()) continue;
      try {
        const h = JSON.parse(readFileSync(path.join(this.dir(), n), "utf8")) as Host;
        if (typeof h.name !== "string" || !Number.isFinite(Date.parse(h.seen))) continue;
        const host: Host = { name: h.name, seen: h.seen, lesson: h.lesson && typeof h.lesson.sessionId === "string" ? h.lesson : null };
        if (typeof h.url === "string" && /^https:\/\//.test(h.url)) host.url = h.url;
        if (h.handedOver && typeof h.handedOver.sessionId === "string" && typeof h.handedOver.course === "string") host.handedOver = h.handedOver;
        if (h.closed) host.closed = true;
        out.push(host);
      } catch {
        // half-synced or foreign file
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Practices other computers handed over recently (even if they have closed since). */
  handOvers(now: number): Host[] {
    return this.read().filter((h) => h.handedOver && now - Date.parse(h.seen) <= HANDOVER_MS);
  }

  /** Other computers with Rivendell open now. */
  others(now: number): Host[] {
    return this.read().filter((h) => !h.closed && now - Date.parse(h.seen) <= FRESH_MS);
  }

  /** The computer that has this practice open, if another one does. */
  busyElsewhere(course: string, sessionId: string, now: number): string | null {
    return this.others(now).find((h) => h.lesson?.course === course && h.lesson.sessionId === sessionId)?.name ?? null;
  }
}
