// A saved practice, read-only: the board as it was left, and the conversation beside it.
import { useEffect, useMemo, useState } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import { reduceChat, Rich, type ChatItem } from "../chat/Chat";
import { api, type Practice } from "./api";
import { durationText, practiceDate } from "./format";
import { PlanPanel } from "../plan/PlanPanel";
import { LevelBadge } from "./progress";
import { Notes } from "./Notes";

export function Review(props: { slug: string; sessionId: string; onBack(): void; onPractiseAgain(topic: string): void; onContinue(): void }) {
  const [p, setP] = useState<Practice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [planFolded, setPlanFolded] = useState(true);
  /** The tutor's notes first; the whole conversation one tap away. */
  const [tab, setTab] = useState<"summary" | "chat">("summary");

  useEffect(() => {
    api.practice(props.slug, props.sessionId).then(setP, () => setError("Couldn't open this practice."));
  }, [props.slug, props.sessionId]);

  const items = useMemo(() => (p ? p.chat.reduce<ChatItem[]>(reduceChat, []) : []), [p]);
  const elements = (p?.board?.elements ?? []) as never[];
  const summary = p?.summary ?? null;
  const shown = summary ? tab : "chat";

  return (
    <div className="review">
      <div className="review-side">
        <button type="button" className="back-link" onClick={props.onBack}>
          ← Back to the course
        </button>
        {error && <p className="error-text">{error}</p>}
        {p && (
          <>
            <h2 className="review-title">{p.meta.topic}</h2>
            <p className="hint">
              {practiceDate(p.meta.started)} · {durationText(p.meta.started, p.meta.updated, p.meta.pausedMs)}
              {p.meta.checks > 0 && ` · ${p.meta.correct}/${p.meta.checks} checks correct`}
            </p>
            {p.plan && <PlanPanel plan={p.plan} collapsed={planFolded} onToggle={() => setPlanFolded((f) => !f)} live={false} />}
            <div className="review-actions">
              <button type="button" className="primary" onClick={props.onContinue} title="Pick up where you stopped: same board, conversation and plan">
                Continue this practice
              </button>
              <button type="button" onClick={() => props.onPractiseAgain(p.meta.topic)} title="A new lesson on the same topic, from a clean board">
                Start over
              </button>
            </div>
            <div className="review-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={shown === "summary"} className={shown === "summary" ? "on" : ""} onClick={() => setTab("summary")} disabled={!summary}>
                Summary
              </button>
              <button type="button" role="tab" aria-selected={shown === "chat"} className={shown === "chat" ? "on" : ""} onClick={() => setTab("chat")}>
                Conversation
              </button>
            </div>
            {!summary && <p className="hint">No summary yet: the tutor writes one when the lesson ends (continue the practice and finish it to get one).</p>}
            {summary && shown === "summary" && (
              <div className="review-summary">
                <h3>What you learned</h3>
                <ul className="review-topics">
                  {summary.topics.map((t) => (
                    <li key={t.title}>
                      <span className="review-topic-title">{t.title}</span> <LevelBadge level={t.level} />
                      {t.weak?.length ? <div className="topic-weak">Weak spots: {t.weak.join("; ")}</div> : null}
                    </li>
                  ))}
                </ul>
                {summary.notCovered?.length ? (
                  <p className="hint">Not covered yet: {summary.notCovered.join("; ")}</p>
                ) : null}
                <h3>Notes</h3>
                <div className="review-notes">
                  <Notes text={summary.notes} />
                </div>
              </div>
            )}
            {shown === "chat" && <div className="review-chat">
              {items.map((it, i) =>
                it.kind === "agent" ? (
                  <div key={i} className="msg agent">
                    <Rich text={it.text} />
                  </div>
                ) : it.kind === "user" ? (
                  <div key={i} className="msg user">
                    {it.text}
                  </div>
                ) : it.kind === "quick" ? (
                  <div key={i} className={`msg quick ${it.verdict}`}>
                    {it.text}
                  </div>
                ) : null,
              )}
            </div>}
          </>
        )}
      </div>
      <div className="review-board">
        {p && !p.meta.hasBoard && <p className="review-empty">The board of this lesson wasn't saved (it was recorded before saving existed, or stayed empty).</p>}
        {p?.meta.hasBoard && (
          <Excalidraw
            key={props.sessionId}
            viewModeEnabled
            initialData={{
              elements,
              files: (p.board?.files ?? {}) as never,
              appState: { viewBackgroundColor: "#fdfcf8" },
              scrollToContent: true,
            }}
            UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, changeViewBackgroundColor: false } }}
          />
        )}
      </div>
    </div>
  );
}
