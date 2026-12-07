import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CardDeck } from "../src/server/cards";

describe("CardDeck", () => {
  it("adds cards with ids and skips duplicates", () => {
    const d = new CardDeck();
    const added = d.add([
      { front: "What shifts IS?", back: "G, T, confidence" },
      { front: "What shifts IS?", back: "dup" },
    ]);
    expect(added).toHaveLength(1);
    expect(d.all()[0].id).toMatch(/^c\d+$/);
  });

  it("rotates: least recently shown first, never the same card twice in a row", () => {
    const d = new CardDeck();
    d.add([{ front: "A", back: "a" }, { front: "B", back: "b" }]);
    const first = d.next()!;
    const second = d.next()!;
    expect(second.id).not.toBe(first.id);
    expect(d.next()!.id).toBe(first.id);
  });

  it("returns nothing for an empty deck and repeats a single card only with others absent", () => {
    const d = new CardDeck();
    expect(d.next()).toBeUndefined();
    d.add([{ front: "A", back: "a" }]);
    expect(d.next()!.front).toBe("A");
    expect(d.next()!.front).toBe("A");
  });

  it("puts cards graded 'again' first", () => {
    const d = new CardDeck();
    d.add([{ front: "A", back: "a" }, { front: "B", back: "b" }, { front: "C", back: "c" }]);
    const a = d.next()!;
    const b = d.next()!;
    d.grade(a.id, "good");
    d.grade(b.id, "again");
    d.next(); // C (never shown)
    expect(d.next()!.id).toBe(b.id);
  });

  it("persists cards and grades to a json file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "deck-"));
    const file = path.join(dir, "cards.json");
    const d = new CardDeck(file);
    d.add([{ front: "A", back: "a" }]);
    d.grade(d.all()[0].id, "hard");
    const saved = JSON.parse(readFileSync(file, "utf8"));
    expect(saved.cards[0]).toMatchObject({ front: "A", grades: ["hard"] });
    const reloaded = new CardDeck(file);
    expect(reloaded.all()).toHaveLength(1);
    reloaded.add([{ front: "B", back: "b" }]);
    expect(reloaded.all().map((c) => c.id)).toEqual(["c1", "c2"]);
  });
});

describe("choice cards", () => {
  it("keep their options and the right one; a bad answer index makes a plain card", async () => {
    const { CardDeck } = await import("../src/server/cards");
    const d = new CardDeck();
    const [a, b] = d.add([
      { front: "Elastic demand: a price rise makes revenue…", back: "falls: Q drops by more than P rises", choices: ["rise", "fall", "stay"], answer: 1 },
      { front: "Who pays more of a tax?", back: "the less elastic side", choices: ["buyers", "sellers"], answer: 5 },
    ]);
    expect(a.choices).toEqual(["rise", "fall", "stay"]);
    expect(a.answer).toBe(1);
    expect(b.choices).toBeUndefined();
  });
});
