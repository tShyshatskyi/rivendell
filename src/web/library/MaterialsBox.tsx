// The course's materials: what changed since the last check, the "Check for new materials" button
// (an agent reads the new files and updates the topics), and what it found.
import { useCallback, useEffect, useState } from "react";
import { api, type MaterialsStatus } from "./api";
import { practiceDate } from "./format";

export function MaterialsBox(props: {
  slug: string;
  kseCourse?: string;
  kseCourses: string[];
  /** Goes up when the library changed: read the materials again. */
  version: number;
  onTopicsChanged(): void;
  /** Topics the last finished check added, to mark them as new. */
  onNewTopics(titles: string[]): void;
}) {
  const [st, setSt] = useState<MaterialsStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState("");
  /** Choosing another KSE folder for a course that has one. */
  const [changing, setChanging] = useState(false);

  const load = useCallback(() => api.materials(props.slug).then(setSt, () => setError("Couldn't read the materials.")), [props.slug]);
  useEffect(() => {
    void load();
  }, [load, props.kseCourse, props.version]);

  useEffect(() => {
    props.onNewTopics(st?.check?.state === "done" ? (st.check.added ?? []) : []);
  }, [st?.check?.state, st?.check?.finished]);

  // while a check runs, look again every 3 s; when it ends, the topics may have changed
  const running = st?.check?.state === "running";
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => {
      void api.materials(props.slug).then((next) => {
        setSt(next);
        if (next.check?.state !== "running") props.onTopicsChanged();
      });
    }, 3000);
    return () => window.clearInterval(t);
  }, [running, props.slug]);

  const check = async () => {
    setError(null);
    try {
      const r = await api.checkMaterials(props.slug);
      setSt((s) => (s ? { ...s, check: r.check } : s));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!props.kseCourse || changing) {
    return (
      <section className="materials-box">
        <h3>Materials</h3>
        {props.kseCourses.length === 0 ? (
          <p className="hint">
            To teach from this course's slides and seminars, first choose your course materials folder in ⚙ Settings → Library (for example{" "}
            <code>G:\My Drive\Study\KSE</code>). Its course folders then show up here to choose from.
          </p>
        ) : (
          <>
            <p className="hint">
              {changing
                ? `Now: ${props.kseCourse}. Choose another folder; the topics you have stay.`
                : "Link this course's KSE folder, so the tutor teaches from your slides and seminars and can keep the topics up to date."}
            </p>
            <div className="row">
              <select value={link} onChange={(e) => setLink(e.target.value)} aria-label="KSE course">
                <option value="">Choose a KSE course…</option>
                {props.kseCourses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="primary"
                disabled={!link || link === props.kseCourse}
                onClick={() =>
                  void api.linkMaterials(props.slug, link).then(
                    () => {
                      setChanging(false);
                      setLink("");
                      props.onTopicsChanged();
                    },
                    (e: Error) => setError(e.message),
                  )
                }
              >
                Link
              </button>
              {changing && (
                <button type="button" className="ghost" onClick={() => setChanging(false)}>
                  Cancel
                </button>
              )}
            </div>
          </>
        )}
        {error && <p className="error-text">{error}</p>}
      </section>
    );
  }

  const p = st?.pending;
  const changes = p ? p.added + p.changed + p.removed : 0;
  const what = p
    ? [p.added && `${p.added} new`, p.changed && `${p.changed} changed`, p.removed && `${p.removed} removed`].filter(Boolean).join(", ")
    : "";

  return (
    <section className="materials-box">
      <div className="section-head">
        <h3>Materials</h3>
        <button type="button" className={changes > 0 || p?.noClasses ? "primary" : ""} disabled={!st || running || !st.found} onClick={() => void check()}>
          {running ? "Checking…" : p?.firstCheck ? "Build topics from the materials" : p?.noClasses ? "Build the classes from the syllabus" : "Check for new materials"}
        </button>
      </div>
      <p className="hint">
        KSE folder: {props.kseCourse}
        {st && !st.found && " — not found on this computer"}{" "}
        {!running && props.kseCourses.length > 0 && (
          <button type="button" className="link-button" onClick={() => setChanging(true)}>
            change
          </button>
        )}
        {st?.lastChecked && ` · last checked ${practiceDate(st.lastChecked).toLowerCase()}`}
        {p && !running && (p.firstCheck ? ` · ${p.added} files, not read yet` : changes ? ` · ${what} since then` : p.noClasses ? " · the classes aren't built yet" : " · up to date")}
      </p>
      {running && (
        <p className="materials-running">
          <span className="spinner" aria-hidden />{" "}
          {p?.firstCheck || p?.noClasses
            ? "The course agent is reading the syllabus, every lecture and seminar, and writing what each class covered. This takes 10–30 minutes; you can keep studying meanwhile."
            : "The course agent is reading the new files and updating the topics and classes. This usually takes 1–3 minutes; you can keep studying meanwhile."}
        </p>
      )}
      {!running && st?.check?.state === "done" && st.check.summary && (
        <div className="materials-summary">
          <b>{st.check.finished ? `Checked ${practiceDate(st.check.finished).toLowerCase()}:` : "Last check:"}</b> {st.check.summary}
        </div>
      )}
      {!running && st?.check?.state === "error" && <p className="error-text">The last check didn't finish: {st.check.error}</p>}
      {error && <p className="error-text">{error}</p>}
    </section>
  );
}
