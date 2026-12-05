// A 10-20 second learning activity shown while the tutor is working:
// right after Check: "where is my mistake most likely?"; otherwise a flashcard from this lesson.
import { useEffect, useState } from "react";

export type Flashcard = { id: string; front: string; back: string };

export function WaitCard(props: {
  mode: "guess" | "card";
  card: Flashcard | null;
  busy: boolean;
  onGuess(text: string): void;
  onGrade(id: string, grade: "again" | "hard" | "good"): void;
  onClose(): void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [guess, setGuess] = useState("");
  useEffect(() => setRevealed(false), [props.card?.id]);

  if (props.mode === "guess") {
    return (
      <div className="wait-card">
        <div className="wait-kicker">While the tutor checks</div>
        <div className="wait-front">Where do you think your mistake is most likely, if there is one?</div>
        <form
          className="wait-row"
          onSubmit={(e) => {
            e.preventDefault();
            props.onGuess(guess.trim() || "I think it's all correct");
          }}
        >
          <input autoFocus value={guess} onChange={(e) => setGuess(e.target.value)} placeholder="e.g. the sign in step 2" />
          <button type="submit">Save</button>
          <button type="button" className="ghost" onClick={props.onClose}>
            Skip
          </button>
        </form>
      </div>
    );
  }

  if (!props.card) return null;
  return (
    <div className="wait-card">
      <div className="wait-kicker">Quick recall{props.busy ? " while you wait" : ""}</div>
      <div className="wait-front">{props.card.front}</div>
      {revealed ? (
        <>
          <div className="wait-back">{props.card.back}</div>
          <div className="wait-row">
            <button onClick={() => props.onGrade(props.card!.id, "again")}>Didn't know</button>
            <button onClick={() => props.onGrade(props.card!.id, "hard")}>Hard</button>
            <button className="primary" onClick={() => props.onGrade(props.card!.id, "good")}>
              Knew it
            </button>
          </div>
        </>
      ) : (
        <div className="wait-row">
          <button className="primary" onClick={() => setRevealed(true)}>
            Show answer
          </button>
          <button className="ghost" onClick={props.onClose}>
            Skip
          </button>
        </div>
      )}
    </div>
  );
}
