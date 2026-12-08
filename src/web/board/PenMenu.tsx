// The pen's styles drop down from the pencil in the toolbar: tap the pencil, pick a colour, a thickness or the
// highlighter, or just start writing (the menu closes). Excalidraw's own style panel stays hidden while the pen is in
// hand, so nothing covers the board.

export const PEN_COLORS = ["#1e1e1e", "#e03131", "#1971c2", "#2f9e44", "#f08c00"] as const;
export const PEN_WIDTHS = [
  { w: 0.5, label: "Extra thin" },
  { w: 1, label: "Thin" },
  { w: 2, label: "Medium" },
  { w: 4, label: "Bold" },
] as const;
/** The highlighter: wide and see-through. */
export const MARKER = { opacity: 35, width: 4 } as const;

export type PenStyle = { color: string; width: number; marker: boolean };

/** The appState fields a pen style sets. */
export function penAppState(s: PenStyle) {
  return {
    currentItemStrokeColor: s.color,
    currentItemStrokeWidth: s.marker ? MARKER.width : s.width,
    currentItemOpacity: s.marker ? MARKER.opacity : 100,
  };
}

export function PenMenu(props: { at: { x: number; y: number }; style: PenStyle; onPick(s: PenStyle): void; onClose(): void }) {
  const s = props.style;
  return (
    <div className="pen-menu" style={{ left: props.at.x, top: props.at.y }} role="dialog" aria-label="Pen">
      <div className="pen-menu-row">
        {PEN_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={`pen-swatch${s.color === c ? " on" : ""}`}
            style={{ background: c }}
            aria-label={`Colour ${c}`}
            aria-pressed={s.color === c}
            onClick={() => props.onPick({ ...s, color: c })}
          />
        ))}
      </div>
      <div className="pen-menu-row">
        {PEN_WIDTHS.map((o) => (
          <button
            key={o.w}
            type="button"
            className={`pen-width${!s.marker && s.width === o.w ? " on" : ""}`}
            aria-label={o.label}
            title={o.label}
            onClick={() => props.onPick({ ...s, width: o.w, marker: false })}
          >
            <span style={{ height: o.w * 2 + 1 }} />
          </button>
        ))}
        <button
          type="button"
          className={`pen-marker${s.marker ? " on" : ""}`}
          aria-pressed={s.marker}
          title="Highlighter: wide and see-through"
          onClick={() => props.onPick({ ...s, marker: !s.marker })}
        >
          🖍 Marker
        </button>
      </div>
    </div>
  );
}
