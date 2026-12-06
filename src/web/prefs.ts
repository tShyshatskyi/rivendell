// Small UI preferences kept in localStorage (chat side, collapsed Ent). Storage errors never break the app.
export function readPref<T extends string>(store: Pick<Storage, "getItem">, key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = store.getItem(key);
    return v !== null && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writePref(store: Pick<Storage, "setItem">, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // private mode or full storage: the choice just isn't remembered
  }
}
