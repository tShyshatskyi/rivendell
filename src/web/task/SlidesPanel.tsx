// The course's slides and seminars on the PC, over the board: read a page, and put it on the board to write on it
// (on the tablet, when there is one). Answer keys are never listed.
import { useEffect, useState } from "react";
import { pdfPageCount, renderPdfPage } from "../board/pdf";

type Item = { path: string; kind: string; url: string };

/** "lectures/Lecture 5 IS-LM.pdf" → "Lecture 5 IS-LM" */
export const slideName = (p: string) => (p.split("/").pop() ?? p).replace(/\.pdf$/i, "");

export function SlidesPanel(props: { onClose(): void; onToBoard(file: string, page: number): void; toTablet: boolean }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [course, setCourse] = useState<string | null>(null);
  const [file, setFile] = useState<Item | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [img, setImg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/lesson/materials")
      .then((r) => r.json())
      .then((d: { course: string | null; items: Item[] }) => {
        setCourse(d.course);
        setItems(d.items);
        const lecture = d.items.find((i) => i.kind === "lecture") ?? d.items[0];
        if (lecture) setFile(lecture);
      })
      .catch(() => setItems([]));
  }, []);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setImg(null);
    setError(null);
    pdfPageCount(file.url)
      .then((n) => live && setPages(n))
      .catch(() => live && setError("Couldn't open that file."));
    return () => {
      live = false;
    };
  }, [file]);

  useEffect(() => {
    if (!file) return;
    let live = true;
    renderPdfPage(file.url, page)
      .then((r) => live && setImg(r.dataURL))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [file, page]);

  return (
    <div className="slides-panel" role="dialog" aria-label="Course slides">
      <div className="slides-head">
        <b>Slides</b>
        {items && items.length > 0 && (
          <select
            value={file?.path ?? ""}
            onChange={(e) => {
              setFile(items.find((i) => i.path === e.target.value) ?? null);
              setPage(1);
            }}
          >
            {items.map((i) => (
              <option key={i.path} value={i.path}>
                {slideName(i.path)} · {i.kind}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="ghost" onClick={props.onClose} aria-label="Close the slides">
          ✕
        </button>
      </div>
      {items === null ? (
        <p className="hint">Loading…</p>
      ) : items.length === 0 ? (
        <p className="hint">{course ? `No slides in “${course}” yet.` : "This lesson has no course materials. Start it from a course with linked KSE materials."}</p>
      ) : (
        <>
          <div className="slides-page">{error ? <p className="hint">{error}</p> : img ? <img src={img} alt={`${slideName(file?.path ?? "")}, page ${page}`} /> : <p className="hint">Rendering…</p>}</div>
          <div className="slides-foot">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
              ◀
            </button>
            <span>
              {page} / {pages || "…"}
            </span>
            <button type="button" disabled={!pages || page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
              ▶
            </button>
            <button type="button" className="primary" disabled={!file || !!error} onClick={() => file && props.onToBoard(file.path, page)}>
              {props.toTablet ? "To the tablet's board" : "To the board"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
