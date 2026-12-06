// Opened from the QR code on a new device: names it and trades the one-time code for this device's key.
import { useState } from "react";

function guessName(): string {
  const ua = navigator.userAgent;
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "Tablet";
  if (/iPhone|Mobile/i.test(ua)) return "Phone";
  return "Laptop";
}

const REASONS: Record<string, string> = {
  invalid: "This code no longer works — make a new one on the PC.",
  expired: "This code no longer works — make a new one on the PC.",
  locked: "Too many tries — wait 5 minutes, then make a new code on the PC.",
};

export function PairPage() {
  const [code, setCode] = useState(() => location.hash.slice(1).toUpperCase());
  const [name, setName] = useState(guessName);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/pair/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, name }) });
      if (r.ok) return location.replace("/");
      const body = (await r.json().catch(() => ({}))) as { reason?: string };
      setError(REASONS[body.reason ?? ""] ?? "Could not connect. Is Rivendell running on the PC?");
    } catch {
      setError("Could not reach the PC. Is it on, with Rivendell and Tailscale running?");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pair-page">
      <form
        className="modal-card"
        onSubmit={(e) => {
          e.preventDefault();
          void connect();
        }}
      >
        <h2>🌿 Connect to Rivendell</h2>
        {code ? (
          <p className="hint">This device will be remembered, so you only do this once.</p>
        ) : (
          <p className="hint">
            This device isn't paired yet. On the PC open ⚙ Settings → Connect a device, then scan the QR code or type the code here.
          </p>
        )}
        <label>
          Code from the PC
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoComplete="off" />
        </label>
        <label>
          Name this device
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        <button className="primary" type="submit" disabled={busy || code.length !== 8}>
          Connect
        </button>
        {error && <p className="error-text">{error}</p>}
      </form>
    </div>
  );
}
