// One course on Home: its Ent and numbers; drag by ⠿ to move it, ⋯ to rename or delete it.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { EntSprite } from "../ent/EntSprite";
import type { CourseSummary } from "./api";
import { lastStudiedText } from "./format";
import { ProgressBar } from "./progress";

const AWAY_SLEEP_DAYS = 2;

export function CourseCard(props: {
  course: CourseSummary;
  live: boolean;
  dragging: boolean;
  onOpen(): void;
  onRename(title: string): Promise<void>;
  onDelete(): Promise<void>;
  onDragStart(e: ReactPointerEvent): void;
}) {
  const c = props.course;
  const [menu, setMenu] = useState<null | "menu" | "rename" | "delete">(null);
  const [title, setTitle] = useState(c.title);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const awayDays = c.lastStudied ? (Date.now() - Date.parse(c.lastStudied)) / 86_400_000 : 0;

  // a click anywhere else closes the menu
  useEffect(() => {
    if (menu !== "menu") return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setMenu(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);

  const act = async (f: () => Promise<void>) => {
    setError(null);
    try {
      await f();
      setMenu(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div ref={ref} className={`course-card${props.dragging ? " dragging" : ""}`} data-slug={c.slug}>
      <button
        type="button"
        className="drag-handle"
        title="Drag to move this course"
        aria-label={`Move ${c.title}`}
        onPointerDown={props.onDragStart}
      >
        ⠿
      </button>
      <button type="button" className="course-open" onClick={props.onOpen}>
        <div className="course-ent">
          <EntSprite mood={awayDays >= AWAY_SLEEP_DAYS ? "sleep" : "idle"} stage={c.stage} scale={0.55} />
        </div>
        <div className="course-info">
          <div className="course-title">{c.title}</div>
          <div className="course-meta">
            {c.topics} {c.topics === 1 ? "topic" : "topics"} · {c.sessions} {c.sessions === 1 ? "practice" : "practices"}
          </div>
          <div className="course-meta">{lastStudiedText(c.lastStudied)}</div>
          <ProgressBar value={c.progress ?? 0} />
          {props.live && <div className="course-live">● lesson running</div>}
        </div>
      </button>
      <button type="button" className="course-more" title="Rename or delete" aria-label={`More for ${c.title}`} onClick={() => setMenu(menu ? null : "menu")}>
        ⋯
      </button>

      {menu === "menu" && (
        <div className="course-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => (setTitle(c.title), setMenu("rename"))}>
            Rename
          </button>
          <button type="button" role="menuitem" className="danger" onClick={() => setMenu("delete")}>
            Delete…
          </button>
        </div>
      )}
      {menu === "rename" && (
        <form
          className="course-overlay"
          onSubmit={(e) => {
            e.preventDefault();
            void act(() => props.onRename(title.trim()));
          }}
        >
          <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Course name" />
          <div className="row">
            <button className="primary" type="submit" disabled={!title.trim()}>
              Save
            </button>
            <button type="button" className="ghost" onClick={() => setMenu(null)}>
              Cancel
            </button>
          </div>
          {error && <div className="error-text">{error}</div>}
        </form>
      )}
      {menu === "delete" && (
        <div className="course-overlay">
          <div>
            Delete <b>{c.title}</b>
            {c.sessions > 0 ? ` with ${c.sessions} saved ${c.sessions === 1 ? "practice" : "practices"}` : ""}? You can restore it from “Recently deleted”
            below.
          </div>
          <div className="row">
            <button type="button" className="danger-btn" onClick={() => void act(props.onDelete)}>
              Delete
            </button>
            <button type="button" className="ghost" onClick={() => setMenu(null)}>
              Cancel
            </button>
          </div>
          {error && <div className="error-text">{error}</div>}
        </div>
      )}
    </div>
  );
}
