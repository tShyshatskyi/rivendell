// Plays one of the Ent's animations from a horizontal sprite sheet, with per-frame timing.
import { useEffect, useState } from "react";
import { FRAME, spriteFor } from "./sprites";
import type { Mood } from "./mood";

/** `crop` shows only part of the frame (used for the collapsed head). */
export function EntSprite(props: { mood: Mood; stage: number; crop?: { x: number; y: number; w: number; h: number } }) {
  const anim = spriteFor(props.stage)[props.mood];
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    let i = 0;
    let timer: ReturnType<typeof setTimeout>;
    setFrame(0);
    const step = () => {
      timer = setTimeout(() => {
        i = (i + 1) % anim.durations.length;
        setFrame(i);
        step();
      }, anim.durations[i]);
    };
    step();
    return () => clearTimeout(timer);
  }, [anim]);
  const c = props.crop ?? { x: 0, y: 0, w: FRAME, h: FRAME };
  return (
    <div className="ent-sprite" style={{ width: c.w, height: c.h }} aria-hidden>
      <div
        style={{
          width: FRAME,
          height: FRAME,
          marginLeft: -c.x,
          marginTop: -c.y,
          backgroundImage: `url(${anim.url})`,
          backgroundPosition: `${-frame * FRAME}px 0`,
          backgroundRepeat: "no-repeat",
          imageRendering: "pixelated",
        }}
      />
    </div>
  );
}
