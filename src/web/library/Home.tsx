// Home: a few numbers about the student, then their courses, each with its Ent.
import { useEffect, useState } from "react";
import { EntSprite } from "../ent/EntSprite";
import { api, type Library } from "./api";
import { lastStudiedText } from "./format";

const AWAY_SLEEP_DAYS = 2;

export function Home(props: {
  kseCourses: string[];
  lessonTopic: string | null;
  onContinue(): void;
  onOpenCourse(slug: string): void;
}) {
  const [lib, setLib] = useState<Library | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [kse, setKse] = useState("");

  useEffect(() => {
    api.library().then(setLib, () => setError("Couldn't load your library."));
  }, []);

  const create = async () => {
    if (!title.trim()) return;
    try {
      const { slug } = await api.createCourse(title.trim(), kse || undefined);
      props.onOpenCourse(slug);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const s = lib?.stats;
  const tiles = s
    ? [
        { value: s.streak, label: s.streak === 1 ? "day in a row" : "days in a row" },
        { value: s.lessonsThisWeek, label: s.lessonsThisWeek === 1 ? "lesson this week" : "lessons this week" },
        { value: s.minutesThisWeek, label: "minutes this week" },
        { value: s.correctShare === null ? "—" : `${Math.round(s.correctShare * 100)}%`, label: "checks correct (30 days)" },
        { value: s.cardsToRepeat, label: `of ${s.cards} flashcards to repeat` },
      ]
    : [];

  return (
    <div className="home">
      <div className="home-inner">
        {props.lessonTopic && (
          <button type="button" className="continue-card" onClick={props.onContinue}>
            <span className="continue-label">Lesson in progress</span>
            <span className="continue-topic">{props.lessonTopic}</span>
            <span className="continue-go">Continue →</span>
          </button>
        )}

        <section className="stat-row" aria-label="Your progress">
          {tiles.map((t) => (
            <div key={t.label} className="stat">
              <div className="stat-value">{t.value}</div>
              <div className="stat-label">{t.label}</div>
            </div>
          ))}
        </section>

        <div className="home-head">
          <h2>Your courses</h2>
          {!adding && (
            <button type="button" onClick={() => setAdding(true)}>
              + New course
            </button>
          )}
        </div>

        {adding && (
          <form
            className="new-course"
            onSubmit={(e) => {
              e.preventDefault();
              void create();
            }}
          >
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Course name, e.g. Macroeconomics I" />
            {props.kseCourses.length > 0 && (
              <select value={kse} onChange={(e) => setKse(e.target.value)} title="Link the course's KSE materials (slides, seminars)">
                <option value="">No KSE materials</option>
                {props.kseCourses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            <button className="primary" type="submit" disabled={!title.trim()}>
              Create
            </button>
            <button type="button" className="ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
          </form>
        )}

        {error && <p className="error-text">{error}</p>}
        {lib && lib.courses.length === 0 && (
          <p className="hint">No courses yet. Create one, or just type a topic at the top and press Start lesson — it goes into “Quick lessons”.</p>
        )}

        <div className="course-grid">
          {lib?.courses.map((c) => {
            const awayDays = c.lastStudied ? (Date.now() - Date.parse(c.lastStudied)) / 86_400_000 : 0;
            return (
              <button key={c.slug} type="button" className="course-card" onClick={() => props.onOpenCourse(c.slug)}>
                <div className="course-ent">
                  <EntSprite mood={awayDays >= AWAY_SLEEP_DAYS ? "sleep" : "idle"} stage={c.stage} />
                </div>
                <div className="course-info">
                  <div className="course-title">{c.title}</div>
                  <div className="course-meta">
                    {c.topics} {c.topics === 1 ? "topic" : "topics"} · {c.sessions} {c.sessions === 1 ? "practice" : "practices"}
                  </div>
                  <div className="course-meta">{lastStudiedText(c.lastStudied)}</div>
                  {lib.active?.course === c.slug && <div className="course-live">● lesson running</div>}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
