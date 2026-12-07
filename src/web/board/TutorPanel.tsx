// On the tablet: the tutor steps in beside the board when it has something to say, and steps out when the student
// writes. One place for the tutor's words, the task and the flashcards, so the student never has to look at the PC.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Rich, type ChatItem } from "../chat/Chat";
import { EntSprite } from "../ent/EntSprite";
import type { Mood } from "../ent/mood";
import { TaskCard } from "../task/TaskCard";
import type { TaskCard as Card } from "../../shared/protocol";

/** Width of the panel on screen (see .tutor-panel). */
export const PANEL_W = 420;

/** The tutor's latest message, if the student hasn't spoken since (then there is nothing new to read). */
export function latestTutorMessage(items: readonly ChatItem[]): { key: string; text: string } | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if ((it.kind === "agent" || it.kind === "quick") && it.text.trim()) return { key: `${i}:${it.text.length}`, text: it.text.trim() };
    if (it.kind === "user") return null;
  }
  return null;
}

/** Whether the panel should open by itself: a new message from the tutor, or flashcards to do while it works. */
export function shouldOpen(prev: { msgKey: string | null; waiting: boolean }, now: { msgKey: string | null; waiting: boolean; busy: boolean }): boolean {
  if (now.waiting && !prev.waiting) return true;
  return !now.busy && now.msgKey !== null && now.msgKey !== prev.msgKey;
}

export function TutorPanel(props: {
  /** The side it slides in from (away from the lesson buttons). */
  side: "left" | "right";
  items: readonly ChatItem[];
  busy: boolean;
  mood: Mood;
  stage: number;
  card: Card | null;
  onPick(i: number): void;
  /** Flashcards to do while the tutor works, when there are some. */
  wait: ReactNode;
  onOpenChange?(open: boolean): void;
  /** The lesson buttons, at the bottom of the open panel (on the board's edge when it is closed). */
  footer?: ReactNode;
}) {
  const msg = latestTutorMessage(props.items);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(false);
  const seen = useRef<{ msgKey: string | null; waiting: boolean }>({ msgKey: msg?.key ?? null, waiting: !!props.wait });

  useEffect(() => {
    const now = { msgKey: msg?.key ?? null, waiting: !!props.wait, busy: props.busy };
    if (shouldOpen(seen.current, now)) {
      setOpen(true);
      setUnread(false);
    }
    // a message that arrives while the tutor is still working opens the panel once it is done
    if (!props.busy || now.waiting) seen.current = { msgKey: now.msgKey, waiting: now.waiting };
  }, [msg?.key, props.wait, props.busy]);

  // the pen on the board: the student is writing, so the tutor steps out of the way
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "pen") return;
      const t = e.target as HTMLElement | null;
      if (t?.closest(".tutor-panel")) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [open]);

  useEffect(() => {
    if (!open && msg) setUnread(true);
  }, [msg?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const onOpenChange = useRef(props.onOpenChange);
  onOpenChange.current = props.onOpenChange;
  useEffect(() => onOpenChange.current?.(open), [open]);

  const choice = props.card?.choices && props.card.picked === undefined;

  if (!open) {
    return (
      <button
        type="button"
        className={`tutor-tab ${props.side}${unread || choice ? " unread" : ""}${props.busy ? " busy" : ""}`}
        onClick={() => {
          setOpen(true);
          setUnread(false);
        }}
        title="Show the tutor"
      >
        <EntSprite mood={props.mood} stage={props.stage} crop="head" scale={0.6} />
        <span>{props.busy ? "Thinking…" : "Tutor"}</span>
      </button>
    );
  }
  return (
    <aside className={`tutor-panel ${props.side}`} aria-label="Tutor">
      <header>
        <EntSprite mood={props.mood} stage={props.stage} crop="head" scale={0.7} />
        <b>Lorekeeper</b>
        <span className="tutor-panel-state">{props.busy ? "thinking…" : ""}</span>
        <button type="button" className="tutor-panel-close" onClick={() => setOpen(false)} title="Hide the tutor: more room for the board" aria-label="Hide the tutor">
          ✕
        </button>
      </header>
      <div className="tutor-panel-body">
        {props.card && <TaskCard card={props.card} onPick={props.onPick} />}
        {msg ? <div className="tutor-panel-words"><Rich text={msg.text} /></div> : props.busy ? null : <p className="tutor-panel-quiet">Nothing new from the tutor.</p>}
        {props.wait}
      </div>
      {props.footer}
    </aside>
  );
}
