// On the tablet (board only): the lesson buttons on the side of the free hand. The tutor's words are in TutorPanel.
import { useState } from "react";
import type { LessonAction } from "../../shared/protocol";

const CONFIDENCE = [
  { n: 1, label: "Guessing" },
  { n: 2, label: "Unsure" },
  { n: 3, label: "Fairly sure" },
  { n: 4, label: "Certain" },
] as const;

export function BoardRail(props: {
  side: "left" | "right";
  /** Inside the tutor's panel (its footer) rather than floating on the board's edge. */
  inline?: boolean;
  onSwitchSide(): void;
  busy: boolean;
  inLesson: boolean;
  onAction(action: LessonAction, confidence?: 1 | 2 | 3 | 4): void;
  onMySpace(): void;
}) {
  const [asking, setAsking] = useState(false);

  return (
    <>
      <nav className={`board-rail ${props.side}${props.inline ? " inline" : ""}`} aria-label="Lesson">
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
            <button type="button" disabled={props.busy || !props.inLesson} onClick={() => props.onAction("similar")} title="A new question like the last one, to try on your own">
              Similar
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
