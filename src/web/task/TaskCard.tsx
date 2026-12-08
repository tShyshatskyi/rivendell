// The task as the PC shows it: the full statement large, the parts with the current one marked, or a question
// answered with a click. On the tablet only a choice question shows (compact), so it can be answered there too.
import { useEffect, useState } from "react";
import type { TaskCard as Card } from "../../shared/protocol";

export const letter = (i: number) => String.fromCharCode(65 + i);

/** The part to work on now: the first one not done (-1 when all are done or there are none). */
export function currentPart(card: Card): number {
  return card.parts ? card.parts.findIndex((p) => !p.done) : -1;
}

/** brief: the statement stands on the board, so the card shows only the title and the parts.
 *  foldable (the chat's card): it can fold to one line with the part to do now, so the messages keep their room;
 *  a task whose statement is on the board starts folded. */
export function TaskCard(props: { card: Card; compact?: boolean; brief?: boolean; foldable?: boolean; onPick(i: number): void; onDone?(): void }) {
  const c = props.card;
  const cur = currentPart(c);
  const [folded, setFolded] = useState(!!(props.foldable && props.brief));
  // a new task starts as the rule says; a part ticked off keeps what the student chose
  useEffect(() => setFolded(!!(props.foldable && props.brief)), [c.title, c.statement, props.foldable, props.brief]);
  if (props.foldable && folded) {
    const now = cur >= 0 ? `${letter(cur).toLowerCase()}) ${c.parts![cur].text}` : c.parts?.length ? "All parts done" : (c.statement ?? "").split("\n")[0];
    return (
      <section className="task-card folded" aria-label="Task">
        <div className="task-head">
          <div className="task-title">{c.title}</div>
          <button type="button" className="task-fold ghost" onClick={() => setFolded(false)} title="Show the whole task">
            Show ▾
          </button>
        </div>
        {now && <div className="task-now">▶ {now}</div>}
      </section>
    );
  }
  return (
    <section className={`task-card${props.compact ? " compact" : ""}${c.choices ? " choice" : ""}`} aria-label="Task">
      {props.foldable ? (
        <div className="task-head">
          <div className="task-title">{c.title}</div>
          <button type="button" className="task-fold ghost" onClick={() => setFolded(true)} title="Fold it to one line, so the chat has room">
            Fold ▴
          </button>
        </div>
      ) : (
        <div className="task-title">{c.title}</div>
      )}
      {c.statement && !props.brief && <p className="task-statement">{c.statement}</p>}
      {c.parts && c.parts.length > 0 && (
        <ol className="task-parts">
          {c.parts.map((p, i) => (
            <li key={i} className={p.done ? "done" : i === cur ? "current" : ""}>
              <span className="task-mark" aria-hidden>
                {p.done ? "✓" : i === cur ? "▶" : letter(i).toLowerCase()}
              </span>
              {p.text}
            </li>
          ))}
        </ol>
      )}
      {c.choices && (
        <div className="task-choices">
          {c.choices.map((t, i) => (
            <button
              key={i}
              type="button"
              className={[c.picked === i ? "picked" : "", c.correct === undefined ? "" : i === c.correct ? "right" : c.picked === i ? "wrong" : ""].join(" ").trim()}
              disabled={c.picked !== undefined}
              onClick={() => props.onPick(i)}
            >
              <b>{letter(i)}</b> {t}
            </button>
          ))}
        </div>
      )}
      {c.choices && c.picked !== undefined && c.correct !== undefined && (
        <div className={`choice-verdict ${c.picked === c.correct ? "right" : "wrong"}`} role="status">
          <b>{c.picked === c.correct ? "✓ Correct" : `✗ Not yet: the answer is ${letter(c.correct)}`}</b>
          {c.why && <p>{c.why}</p>}
          {props.onDone && (
            <button type="button" className="primary" onClick={props.onDone}>
              Next
            </button>
          )}
        </div>
      )}
    </section>
  );
}
