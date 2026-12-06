// One course: its topics (start a lesson on one) and its saved practices (open one to review).
import { useCallback, useEffect, useState } from "react";
import type { SessionRequest } from "../../shared/protocol";
import { api, type CourseDetail } from "./api";
import { durationText, practiceDate } from "./format";
import { MaterialsBox } from "./MaterialsBox";

const SESSION_LENGTHS = [20, 30, 45, 60, 90];

export function CoursePage(props: {
  slug: string;
  kseCourses: string[];
  onBack(): void;
  onStart(topic: string): void;
  onStartSession(s: SessionRequest): void;
  onReview(sessionId: string): void;
  onContinue(sessionId: string): void;
  /** Goes up when the library changed: load the course again. */
  version: number;
}) {
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newTopic, setNewTopic] = useState("");
  const [freshTitles, setFreshTitles] = useState<string[]>([]);
  /** Planning a session: the ticked topic ids and the length; null when not planning. */
  const [planning, setPlanning] = useState<{ picked: Set<string>; minutes: number } | null>(null);
  const togglePick = (id: string) =>
    setPlanning((p) => {
      if (!p) return p;
      const picked = new Set(p.picked);
      if (picked.has(id)) picked.delete(id);
      else picked.add(id);
      return { ...p, picked };
    });
  const startSession = () => {
    if (!planning || !course) return;
    const topics = course.topics.filter((t) => planning.picked.has(t.id)).map((t) => t.title);
    if (topics.length) props.onStartSession({ topics, minutes: planning.minutes });
  };
  /** What is being renamed: the course ("course") or a topic id, with the text typed so far. */
  const [editing, setEditing] = useState<{ what: string; text: string } | null>(null);

  const saveName = async () => {
    if (!editing || !editing.text.trim()) return;
    try {
      if (editing.what === "course") await api.renameCourse(props.slug, editing.text.trim());
      else await api.renameTopic(props.slug, editing.what, editing.text.trim());
      setEditing(null);
      setError(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const nameForm = (label: string) => (
    <form
      className="rename-inline"
      onSubmit={(e) => {
        e.preventDefault();
        void saveName();
      }}
    >
      <input autoFocus aria-label={label} value={editing!.text} onChange={(e) => setEditing({ ...editing!, text: e.target.value })} onKeyDown={(e) => e.key === "Escape" && setEditing(null)} />
      <button className="primary" type="submit" disabled={!editing!.text.trim()}>
        Save
      </button>
      <button type="button" className="ghost" onClick={() => setEditing(null)}>
        Cancel
      </button>
    </form>
  );

  const load = useCallback(() => api.course(props.slug).then(setCourse, () => setError("Couldn't load this course.")), [props.slug]);
  useEffect(() => {
    void load();
  }, [load, props.version]);

  const add = async () => {
    if (!newTopic.trim()) return;
    try {
      await api.addTopic(props.slug, newTopic.trim());
      setNewTopic("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async (id: string) => {
    await api.removeTopic(props.slug, id).catch(() => setError("Couldn't remove that topic."));
    await load();
  };

  // practices per topic, so each topic can say how often it was practised
  const count = (title: string) => course?.sessions.filter((s) => s.topic.toLowerCase() === title.toLowerCase()).length ?? 0;

  return (
    <div className="home">
      <div className="home-inner">
        <button type="button" className="back-link" onClick={props.onBack}>
          ← All courses
        </button>
        {editing?.what === "course" ? (
          nameForm("Course name")
        ) : (
          <h2 className="course-page-title">
            {course?.title ?? "…"}
            {course && (
              <button type="button" className="pencil" title="Rename the course" aria-label="Rename the course" onClick={() => setEditing({ what: "course", text: course.title })}>
                ✎
              </button>
            )}
          </h2>
        )}
        {course && (
          <MaterialsBox
            slug={props.slug}
            kseCourse={course.kseCourse}
            kseCourses={props.kseCourses}
            version={props.version}
            onTopicsChanged={() => void load()}
            onNewTopics={setFreshTitles}
          />
        )}
        {error && <p className="error-text">{error}</p>}

        <section className="course-section">
          <div className="section-head">
            <h3>Topics</h3>
            {course && course.topics.length > 0 && !planning && (
              <button type="button" className="primary" onClick={() => setPlanning({ picked: new Set(), minutes: 45 })}>
                Plan a session
              </button>
            )}
          </div>
          {planning && (
            <p className="hint">
              Tick the topics for this session, in any number; untick what you already know. The tutor makes a plan for the time you choose and keeps it up to
              date as you go.
            </p>
          )}
          {course && course.topics.length === 0 && <p className="hint">No topics yet. Add the first one below.</p>}
          <ul className="topic-list">
            {course?.topics.map((t) => (
              <li
                key={t.id}
                className={planning ? (planning.picked.has(t.id) ? "picked pickable" : "pickable") : ""}
                onClick={planning && editing?.what !== t.id ? () => togglePick(t.id) : undefined}
              >
                {planning && (
                  <input
                    type="checkbox"
                    className="pick"
                    checked={planning.picked.has(t.id)}
                    onChange={() => togglePick(t.id)}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Include ${t.title}`}
                  />
                )}
                {editing?.what === t.id ? (
                  nameForm("Topic name")
                ) : (
                  <span className="topic-title">
                    {t.title}
                    {freshTitles.includes(t.title) && <span className="badge-new">new</span>}
                    <button type="button" className="pencil" title="Rename this topic" aria-label={`Rename ${t.title}`} onClick={() => setEditing({ what: t.id, text: t.title })}>
                      ✎
                    </button>
                    {(t.note || t.sources?.length) && (
                      <span className="topic-note">
                        {t.note}
                        {t.sources?.length ? (
                          <span className="topic-sources" title={`The tutor starts from:\n${t.sources.join("\n")}`}>
                            {t.note ? " · " : ""}
                            {t.sources.length} {t.sources.length === 1 ? "file" : "files"}
                          </span>
                        ) : null}
                      </span>
                    )}
                  </span>
                )}
                <span className="topic-meta">{count(t.title) ? `${count(t.title)}× practised` : ""}</span>
                {!planning && (
                  <>
                    <button type="button" className="primary" onClick={() => props.onStart(t.title)}>
                      Start lesson
                    </button>
                    <button type="button" className="ghost" title="Remove this topic (its practices stay)" aria-label={`Remove ${t.title}`} onClick={() => void remove(t.id)}>
                      ✕
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {planning && (
            <div className="plan-session">
              <label>
                Session length{" "}
                <select value={planning.minutes} onChange={(e) => setPlanning({ ...planning, minutes: Number(e.target.value) })}>
                  {SESSION_LENGTHS.map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="primary" disabled={planning.picked.size === 0} onClick={startSession}>
                Start session{planning.picked.size ? ` (${planning.picked.size} ${planning.picked.size === 1 ? "topic" : "topics"})` : ""}
              </button>
              <button type="button" className="ghost" onClick={() => setPlanning(null)}>
                Cancel
              </button>
            </div>
          )}
          <form
            className="add-topic"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <input value={newTopic} onChange={(e) => setNewTopic(e.target.value)} placeholder="Add a topic, e.g. IS-LM model" />
            <button type="submit" disabled={!newTopic.trim()}>
              Add
            </button>
          </form>
        </section>

        <section className="course-section">
          <h3>Practice</h3>
          {course && course.sessions.length === 0 && <p className="hint">Your lessons appear here, so you can look back at the board and the conversation.</p>}
          <ul className="practice-list">
            {course?.sessions.map((s) => (
              <li key={s.id}>
                <div>
                  <div className="topic-title">{s.topic}</div>
                  <div className="topic-meta">
                    {practiceDate(s.started)} · {durationText(s.started, s.updated, s.pausedMs)}
                    {s.checks > 0 && ` · ${s.correct}/${s.checks} checks correct`}
                  </div>
                </div>
                <button type="button" onClick={() => props.onReview(s.id)}>
                  Review
                </button>
                <button type="button" className="primary" onClick={() => props.onContinue(s.id)} title="Pick up where you stopped: same board, conversation and plan">
                  Continue
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
