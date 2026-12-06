import { describe, expect, it } from "vitest";
import { textBox } from "../src/server/mcp/tools";

// Measured widths of the board's handwriting font (Excalifont), per character, as a share of the font size.
const realWidth = (line: string, size: number) => [...line].reduce((w, ch) => w + size * (/[A-ZА-ЯІЇЄҐ]/.test(ch) ? 0.66 : 0.53), 0);

describe("board text fits its frame", () => {
  for (const [name, text] of [
    ["an all-caps heading", "WHY ARE SOME GOODS CHEAPER? SUPPLY, DEMAND AND THE MARKET PRICE"],
    ["a Ukrainian heading", "Чому одні товари дешевші за інші: попит, пропозиція і ринкова ціна"],
    ["an English sentence", "Why are some goods cheaper than others? Because supply meets demand at a lower price."],
  ] as const) {
    it(`wraps ${name} inside the width`, () => {
      const max = 1320;
      const box = textBox(text, 40, max);
      for (const line of box.wrapped.split("\n")) expect(realWidth(line, 40), line).toBeLessThanOrEqual(max);
      expect(box.w).toBeLessThanOrEqual(max);
    });
  }
});
