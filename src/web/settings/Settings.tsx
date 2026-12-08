// Settings: chat side, and using Rivendell from the student's other devices (pairing, device list).
import { TextSizeControl } from "../textSize";
import { useEffect, useState } from "react";
import { TutorModel } from "./TutorModel";
import { ClaudeAccount } from "./ClaudeAccount";
import { LibraryPlace } from "./LibraryPlace";
import QRCode from "qrcode";
import type { DeviceMode } from "../device";

type Device = { id: string; name: string; created: string; lastSeen: string };
type Remote = { host: string | null; serving: boolean; here?: string };
type Pairing = { code: string; url: string; expiresAt: number; qr: string };

const isThisPC = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return "just now";
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export function Settings(props: {
  onClose(): void;
  chatSide: "left" | "right";
  onSwitchSide(): void;
  deviceMode: DeviceMode;
  onDeviceMode(m: DeviceMode): void;
  /** Opens the first-start setup again (sign-in, library, course slides). */
  onRunSetup?(): void;
}) {
  const [remote, setRemote] = useState<Remote | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [pairing, setPairing] = useState<Pairing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paired, setPaired] = useState<string | null>(null);
  const [, setTick] = useState(0);

  const loadDevices = (watchFor?: Set<string>) =>
    fetch("/api/devices")
      .then((r) => r.json())
      .then((list: Device[]) => {
        setDevices(list);
        // a device that wasn't there when the code was shown has just used it
        const added = watchFor && list.find((d) => !watchFor.has(d.id));
        if (added) {
          setPairing(null);
          setPaired(added.name);
        }
      })
      .catch(() => setDevices([]));
  useEffect(() => {
    fetch("/api/remote")
      .then((r) => r.json())
      .then(setRemote)
      .catch(() => setRemote({ host: null, serving: false }));
    void loadDevices();
  }, []);
  useEffect(() => {
    if (!pairing) return;
    const known = new Set(devices.map((d) => d.id));
    const t = setInterval(() => {
      setTick((n) => n + 1);
      void loadDevices(known); // the new device appears as soon as it is paired
    }, 2000);
    return () => clearInterval(t);
  }, [pairing]);

  const startPairing = async () => {
    setError(null);
    setPaired(null);
    const r = await fetch("/api/pair/start", { method: "POST" });
    if (r.status === 409) return setError("Tailscale isn't set up on this PC yet. Follow the guide first.");
    if (!r.ok) return setError("Could not start pairing.");
    const p = (await r.json()) as Omit<Pairing, "qr">;
    setPairing({ ...p, qr: await QRCode.toDataURL(p.url, { margin: 1, width: 220 }) });
  };
  const remove = async (d: Device) => {
    await fetch(`/api/devices/${encodeURIComponent(d.id)}`, { method: "DELETE" });
    void loadDevices();
  };
  const left = pairing ? Math.max(0, Math.round((pairing.expiresAt - Date.now()) / 1000)) : 0;

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Settings" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal-card settings">
        <div className="modal-head">
          <h2>Settings</h2>
          <button type="button" className="icon-btn" onClick={props.onClose} aria-label="Close" title="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">

        <TutorModel />
        <ClaudeAccount />

        <section>
          <h3>Layout</h3>
          <div className="setting">
            <span className="setting-label">Chat side</span>
            <Segmented value={props.chatSide} options={[["left", "Left"], ["right", "Right"]]} onChange={(v) => v !== props.chatSide && props.onSwitchSide()} label="Chat side" />
          </div>
          <div className="setting">
            <span className="setting-label">Text size of the tutor's messages</span>
            <TextSizeControl />
          </div>
          <div className="setting">
            <span className="setting-label">This device is</span>
            <Segmented
              value={props.deviceMode === "board" ? "board" : "whole"}
              options={[["whole", "The whole app"], ["board", "The board only"]]}
              onChange={(v) => props.onDeviceMode(v as "whole" | "board")}
              label="This device is"
            />
          </div>
          <p className="hint">
            The board only: a tablet with a pen next to your PC. You write on it; the PC shows the chat, the task and a live copy of the board.
          </p>
        </section>

        <LibraryPlace local={isThisPC} />
        {isThisPC && props.onRunSetup && (
          <p className="hint">
            Not sure which folder is which?{" "}
            <button type="button" className="link-button" onClick={props.onRunSetup}>
              Run the setup again
            </button>
            : it explains each one and finds Google Drive by itself.
          </p>
        )}

        <section>
          <h3>Other devices</h3>
          <div className="row">
            <span className={`dot ${remote?.serving ? "on" : ""}`} />
            {remote === null
              ? "Checking…"
              : remote.host
                ? remote.serving
                  ? <>Reachable at <code>https://{remote.host}</code></>
                  : <>Address <code>https://{remote.host}</code> — not reachable yet</>
                : "Tailscale isn't set up on this PC."}
          </div>
          <p className="hint">
            Use Rivendell from your tablet or another laptop, at home or away. <a href="/help/remote-access" target="_blank" rel="noreferrer">Setup guide</a>
          </p>

          {isThisPC ? (
            pairing && left > 0 ? (
              <div className="pairing">
                <img src={pairing.qr} alt="QR code to pair a device" width={220} height={220} />
                <div>
                  <p>Scan this with the tablet's camera, or open the address and type the code:</p>
                  <p className="code">{pairing.code}</p>
                  <p className="hint">Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} more.</p>
                </div>
              </div>
            ) : (
              <button className="primary" onClick={() => void startPairing()} disabled={!remote?.host}>
                {pairing ? "Code expired — make a new one" : "Connect a device"}
              </button>
            )
          ) : (
            <p className="hint">Pair new devices from Settings on the PC.</p>
          )}
          {paired && <p className="ok-text">✓ {paired} is connected. It will stay connected until you remove it.</p>}
          {error && <p className="error-text">{error}</p>}

          {devices.length > 0 && (
            <ul className="devices">
              {devices.map((d) => (
                <li key={d.id}>
                  <span>
                    <b>{d.name}</b> <span className="hint">last seen {ago(d.lastSeen)}</span>
                  </span>
                  <button onClick={() => void remove(d)}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>
      </div>
    </div>
  );
}

/** A choice between a few options, side by side; the chosen one is filled. */
function Segmented(props: { value: string; options: [string, string][]; onChange(v: string): void; label: string }) {
  return (
    <span className="seg" role="radiogroup" aria-label={props.label}>
      {props.options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={props.value === v} className={props.value === v ? "on" : ""} onClick={() => props.onChange(v)}>
          {text}
        </button>
      ))}
    </span>
  );
}
