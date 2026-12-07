// Flashcards the tutor writes during a lesson; shown while the student waits for the agent.
// Phase 4 will schedule them with FSRS; for now: least-recently-shown first, "again" cards first.
import { existsSync, readFileSync } from "node:fs";
import { writeJsonAtomic } from "./fsjson";

export type Grade = "again" | "hard" | "good";
/** A card is recall (front, then back) or, with choices, a quick multiple-choice check: answer is the right option's index. */
export type Card = { id: string; front: string; back: string; created: string; grades: Grade[]; lastShown?: number; choices?: string[]; answer?: number };
export type NewCard = { front: string; back: string; choices?: string[]; answer?: number };

export class CardDeck {
  private cards: Card[] = [];
  private seq = 0;
  private lastId: string | null = null;
  private clock = 0;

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
      const card: Card = { id: `c${++this.seq}`, front, back: c.back.trim(), created: new Date().toISOString(), grades: [], ...(multi ? { choices, answer: c.answer } : {}) };
      this.cards.push(card);
      added.push(card);
    }
    if (added.length) this.save();
    return added;
  }

  next(): Card | undefined {
    if (!this.cards.length) return undefined;
    const pool = this.cards.length > 1 ? this.cards.filter((c) => c.id !== this.lastId) : this.cards;
    const score = (c: Card) => {
      const last = c.grades[c.grades.length - 1];
      const urgent = last === "again" ? 0 : 1; // missed cards come back first
      return [urgent, c.lastShown ?? -1] as const;
    };
    const pick = [...pool].sort((a, b) => {
      const [ua, la] = score(a);
      const [ub, lb] = score(b);
      // never-shown cards (-1) before shown ones, then oldest shown; "again" beats everything already shown
      if (la === -1 || lb === -1) return la - lb;
      return ua - ub || la - lb;
    })[0];
    pick.lastShown = ++this.clock;
    this.lastId = pick.id;
    return pick;
  }

  grade(id: string, g: Grade): void {
    const c = this.cards.find((x) => x.id === id);
    if (!c) return;
    c.grades.push(g);
    this.save();
  }

  private save(): void {
    if (this.file) writeJsonAtomic(this.file, { cards: this.cards });
  }
}
