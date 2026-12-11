// The session plan above the chat: items ticked off as the tutor finishes them, time used against time planned.
import { useEffect, useState } from "react";
import type { LessonPlan, PlanKind } from "../../shared/protocol";
import { planProgress } from "./progress";

const KIND_LABEL: Record<PlanKind, string> = { warmup: "Warm-up", explain: "Explain", practice: "Practice", review: "Review", wrapup: "Wrap-up" };

export function PlanPanel(props: {
  plan: LessonPlan;
  collapsed: boolean;
  onToggle(): void;
  live?: boolean;
  /** Untick (skip) or tick again item n (1-based); without it the plan is read-only (a past lesson). */
  onSkip?(n: number, skip: boolean): void;
}) {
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
        <span className="plan-now">{props.collapsed ? (cur ? `${p.current + 1}/${props.plan.items.length} · ${cur.title}` : "all done ✓") : `${p.done} of ${p.kept} done`}</span>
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
        <>
          <ol className="plan-items">
            {props.plan.items.map((it, i) => {
              const canSkip = !!props.onSkip && !it.done;
              const body = (
                <>
                  <span className="plan-item-title">
                    <span className={`plan-kind plan-kind-${it.kind}`}>{KIND_LABEL[it.kind] ?? it.kind}</span> {it.title}
                  </span>
                  <span className="plan-min" title="Rough time for this part">{it.skip ? "skipped" : `~${it.minutes} min`}</span>
                </>
              );
              return (
                <li key={i} className={it.done ? "done" : it.skip ? "skipped" : i === p.current ? "current" : ""}>
                  {canSkip ? (
                    // only the box itself switches the item: a tap or a scroll on the row's text never unticks it
                    <span className="plan-check">
                      <input
                        type="checkbox"
                        checked={!it.skip}
                        onChange={(e) => props.onSkip!(i + 1, !e.target.checked)}
                        title={it.skip ? "Tick it to put it back in the lesson" : "Untick it if you don't need this part: the tutor leaves it out"}
                        aria-label={`${it.skip ? "Put back" : "Leave out"}: ${it.title}`}
                      />
                      {body}
                    </span>
                  ) : (
                    <>
                      <span className="plan-mark" aria-hidden>
                        {it.done ? "✓" : i === p.current ? "▶" : "·"}
                      </span>
                      {body}
                    </>
                  )}
                </li>
              );
            })}
          </ol>
          {props.onSkip && p.done === 0 && <p className="plan-tip">Untick the parts you don't need: the tutor leaves them out.</p>}
        </>
      )}
    </section>
  );
}
