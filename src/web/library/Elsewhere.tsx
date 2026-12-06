// Home: what is going on on your other computer (same library in Google Drive). A lesson open there can be opened
// from here in one click; a lesson handed over from there can be continued here.
import { useEffect, useState } from "react";

type Host = { name: string; seen: string; url?: string; lesson: { course: string; topic: string; sessionId: string } | null };
type HandOver = { from: string; course: string; topic: string; sessionId: string; at: string; ready: boolean };
export type Presence = { here: string; others: Host[]; handOvers: HandOver[] };

export function Elsewhere(props: { onContinue(course: string, sessionId: string): void; handedOver: string | null }) {
  const [p, setP] = useState<Presence | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/presence")
        .then((r) => r.json())
        .then((d: Presence) => live && setP(d))
        .catch(() => {});
    void load();
    const t = window.setInterval(load, 5000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, []);

  const items = [
    ...(props.handedOver
      ? [
          <div className="elsewhere-item" key="gone">
            <span>
              ↪ <b>{props.handedOver}</b> is ready for your other computer: open Rivendell there, and it shows up on Home.
            </span>
          </div>,
        ]
      : []),
    ...(p?.handOvers ?? []).map((h) => (
      <div className="elsewhere-item" key={`h-${h.sessionId}`}>
        <span>
          ↩ <b>{h.topic}</b> was handed over from {h.from}.
        </span>
        <button className="primary" disabled={!h.ready} onClick={() => props.onContinue(h.course, h.sessionId)} title={h.ready ? "" : "Google Drive is still bringing it over"}>
          {h.ready ? "Continue here" : "Syncing from Google Drive…"}
        </button>
      </div>
    )),
    ...(p?.others ?? []).map((o) => (
      <div className="elsewhere-item" key={`o-${o.name}`}>
        <span>
          📡 {o.lesson ? (
            <>
              <b>{o.lesson.topic}</b> is open on {o.name}.
            </>
          ) : (
            <>Rivendell is also open on {o.name}.</>
          )}
        </span>
        {o.lesson && o.url && (
          <a className="button" href={o.url} title={`Open ${o.name}'s Rivendell here: the same lesson, live`}>
            Open it here
          </a>
        )}
      </div>
    )),
  ];
  if (!items.length) return null;
  return (
    <div className="elsewhere" aria-live="polite">
      {items}
      {p?.others.some((o) => o.lesson) && (
        <p className="hint">To move the lesson itself, press ⇢ in its top bar on {p.others.find((o) => o.lesson)?.name}: it then shows up here to continue.</p>
      )}
    </div>
  );
}
