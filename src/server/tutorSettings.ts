// Which model the tutor runs on, kept in <library>/settings.json so it travels with the library.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const DEFAULT_MODEL = "sonnet";

export type ModelInfo = { id: string; name: string; description?: string };
export type TutorSettings = { model: string; knownModels?: ModelInfo[] };

/** Shown before Claude Code has listed its models (the first lesson fills in the real list). */
export const FALLBACK_MODELS: ModelInfo[] = [
  { id: "sonnet", name: "Sonnet", description: "Fast; good for lessons" },
  { id: "opus", name: "Opus", description: "Slower; stronger on hard topics" },
  { id: "haiku", name: "Haiku", description: "Fastest; simpler explanations" },
];

export function isModelId(s: unknown): s is string {
  return typeof s === "string" && /^[A-Za-z0-9][A-Za-z0-9._\-[\]]{0,59}$/.test(s);
}

const fileOf = (root: string) => path.join(root, "settings.json");

function readRaw(root: string): Record<string, unknown> {
  try {
    const raw = JSON.parse(readFileSync(fileOf(root), "utf8"));
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

export function readTutorSettings(root: string): TutorSettings {
  const raw = readRaw(root);
  const model = isModelId(raw.model) ? raw.model : DEFAULT_MODEL;
  const known = Array.isArray(raw.knownModels)
    ? (raw.knownModels as ModelInfo[]).filter((m) => m && isModelId(m.id) && typeof m.name === "string")
    : undefined;
  return known?.length ? { model, knownModels: known } : { model };
}

export function writeTutorSettings(root: string, next: Partial<TutorSettings>): void {
  mkdirSync(root, { recursive: true });
  writeFileSync(fileOf(root), JSON.stringify({ ...readRaw(root), ...next }, null, 2));
}
