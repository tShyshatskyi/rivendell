// Practising a topic's flashcards (or a class's, or the whole course's), apart from the lessons:
// one card at a time, missed ones first; a card missed now comes back once at the end.
import { useEffect, useState } from "react";
import { api, type PracticeCard } from "./api";

export type CardGrade = "again" | "hard" | "good";

/** One card: a recall card (show the answer, then say how it went) or a one-tap choice. */
export function FlashCard(props: { card: PracticeCard; onGrade(grade: CardGrade): void }) {
  const c = props.card;
  const [revealed, setRevealed] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    setRevealed(false);
    setPicked(null);
  }, [c.id]);

  if (c.choices && c.answer !== undefined) {
    const right = picked === c.answer;
    return (
      <div className="wait-card">
        <div className="wait-front">{c.front}</div>
        <div className="wait-choices">
          {c.choices.map((o, i) => (
            <button
              key={i}
              type="button"
              disabled={picked !== null}
              className={picked === null ? "" : i === c.answer ? "right" : i === picked ? "wrong" : "dim"}
              onClick={() => setPicked(i)}
            >
              <b>{String.fromCharCode(65 + i)}</b> {o}
            </button>
          ))}
        </div>
        {picked !== null && (
          <>
            <div className={`wait-back ${right ? "right" : "wrong"}`}>
              {right ? "✓ Right. " : "✗ Not quite. "}
              {c.back}
            </div>
            <div className="wait-row">
              <button className="primary" autoFocus onClick={() => props.onGrade(right ? "good" : "again")}>
                Next
              </button>
            </div>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="wait-card">
      <div className="wait-front">{c.front}</div>
      {revealed ? (
        <>
          <div className="wait-back">{c.back}</div>
          <div className="wait-row">
            <button onClick={() => props.onGrade("again")}>Didn't know</button>
            <button onClick={() => props.onGrade("hard")}>Hard</button>
            <button className="primary" onClick={() => props.onGrade("good")}>
              Knew it
            </button>
          </div>
        </>
      ) : (
        <div className="wait-row">
          <button className="primary" autoFocus onClick={() => setRevealed(true)}>
            Show answer
          </button>
        </div>
      )}
    </div>
  );
}

/** The cards of these topics (case aside); all the course's cards when topics is null. */
export function cardsFor(cards: PracticeCard[], topics: string[] | null): PracticeCard[] {
  if (!topics) return cards;
  const want = new Set(topics.map((t) => t.toLowerCase()));
  return cards.filter((c) => c.topic && want.has(c.topic.toLowerCase()));
}

export function CardsPractice(props: { slug: string; title: string; topics: string[] | null; onBack(): void }) {
  const [queue, setQueue] = useState<PracticeCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState({ seen: 0, knew: 0 });
  const [again, setAgain] = useState<Set<string>>(new Set());
  const [round, setRound] = useState(0);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    setQueue(null);
    setDone({ seen: 0, knew: 0 });
    setAgain(new Set());
    api.cards(props.slug).then(
      (r) => {
        const mine = cardsFor(r.cards, props.topics);
        setQueue(mine);
        setTotal(mine.length);
      },
      () => setError("Couldn't load the cards."),
    );
  }, [props.slug, props.topics, round]);

  const grade = (g: CardGrade) => {
    if (!queue?.length) return;
    const [c, ...rest] = queue;
    void api.gradeCard(props.slug, c.id, g).catch(() => setError("Couldn't save that answer."));
    const first = !again.has(c.id);
    setDone((d) => (first ? { seen: d.seen + 1, knew: d.knew + (g === "good" ? 1 : 0) } : d));
    // a card missed for the first time comes back once, at the end
    if (g === "again" && first) {
      setAgain((s) => new Set(s).add(c.id));
      setQueue([...rest, c]);
    } else setQueue(rest);
  };

  return (
    <div className="home">
      <div className="home-inner cards-practice">
        <button type="button" className="back-link" onClick={props.onBack}>
          ← Back to the course
        </button>
        <h2>Cards: {props.title}</h2>
        {error && <p className="error-text">{error}</p>}
        {!queue ? (
          !error && <p className="hint">Loading…</p>
        ) : queue.length === 0 && done.seen === 0 ? (
          <p className="hint">No cards here yet. The tutor makes them during lessons on this topic.</p>
        ) : queue.length === 0 ? (
          <>
            <p className="cards-result">
              Done: {done.seen} {done.seen === 1 ? "card" : "cards"}, you knew {done.knew} straight away.
            </p>
            <div className="wait-row">
              <button type="button" className="primary" onClick={() => setRound((r) => r + 1)}>
                Go through them again
              </button>
              <button type="button" onClick={props.onBack}>
                Back to the course
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="hint">
              {Math.min(done.seen + 1, total)} of {total} · missed cards come first, and a card you miss now comes back at the end
            </p>
            <FlashCard card={queue[0]} onGrade={grade} />
          </>
        )}
      </div>
    </div>
  );
}
