// How far a course is: its topics' levels (from the tutor's lesson notes), as a bar and a label.
import type { Topic } from "./api";

export type TopicLevel = "introduced" | "practised" | "mastered";
const WEIGHT: Record<TopicLevel, number> = { introduced: 1 / 3, practised: 2 / 3, mastered: 1 };
export const LEVEL_LABEL: Record<TopicLevel | "none", string> = { none: "Not started", introduced: "Introduced", practised: "Practised", mastered: "Mastered" };

/** 0–1, the same as the server's courseProgress. */
export function topicsProgress(topics: readonly Pick<Topic, "level">[]): number {
  if (!topics.length) return 0;
  return topics.reduce((s, t) => s + (t.level ? WEIGHT[t.level] : 0), 0) / topics.length;
}

export function ProgressBar(props: { value: number; label?: boolean; big?: boolean }) {
  const pct = Math.round(Math.max(0, Math.min(1, props.value)) * 100);
  return (
    <div className={`progress${props.big ? " big" : ""}`} title={`About ${pct}% of the course`}>
      <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Course done">
        <div className="progress-fill" style={{ width: `${pct}%` }} />
      </div>
      {props.label !== false && <span className="progress-pct">{pct}%</span>}
    </div>
  );
}

export function LevelBadge(props: { level?: TopicLevel }) {
  const k = props.level ?? "none";
  return <span className={`level level-${k}`}>{LEVEL_LABEL[k]}</span>;
}
