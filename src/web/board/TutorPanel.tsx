// On the tablet: the tutor steps in beside the board when it has something to say, and steps out when the student
// writes. One place for the tutor's words and the task, so the student never has to look at the PC.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Rich, type ChatItem } from "../chat/Chat";
import { EntSprite } from "../ent/EntSprite";
import type { Mood } from "../ent/mood";
import { TaskCard } from "../task/TaskCard";
import type { TaskCard as Card } from "../../shared/protocol";

/** Width of the panel on screen (see .tutor-panel). */
export const PANEL_W = 420;

/** One turn of the tutor: everything it said between two things the student said (several messages stay together). */
export type Turn = { asked?: string; texts: string[] };

/** The lesson as the tutor's turns, oldest first; each with what the student said before it. Empty turns are left out. */
export function tutorTurns(items: readonly ChatItem[]): Turn[] {
  const out: Turn[] = [];
  let cur: Turn = { texts: [] };
  for (const it of items) {
    if (it.kind === "user") {
      if (cur.texts.length) out.push(cur);
      cur = { asked: it.text, texts: [] };
    } else if ((it.kind === "agent" || it.kind === "quick") && it.text.trim()) cur.texts.push(it.text.trim());
  }
  if (cur.texts.length) out.push(cur);
  return out;
}

/** Changes whenever the tutor says something new (a new turn, or more text in the last one). */
export function turnsKey(turns: readonly Turn[]): string | null {
  const last = turns[turns.length - 1];
  return last ? `${turns.length}:${last.texts.join("").length}` : null;
}

/** Whether the panel should open by itself: a new message from the tutor, or a notice to read (the account's limit). */
export function shouldOpen(prev: { msgKey: string | null; waiting: boolean }, now: { msgKey: string | null; waiting: boolean; busy: boolean }): boolean {
  if (now.waiting && !prev.waiting) return true;
  return !now.busy && now.msgKey !== null && now.msgKey !== prev.msgKey;
}

export function TutorPanel(props: {
  /** The side it slides in from (the lesson buttons' side). */
  side: "left" | "right";
  items: readonly ChatItem[];
  busy: boolean;
  mood: Mood;
  stage: number;
  card: Card | null;
  onPick(i: number): void;
  /** Closes the verdict of an answered quick question. */
  onDone?(): void;
  /** A notice above the messages (the account's limit was reached), when there is one. */
  wait: ReactNode;
  onOpenChange?(open: boolean): void;
  /** The lesson buttons, at the bottom of the open panel (on the board's edge when it is closed). */
  footer?: ReactNode;
  /** Ask or answer the tutor from the tablet. */
  onSend?(text: string): void;
}) {
  const turns = tutorTurns(props.items);
  const msg = turnsKey(turns) ? { key: turnsKey(turns)! } : null;
  /** The turn being read: null follows the newest; an older one stays put while new text arrives. */
  const [view, setView] = useState<number | null>(null);
  const shown = view === null ? turns.length - 1 : Math.min(view, turns.length - 1);
  const turn = turns[shown];
  const [draft, setDraft] = useState("");
  const bodyRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(false);
  const seen = useRef<{ msgKey: string | null; waiting: boolean }>({ msgKey: msg?.key ?? null, waiting: !!props.wait });

  useEffect(() => {
    const now = { msgKey: msg?.key ?? null, waiting: !!props.wait, busy: props.busy };
    if (shouldOpen(seen.current, now)) {
      setOpen(true);
      setUnread(false);
      setView(null); // a new turn: show it from its start
      bodyRef.current?.scrollTo({ top: 0 });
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
      {props.wait && <div className="tutor-panel-wait">{props.wait}</div>}
      <div className="tutor-panel-body" ref={bodyRef}>
        {props.card && <TaskCard card={props.card} onPick={props.onPick} onDone={props.card.picked !== undefined ? props.onDone : undefined} />}
        {turn ? (
          <div className="tutor-panel-words">
            {turn.asked && <div className="tutor-panel-asked">You: {turn.asked}</div>}
            {turn.texts.map((t, i) => (
              <Rich key={i} text={t} />
            ))}
          </div>
        ) : props.busy ? null : (
          <p className="tutor-panel-quiet">Nothing from the tutor yet.</p>
        )}
      </div>
      {turns.length > 1 && (
        <div className="tutor-panel-nav">
          <button type="button" disabled={shown <= 0} onClick={() => setView(Math.max(0, shown - 1))} aria-label="What the tutor said before">
            ‹
          </button>
          <span>
            {shown + 1} / {turns.length}
          </span>
          <button type="button" disabled={shown >= turns.length - 1} onClick={() => setView(shown + 1 >= turns.length - 1 ? null : shown + 1)} aria-label="Later">
            ›
          </button>
          {view !== null && (
            <button type="button" className="tutor-panel-latest" onClick={() => setView(null)}>
              Latest
            </button>
          )}
        </div>
      )}
      {props.onSend && (
        <form
          className="tutor-panel-ask"
          onSubmit={(e) => {
            e.preventDefault();
            const t = draft.trim();
            if (!t) return;
            props.onSend!(t);
            setDraft("");
          }}
        >
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask the tutor…" aria-label="Ask the tutor" />
          <button type="submit" disabled={!draft.trim()}>
            Send
          </button>
        </form>
      )}
      {props.footer}
    </aside>
  );
}
