// How wide the chat column is: the student drags the border between chat and board.
export const CHAT_DEFAULT = 380;
export const CHAT_MIN = 260;
const KEY = "rivendell.chatWidth";

/** At least CHAT_MIN; at most 60% of the screen, leaving the board 300 px. */
export function clampChatWidth(w: number, viewport: number): number {
  const max = Math.max(CHAT_MIN, Math.min(viewport * 0.6, viewport - 300));
  return Math.round(Math.min(max, Math.max(CHAT_MIN, w)));
}

export function readChatWidth(store: Pick<Storage, "getItem">): number {
  const n = Number(store.getItem(KEY));
  return Number.isFinite(n) && n > 0 ? n : CHAT_DEFAULT;
}

export function writeChatWidth(store: Pick<Storage, "setItem">, w: number): void {
  try {
    store.setItem(KEY, String(Math.round(w)));
  } catch {
    // private mode: the width just isn't remembered
  }
}
