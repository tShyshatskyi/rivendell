// How far to take a lesson, picked before each start (there is no time limit): overview, standard or deep.
import { DEPTHS, type Depth } from "../../shared/protocol";

const KEY = "rivendell.depth";
export function savedDepth(): Depth {
  const v = localStorage.getItem(KEY);
  return v === "overview" || v === "deep" ? v : "standard";
}
export function saveDepth(d: Depth): void {
  localStorage.setItem(KEY, d);
}

export function DepthPicker(props: { value: Depth; onChange(d: Depth): void; compact?: boolean }) {
  if (props.compact) {
    return (
      <select
        className="depth-select"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value as Depth)}
        title="How deep to go: there is no time limit"
        aria-label="How deep to go"
      >
        {DEPTHS.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div className="depth-picker" role="radiogroup" aria-label="How deep to go">
      <span className="depth-picker-label">How deep:</span>
      {DEPTHS.map((d) => (
        <button key={d.id} type="button" role="radio" aria-checked={props.value === d.id} className={props.value === d.id ? "on" : ""} title={d.hint} onClick={() => props.onChange(d.id)}>
          {d.label}
        </button>
      ))}
      <span className="depth-picker-hint">{DEPTHS.find((d) => d.id === props.value)?.hint}. No time limit.</span>
    </div>
  );
}
