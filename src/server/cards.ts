// Flashcards the tutor writes during a lesson, each tagged with its topic. The student practises them
// later from the course page (never during the lesson): missed cards first, then new ones, then the rest.
import { existsSync, readFileSync } from "node:fs";
import { writeJsonAtomic } from "./fsjson";

export type Grade = "again" | "hard" | "good";
/** A card is recall (front, then back) or, with choices, a quick multiple-choice check: answer is the right option's index. */
export type Card = { id: string; front: string; back: string; created: string; grades: Grade[]; lastShown?: number; choices?: string[]; answer?: number; topic?: string };
export type NewCard = { front: string; back: string; choices?: string[]; answer?: number; topic?: string };

export class CardDeck {
  private cards: Card[] = [];
  private seq = 0;

  constructor(private file?: string) {
    if (file && existsSync(file)) {
      try {
        const data = JSON.parse(readFileSync(file, "utf8")) as { cards: Card[] };
        this.cards = data.cards ?? [];
        this.seq = this.cards.reduce((m, c) => Math.max(m, Number(c.id.slice(1)) || 0), 0);
      } catch {
        this.cards = [];
      }
    }
  }

  all(): readonly Card[] {
    return this.cards;
  }

  add(cards: NewCard[]): Card[] {
    const added: Card[] = [];
    for (const c of cards) {
      const front = c.front.trim();
      if (!front || this.cards.some((x) => x.front.toLowerCase() === front.toLowerCase())) continue;
      const choices = c.choices?.map((x) => x.trim()).filter(Boolean);
      const multi = choices && choices.length >= 2 && Number.isInteger(c.answer) && c.answer! >= 0 && c.answer! < choices.length;
      const card: Card = { id: `c${++this.seq}`, front, back: c.back.trim(), created: new Date().toISOString(), grades: [], ...(multi ? { choices, answer: c.answer } : {}), ...(c.topic?.trim() ? { topic: c.topic.trim() } : {}) };
      this.cards.push(card);
      added.push(card);
    }
    if (added.length) this.save();
    return added;
  }

  /** The cards to practise, in order: missed last time first, then never practised, then the rest (oldest practised first). */
  practice(topics?: string[]): Card[] {
    const want = topics?.length ? new Set(topics.map((t) => t.toLowerCase())) : null;
    const pool = want ? this.cards.filter((c) => c.topic && want.has(c.topic.toLowerCase())) : [...this.cards];
    const rank = (c: Card) => (c.grades[c.grades.length - 1] === "again" ? 0 : c.grades.length === 0 ? 1 : c.grades[c.grades.length - 1] === "hard" ? 2 : 3);
    return pool.sort((a, b) => rank(a) - rank(b) || (a.lastShown ?? 0) - (b.lastShown ?? 0));
  }

  /** A topic was renamed: its cards follow it. */
  renameTopic(from: string, to: string): void {
    let n = 0;
    for (const c of this.cards) if (c.topic?.toLowerCase() === from.toLowerCase()) (c.topic = to), n++;
    if (n) this.save();
  }

  grade(id: string, g: Grade): void {
    const c = this.cards.find((x) => x.id === id);
    if (!c) return;
    c.grades.push(g);
    c.lastShown = Date.now();
    this.save();
  }

  private save(): void {
    if (this.file) writeJsonAtomic(this.file, { cards: this.cards });
  }
}
