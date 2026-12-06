// The Ent above the chat: the tutor's face. Click to collapse it to a small head.
import { EntSprite } from "./EntSprite";
import { MOOD_TEXT, type Mood } from "./mood";

const HEAD = { x: 28, y: 22, w: 40, h: 34 };

export function EntStrip(props: { mood: Mood; stage: number; awayDays: number; asleepFromAway: boolean; collapsed: boolean; onToggle(): void }) {
  const status =
    props.mood === "sleep" && props.asleepFromAway && props.awayDays >= 2 ? `asleep — you were away ${props.awayDays} days` : MOOD_TEXT[props.mood];
  return (
    <button
      type="button"
      className={`ent-strip ${props.collapsed ? "collapsed" : ""} mood-${props.mood}`}
      onClick={props.onToggle}
      title={props.collapsed ? "Show the Ent" : "Make the Ent smaller"}
    >
      <EntSprite mood={props.mood} stage={props.stage} crop={props.collapsed ? HEAD : undefined} />
      <span className="ent-text">
        <span className="ent-name">Lorekeeper</span>
        <span className="ent-status">{status}</span>
      </span>
    </button>
  );
}
