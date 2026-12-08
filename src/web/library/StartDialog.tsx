// Before every lesson, in one window: how deep it goes, then what it will go through. The student picks the depth;
// the tutor makes the plan (and only the plan); the student unticks the parts they don't need and presses Start.
// Only then does the tutor begin.
import { useEffect, useRef, useState } from "react";
import { DEPTHS, type Depth, type LessonPlan } from "../../shared/protocol";
import { saveDepth, savedDepth } from "./DepthPicker";
import { EntSprite } from "../ent/EntSprite";

const KIND_LABEL: Record<string, string> = { warmup: "Warm-up", explain: "Explain", practice: "Practice", review: "Review", wrapup: "Wrap-up" };

export type StartFlow = { stage: "depth" | "plan"; title: string; depth?: Depth };

export function StartDialog(props: {
  flow: StartFlow;
  /** The plan the tutor made for this lesson, once it is there. */
  plan: LessonPlan | null;
  /** The tutor failed to start: what went wrong. */
  error: string | null;
  onContinue(depth: Depth): void;
  onSkip(item: number, skip: boolean): void;
  onGo(): void;
  onClose(): void;
}) {
  const [depth, setDepth] = useState<Depth>(props.flow.depth ?? savedDepth);
  const goRef = useRef<HTMLButtonElement>(null);
  const planning = props.flow.stage === "plan";
  const ready = planning && !!props.plan;
  useEffect(() => {
    goRef.current?.focus();
  }, [props.flow.stage, ready]);
  useEffect(() => {
    // before the lesson starts Escape just closes the window; once it has started, the student finishes it with Start
    if (planning) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [planning]);

  const kept = props.plan?.items.filter((i) => !i.skip).length ?? 0;

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Start a lesson" onClick={(e) => !planning && e.target === e.currentTarget && props.onClose()}>
      <div className="modal-card start-dialog">
        <div className="modal-head">
          <div className="start-title">
            <span className="start-kicker">New lesson</span>
            <h2>{props.flow.title}</h2>
          </div>
          {!planning && (
            <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close" title="Close">
              ✕
            </button>
          )}
        </div>
        <div className="modal-body">
          {!planning ? (
            <section>
              <h3>How deep?</h3>
              <div className="start-depths" role="radiogroup" aria-label="How deep">
                {DEPTHS.map((d) => (
                  <button key={d.id} type="button" role="radio" aria-checked={depth === d.id} className={`start-depth${depth === d.id ? " on" : ""}`} onClick={() => setDepth(d.id)}>
                    <span className="start-radio" aria-hidden />
                    <span className="start-depth-text">
                      <span className="start-depth-name">{d.label}</span>
                      <span className="start-depth-hint">{d.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
              <p className="hint">No time limit: the lesson takes as long as this needs. Next, the tutor shows what you'll go through, and you can leave parts out.</p>
            </section>
          ) : props.error ? (
            <p className="error-text">{props.error}</p>
          ) : !props.plan ? (
            <div className="start-wait" aria-live="polite">
              <EntSprite mood="think" stage={2} scale={0.7} />
              <p>The tutor is planning the lesson…</p>
            </div>
          ) : (
            <section>
              <h3>What you'll go through</h3>
              <p className="hint">Untick what you don't need: the tutor leaves it out. You can change it later in the plan above the chat.</p>
              <ul className="start-parts">
                {props.plan.items.map((it, i) => (
                  <li key={i}>
                    <label className={it.skip ? "off" : ""}>
                      <input type="checkbox" checked={!it.skip} onChange={(e) => props.onSkip(i + 1, !e.target.checked)} />
                      <span className="start-part-kind">{KIND_LABEL[it.kind] ?? it.kind}</span>
                      <span className="start-part-title">{it.title}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="start-foot">
          {!planning ? (
            <>
              <button type="button" className="ghost" onClick={props.onClose}>
                Cancel
              </button>
              <button
                ref={goRef}
                type="button"
                className="primary big"
                onClick={() => {
                  saveDepth(depth);
                  props.onContinue(depth);
                }}
              >
                Continue
              </button>
            </>
          ) : props.error ? (
            <>
              <span />
              <button ref={goRef} type="button" className="primary big" onClick={props.onClose}>
                Close
              </button>
            </>
          ) : (
            <>
              <span className="start-depth-chosen">{DEPTHS.find((d) => d.id === (props.flow.depth ?? depth))?.label}</span>
              <button ref={goRef} type="button" className="primary big" disabled={!ready || kept === 0} onClick={props.onGo}>
                Start
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
