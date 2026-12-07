// The session plan above the chat: items ticked off as the tutor finishes them, time used against time planned.
import { useEffect, useState } from "react";
import type { LessonPlan, PlanKind } from "../../shared/protocol";
import { planProgress } from "./progress";

const KIND_LABEL: Record<PlanKind, string> = { warmup: "Warm-up", explain: "Explain", practice: "Practice", review: "Review", wrapup: "Wrap-up" };

export function PlanPanel(props: { plan: LessonPlan; collapsed: boolean; onToggle(): void; live?: boolean }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!props.live) return;
    const t = window.setInterval(() => setNow(new Date()), 20_000);
    return () => window.clearInterval(t);
  }, [props.live]);

  const p = planProgress(props.plan, now);
  const share = Math.min(1, p.used / Math.max(1, props.plan.minutes));
  const cur = p.current >= 0 ? props.plan.items[p.current] : null;

  return (
    <section className={`plan${props.collapsed ? " collapsed" : ""}`} aria-label="Session plan">
      <button type="button" className="plan-head" onClick={props.onToggle} aria-expanded={!props.collapsed} title={props.collapsed ? "Show the plan" : "Fold the plan"}>
        <span className="plan-title">Plan</span>
        <span className="plan-now">{props.collapsed ? (cur ? `${p.current + 1}/${props.plan.items.length} · ${cur.title}` : "all done ✓") : `${p.done} of ${props.plan.items.length} done`}</span>
        {props.live !== false && (
          <span className="plan-time" title="Time so far. There is no time limit: the lesson takes as long as the depth you chose needs.">
            {p.used} min
          </span>
        )}
        <span className="plan-chevron" aria-hidden>
          {props.collapsed ? "▾" : "▴"}
        </span>
      </button>
      {props.live !== false && (
        <div className="plan-bar" aria-hidden>
          <div style={{ width: `${share * 100}%` }} className={p.behind ? "behind" : ""} />
        </div>
      )}
      {!props.collapsed && (
        <ol className="plan-items">
          {props.plan.items.map((it, i) => (
            <li key={i} className={it.done ? "done" : i === p.current ? "current" : ""}>
              <span className="plan-mark" aria-hidden>
                {it.done ? "✓" : i === p.current ? "▶" : "·"}
              </span>
              <span className="plan-item-title">
                <span className={`plan-kind ${it.kind}`}>{KIND_LABEL[it.kind] ?? it.kind}</span> {it.title}
              </span>
              <span className="plan-min">{it.minutes}′</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
