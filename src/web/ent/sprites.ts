// Sprite sheets of the Ent for each of its seven growth stages (assets/ent/v6, made by build_stages.py and
// animate_stages.py). Each stage has its own frame size: the Ent grows taller as it grows up.
import meta from "../../../assets/ent/v6/lorekeeper.json";
import type { Mood } from "./mood";

const urls = import.meta.glob("../../../assets/ent/v6/*.png", { eager: true, import: "default", query: "?url" }) as Record<string, string>;
const urlOf = (file: string) => urls[`../../../assets/ent/v6/${file}`];

export type Anim = { url: string; durations: number[] };
export type Box = { x: number; y: number; w: number; h: number };
export type StageSprite = { w: number; h: number; head: Box; anims: Record<Mood, Anim> };

const MOODS: Mood[] = ["idle", "think", "joy", "sleep"];
type StageMeta = { frameWidth: number; frameHeight: number; head: Box; anims: Record<Mood, { file: string; durations: number[] }> };

const STAGES = new Map<number, StageSprite>(
  Object.entries(meta.stages as Record<string, StageMeta>).map(([n, s]) => [
    Number(n),
    {
      w: s.frameWidth,
      h: s.frameHeight,
      head: s.head,
      anims: Object.fromEntries(MOODS.map((m) => [m, { url: urlOf(s.anims[m].file), durations: s.anims[m].durations }])) as Record<Mood, Anim>,
    },
  ]),
);

/** The sprite of a stage (1–7; anything else falls back to the nearest one). */
export function spriteFor(stage: number): StageSprite {
  const n = Math.min(7, Math.max(1, Math.round(stage) || 5));
  return STAGES.get(n)!;
}

/** How long one play of the joy animation lasts (the same timing at every stage). */
export const JOY_MS = spriteFor(5).anims.joy.durations.reduce((a, b) => a + b, 0);
