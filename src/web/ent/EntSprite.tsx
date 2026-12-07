// Plays one of the Ent's animations from a horizontal sprite sheet, with per-frame timing.
import { useEffect, useState } from "react";
import { spriteFor, type Box } from "./sprites";
import type { Mood } from "./mood";

/**
 * `crop`: "head" shows only the head (the collapsed strip). `scale`: drawn smaller (course cards), the same factor at
 * every stage; otherwise the Ent is drawn at its own size. Either way it grows taller with its stage.
 */
export function EntSprite(props: { mood: Mood; stage: number; crop?: "head"; scale?: number }) {
  const sprite = spriteFor(props.stage);
  const anim = sprite.anims[props.mood];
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
  const c: Box = props.crop === "head" ? sprite.head : { x: 0, y: 0, w: sprite.w, h: sprite.h };
  const scale = props.scale ?? 1;
  return (
    <div className="ent-sprite" style={{ width: c.w * scale, height: c.h * scale }} aria-hidden>
      <div style={{ width: c.w, height: c.h, overflow: "hidden", transform: scale < 1 ? `scale(${scale})` : undefined, transformOrigin: "0 0" }}>
        <div
          style={{
            width: sprite.w,
            height: sprite.h,
            marginLeft: -c.x,
            marginTop: -c.y,
            backgroundImage: `url(${anim.url})`,
            backgroundPosition: `${-frame * sprite.w}px 0`,
            backgroundRepeat: "no-repeat",
            imageRendering: "pixelated",
          }}
        />
      </div>
    </div>
  );
}
