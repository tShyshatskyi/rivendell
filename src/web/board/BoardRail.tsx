// On the tablet (board only): the lesson buttons on the side of the free hand, and the tutor's latest words, so the
// student rarely has to look up at the PC for short things.
import { Rich } from "../chat/Chat";
import { useEffect, useState } from "react";
import type { LessonAction } from "../../shared/protocol";
import type { ChatItem } from "../chat/Chat";

const CONFIDENCE = [
  { n: 1, label: "Guessing" },
  { n: 2, label: "Unsure" },
  { n: 3, label: "Fairly sure" },
  { n: 4, label: "Certain" },
] as const;

/** The tutor's last message, first ~2 lines' worth; long text stays on the PC. */
/** Shortened for the banner: at the end of the last sentence that fits (if it isn't too short), else at a whole word. */
function shorten(plain: string, max: number): { text: string; cut: boolean } {
  if (plain.length <= max) return { text: plain, cut: false };
  const head = plain.slice(0, max + 1);
  let end = -1;
  for (const m of head.matchAll(/[.?!](?=\s)/g)) {
    // "Q2." or "1." is a label, not the end of a sentence
    const word = /\S*$/.exec(head.slice(0, m.index))![0];
    if (!/^[A-Za-z]?\d+$/.test(word)) end = m.index! + 1;
  }
  if (end >= max * 0.5) return { text: `${plain.slice(0, end)} …`, cut: true };
  return { text: `${plain.slice(0, max).replace(/\s\S*$/, "")} …`, cut: true };
}

export function latestTutorWords(items: readonly ChatItem[], max = 200): { text: string; cut: boolean } | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === "quick") return { text: it.text, cut: false };
    if (it.kind === "agent" && it.text.trim()) {
      const plain = it.text.replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();
      return shorten(plain, max);
    }
    if (it.kind === "user") return null; // the student spoke last: nothing new from the tutor yet
  }
  return null;
}

export function BoardRail(props: {
  side: "left" | "right";
  onSwitchSide(): void;
  items: readonly ChatItem[];
  busy: boolean;
  inLesson: boolean;
  onAction(action: LessonAction, confidence?: 1 | 2 | 3 | 4): void;
  onMySpace(): void;
}) {
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  const words = latestTutorWords(props.items);
  const full = open ? [...props.items].reverse().find((i) => i.kind === "agent") : null;
  useEffect(() => setOpen(false), [words?.text]);

  return (
    <>
      {(words || props.busy) && (
        <button type="button" className={`rail-words${open ? " open" : ""}`} onClick={() => setOpen((o) => !o)} title={words?.cut ? "Show the whole message" : undefined}>
          <span className="rail-who">Tutor</span>
          {props.busy && !words ? (
            "is thinking…"
          ) : open && full?.kind === "agent" ? (
            <Rich text={full.text.trim()} />
          ) : (
            <>
              {words?.text}
              {words?.cut && <span className="rail-more">tap for more</span>}
            </>
          )}
        </button>
      )}
      <nav className={`board-rail ${props.side}`} aria-label="Lesson">
        {asking ? (
          <>
            <span className="rail-ask">How sure?</span>
            {CONFIDENCE.map((c) => (
              <button
                key={c.n}
                type="button"
                onClick={() => {
                  setAsking(false);
                  props.onAction("check", c.n);
                }}
              >
                {c.label}
              </button>
            ))}
            <button type="button" className="ghost" onClick={() => setAsking(false)}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" className="primary" disabled={props.busy || !props.inLesson} onClick={() => setAsking(true)}>
              Check
            </button>
            <button type="button" disabled={props.busy || !props.inLesson} onClick={() => props.onAction("hint")}>
              Hint
            </button>
            <button type="button" disabled={!props.inLesson} onClick={props.onMySpace}>
              ✎ My space
            </button>
            <button type="button" disabled={props.busy || !props.inLesson} onClick={() => props.onAction("next")}>
              Next
            </button>
            <button type="button" className="rail-side" onClick={props.onSwitchSide} title="Move these buttons to the other side" aria-label="Move these buttons to the other side">
              ⇄
            </button>
          </>
        )}
      </nav>
    </>
  );
}
