// The task as the PC shows it: the full statement large, the parts with the current one marked, or a question
// answered with a click. On the tablet only a choice question shows (compact), so it can be answered there too.
import type { TaskCard as Card } from "../../shared/protocol";

export const letter = (i: number) => String.fromCharCode(65 + i);

/** The part to work on now: the first one not done (-1 when all are done or there are none). */
export function currentPart(card: Card): number {
  return card.parts ? card.parts.findIndex((p) => !p.done) : -1;
}

/** brief: the statement stands on the board, so the card shows only the title and the parts. */
export function TaskCard(props: { card: Card; compact?: boolean; brief?: boolean; onPick(i: number): void }) {
  const c = props.card;
  const cur = currentPart(c);
  return (
    <section className={`task-card${props.compact ? " compact" : ""}${c.choices ? " choice" : ""}`} aria-label="Task">
      <div className="task-title">{c.title}</div>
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
              className={c.picked === i ? "picked" : ""}
              disabled={c.picked !== undefined}
              onClick={() => props.onPick(i)}
            >
              <b>{letter(i)}</b> {t}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
