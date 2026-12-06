// Settings → Library: where this computer keeps the library and the course materials. Put both in Google Drive and
// point the other computer at the same folders to study on either one.
import { useEffect, useState } from "react";

type Place = { library: string; fixed: boolean; materials: string | null; materialsChosen: string | null; computer: string };

export function LibraryPlace(props: { local: boolean }) {
  const [place, setPlace] = useState<Place | null>(null);
  const [lib, setLib] = useState("");
  const [mat, setMat] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    fetch("/api/place")
      .then((r) => r.json())
      .then((p: Place) => {
        setPlace(p);
        setLib(p.library);
        setMat(p.materials ?? "");
      })
      .catch(() => setPlace(null));
  useEffect(() => {
    void load();
  }, []);

  const save = async (body: { library?: string; materials?: string }) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/place", { method: "POST", body: JSON.stringify(body) });
      const d = (await r.json()) as { error?: string; copied?: boolean };
      if (!r.ok) setMsg({ ok: false, text: d.error ?? "Couldn't change it." });
      else if (body.library)
        setMsg({ ok: true, text: d.copied ? "Library copied there and in use. The old folder stays as a backup." : "Using the library in that folder." });
      else setMsg({ ok: true, text: "Saved." });
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!place) return null;
  return (
    <section>
      <h3>Library</h3>
      <p className="hint">
        To study on two computers (say, the PC at home and a laptop elsewhere), put the library in a Google Drive folder and choose the same
        folder on both. This computer is <b>{place.computer}</b>.
      </p>
      <label className="field">
        <span>Library folder</span>
        <div className="row">
          <input value={lib} onChange={(e) => setLib(e.target.value)} disabled={!props.local || place.fixed} spellCheck={false} placeholder="G:\My Drive\Rivendell" />
          <button onClick={() => void save({ library: lib })} disabled={!props.local || place.fixed || busy || !lib.trim() || lib.trim() === place.library}>
            Use this folder
          </button>
        </div>
      </label>
      <p className="hint">
        {place.fixed
          ? "Set by RIVENDELL_HOME on this computer."
          : "An empty folder gets a copy of your library; a folder that already has a Rivendell library (from your other computer) is used as it is."}
      </p>
      <label className="field">
        <span>Course materials folder</span>
        <div className="row">
          <input value={mat} onChange={(e) => setMat(e.target.value)} disabled={!props.local} spellCheck={false} placeholder="G:\My Drive\Study\KSE" />
          <button onClick={() => void save({ materials: mat })} disabled={!props.local || busy || !mat.trim() || mat.trim() === (place.materials ?? "")}>
            Save
          </button>
        </div>
      </label>
      {!props.local && <p className="hint">Change folders on the computer itself.</p>}
      {msg && <p className={msg.ok ? "ok-text" : "error-text"}>{msg.text}</p>}
    </section>
  );
}
