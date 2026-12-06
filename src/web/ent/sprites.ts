// Sprite sheets of the Ent per stage. Only stage 5 is drawn so far: every stage uses it until its art exists.
import idle from "../../../assets/ent/v5/lk-s5-idle.png";
import think from "../../../assets/ent/v5/lk-s5-think.png";
import joy from "../../../assets/ent/v5/lk-s5-joy.png";
import sleep from "../../../assets/ent/v5/lk-s5-sleep.png";
import meta from "../../../assets/ent/v5/lorekeeper.json";
import type { Mood } from "./mood";

export type Anim = { url: string; durations: number[] };
export const FRAME = meta.frameWidth;

const STAGE5: Record<Mood, Anim> = {
  idle: { url: idle, durations: meta.anims.idle.durations },
  think: { url: think, durations: meta.anims.think.durations },
  joy: { url: joy, durations: meta.anims.joy.durations },
  sleep: { url: sleep, durations: meta.anims.sleep.durations },
};

export function spriteFor(_stage: number): Record<Mood, Anim> {
  return STAGE5;
}

/** How long one play of the joy animation lasts. */
export const JOY_MS = STAGE5.joy.durations.reduce((a, b) => a + b, 0);
