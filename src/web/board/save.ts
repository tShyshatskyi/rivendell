// Saving the lesson board: only what is on it (no deleted strokes, no pictures nothing shows).
type El = { id: string; type: string; version?: number; isDeleted?: boolean; fileId?: string | null };

export function sceneToSave<E extends El>(elements: readonly E[], files: Record<string, unknown>): { elements: E[]; files: Record<string, unknown> } {
  const live = elements.filter((e) => !e.isDeleted);
  const used = new Set(live.map((e) => e.fileId).filter((f): f is string => !!f));
  return { elements: live, files: Object.fromEntries(Object.entries(files).filter(([id]) => used.has(id))) };
}

/** A cheap fingerprint: Excalidraw bumps an element's version on every change. */
export function sceneVersion(elements: readonly El[]): string {
  let sum = 0;
  for (const e of elements) sum += (e.version ?? 0) * 31 + (e.isDeleted ? 7 : 1);
  return `${elements.length}:${sum}`;
}
