import { describe, expect, it } from "vitest";
import { CHAT_DEFAULT, clampChatWidth, readChatWidth } from "../src/web/chatWidth";

describe("chat width", () => {
  it("keeps the chat between a usable minimum and 60% of the screen", () => {
    expect(clampChatWidth(100, 1400)).toBe(260);
    expect(clampChatWidth(500, 1400)).toBe(500);
    expect(clampChatWidth(1200, 1400)).toBe(840);
    expect(clampChatWidth(500, 600)).toBe(300);
  });
  it("leaves the board at least 300 px on a narrow screen", () => {
    expect(clampChatWidth(400, 560)).toBe(260);
  });
  it("reads a saved width, ignoring junk", () => {
    const store = (v: string | null) => ({ getItem: () => v });
    expect(readChatWidth(store("520"))).toBe(520);
    expect(readChatWidth(store("abc"))).toBe(CHAT_DEFAULT);
    expect(readChatWidth(store(null))).toBe(CHAT_DEFAULT);
  });
});
