// Home: a few numbers about the student, then their courses, each with its Ent.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Elsewhere } from "./Elsewhere";
import { api, type Library } from "./api";
import { CourseCard } from "./CourseCard";
import { moveItem } from "./reorder";
import { practiceDate } from "./format";
import type { Depth } from "../../shared/protocol";
import { DepthPicker, saveDepth, savedDepth } from "./DepthPicker";

export function Home(props: {
  kseCourses: string[];
  lessonTopic: string | null;
  onContinue(): void;
  onOpenCourse(slug: string): void;
  /** Continue a practice handed over from the other computer. */
  onResume(course: string, sessionId: string): void;
  /** The topic this computer just handed over, if any. */
  handedOver: string | null;
  /** Goes up when the library changed (here, on the other computer, or in Settings): load it again. */
  version: number;
  /** A lesson on any topic, outside the courses (it is kept in "Quick lessons"). */
  onQuickLesson(topic: string, kseCourse: string | undefined, depth: Depth): void;
}) {
  const [quick, setQuick] = useState("");
  const [quickKse, setQuickKse] = useState("");
  const [depth, setDepthState] = useState<Depth>(savedDepth);
  const [lib, setLib] = useState<Library | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [kse, setKse] = useState("");

  const load = () => api.library().then(setLib, () => setError("Couldn't load your library."));
  useEffect(() => {
    void load();
  }, [props.version]);

  // ---- moving a course: hold ⠿ and drag (mouse, pen or finger); the order is saved on release
  const [dragSlug, setDragSlug] = useState<string | null>(null);
  const libRef = useRef(lib);
  libRef.current = lib;
  const startDrag = (slug: string, e: ReactPointerEvent) => {
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setDragSlug(slug);
    const move = (ev: PointerEvent) => {
      const over = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-slug]")?.dataset.slug;
      const cur = libRef.current;
      if (!cur || !over || over === slug) return;
      const from = cur.courses.findIndex((c) => c.slug === slug);
      const to = cur.courses.findIndex((c) => c.slug === over);
      if (from >= 0 && to >= 0) setLib({ ...cur, courses: moveItem(cur.courses, from, to) });
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setDragSlug(null);
      const cur = libRef.current;
      if (cur) api.setOrder(cur.courses.map((c) => c.slug)).catch(() => setError("Couldn't save the new order."));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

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

        <Elsewhere onContinue={props.onResume} handedOver={props.handedOver} />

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
          <p className="hint">No courses yet. Create one for a subject you study, or start a quick lesson on anything below.</p>
        )}

        <div className="course-grid">
          {lib?.courses.map((c) => (
            <CourseCard
              key={c.slug}
              course={c}
              live={lib.active?.course === c.slug}
              dragging={dragSlug === c.slug}
              onOpen={() => props.onOpenCourse(c.slug)}
              onRename={async (t) => {
                await api.renameCourse(c.slug, t);
                await load();
              }}
              onDelete={async () => {
                await api.deleteCourse(c.slug);
                await load();
              }}
              onDragStart={(e) => startDrag(c.slug, e)}
            />
          ))}
        </div>

        <section className="quick-lesson" aria-label="A quick lesson">
          <h2>A quick lesson on anything</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (quick.trim()) props.onQuickLesson(quick.trim(), quickKse || undefined, depth);
            }}
          >
            <input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="A topic, a lecture or a chapter, e.g. Nash equilibrium" aria-label="Topic" />
            {props.kseCourses.length > 0 && (
              <select value={quickKse} onChange={(e) => setQuickKse(e.target.value)} title="Teach from a course's slides and seminars" aria-label="Course materials">
                <option value="">No course materials</option>
                {props.kseCourses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            <DepthPicker
              compact
              value={depth}
              onChange={(d) => {
                setDepthState(d);
                saveDepth(d);
              }}
            />
            <button className="primary" type="submit" disabled={!quick.trim()}>
              Start lesson
            </button>
          </form>
          <p className="hint">It is kept with your other quick lessons under “Quick lessons”.</p>
        </section>

        {lib && lib.trash.length > 0 && (
          <details className="trash">
            <summary>Recently deleted ({lib.trash.length})</summary>
            <ul className="practice-list">
              {lib.trash.map((t) => (
                <li key={t.id}>
                  <div>
                    <div className="topic-title">{t.title}</div>
                    <div className="topic-meta">deleted {practiceDate(t.deleted)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void api.restoreCourse(t.id).then(
                        () => load(),
                        () => setError("Couldn't restore that course."),
                      )
                    }
                  >
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </div>
  );
}
