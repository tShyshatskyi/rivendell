// Settings → Tutor: which Claude model teaches. The list comes from the student's own Claude Code.
import { useEffect, useState } from "react";

type ModelInfo = { id: string; name: string; description?: string };

/** Aliases first (they follow Claude Code's updates), then pinned versions; "default" is Claude Code's own pick. */
export function orderModels(list: ModelInfo[]): ModelInfo[] {
  const rank = (m: ModelInfo) => (m.id === "sonnet" ? 0 : m.id === "default" ? 9 : /^[a-z]+$/.test(m.id) ? 1 : 5);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export function TutorModel() {
  const [model, setModel] = useState<string | null>(null);
  const [available, setAvailable] = useState<ModelInfo[]>([]);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/tutor")
      .then((r) => r.json())
      .then((t: { model: string; available: ModelInfo[] }) => {
        setModel(t.model);
        setAvailable(orderModels(t.available));
      })
      .catch(() => setNote("Couldn't load the tutor settings."));
  }, []);

  const choose = async (id: string) => {
    setModel(id);
    setNote(null);
    const r = await fetch("/api/tutor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: id }) });
    if (!r.ok) return setNote("Couldn't save that choice.");
    const { applied } = (await r.json()) as { applied: boolean };
    setNote(applied ? "Switched. The tutor uses it from your next message." : "Saved. It's used from the next lesson.");
  };

  const current = available.find((m) => m.id === model);
  return (
    <section>
      <h3>Tutor</h3>
      <div className="setting">
        <label htmlFor="tutor-model" className="setting-label">Model</label>
        <select id="tutor-model" value={model ?? ""} onChange={(e) => void choose(e.target.value)} disabled={!model}>
          {model && !current && <option value={model}>{model}</option>}
          {available.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.id === "sonnet" ? " (recommended)" : ""}
            </option>
          ))}
        </select>
      </div>
      <p className="hint">{current?.description ? `${current.description}. ` : ""}Sonnet answers quickly and is plenty for lessons. Opus is slower and uses your Claude limits faster, but can help with hard topics.</p>
      {note && <p className="hint ok-text">{note}</p>}
    </section>
  );
}
