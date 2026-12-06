// One course: its topics (start a lesson on one) and its saved practices (open one to review).
import { useCallback, useEffect, useState } from "react";
import { api, type CourseDetail } from "./api";
import { durationText, practiceDate } from "./format";

export function CoursePage(props: { slug: string; onBack(): void; onStart(topic: string): void; onReview(sessionId: string): void }) {
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newTopic, setNewTopic] = useState("");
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
  }, [load]);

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
        {course?.kseCourse && <p className="hint">KSE materials: {course.kseCourse}</p>}
        {error && <p className="error-text">{error}</p>}

        <section className="course-section">
          <h3>Topics</h3>
          {course && course.topics.length === 0 && <p className="hint">No topics yet. Add the first one below.</p>}
          <ul className="topic-list">
            {course?.topics.map((t) => (
              <li key={t.id}>
                {editing?.what === t.id ? (
                  nameForm("Topic name")
                ) : (
                  <span className="topic-title">
                    {t.title}
                    <button type="button" className="pencil" title="Rename this topic" aria-label={`Rename ${t.title}`} onClick={() => setEditing({ what: t.id, text: t.title })}>
                      ✎
                    </button>
                  </span>
                )}
                <span className="topic-meta">{count(t.title) ? `${count(t.title)}× practised` : "new"}</span>
                <button type="button" className="primary" onClick={() => props.onStart(t.title)}>
                  Start lesson
                </button>
                <button type="button" className="ghost" title="Remove this topic (its practices stay)" aria-label={`Remove ${t.title}`} onClick={() => void remove(t.id)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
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
                    {practiceDate(s.started)} · {durationText(s.started, s.updated)}
                    {s.checks > 0 && ` · ${s.correct}/${s.checks} checks correct`}
                  </div>
                </div>
                <button type="button" onClick={() => props.onReview(s.id)}>
                  Review
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
