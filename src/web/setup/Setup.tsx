// First start: three short steps instead of instructions to read. Claude sign-in, where the library lives,
// and (optional) the folder with the course slides. Everything can be changed later in Settings.
import { useEffect, useState } from "react";
import { EntSprite } from "../ent/EntSprite";

export type SetupInfo = {
  needed: boolean;
  signedIn: boolean;
  library: string;
  drives: string[];
  sharedLibrary: string | null;
  materials: string | null;
  canPick: boolean;
  computer: string;
};
type Look = { path: string; courses: string[]; pdfs: number; looksRight: boolean; advice?: string };

const post = async <T,>(url: string, body: unknown = {}): Promise<{ ok: boolean; data: T & { error?: string } }> => {
  const r = await fetch(url, { method: "POST", body: JSON.stringify(body) });
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as T & { error?: string } };
};
const join = (dir: string, name: string) => `${dir.replace(/[\\/]+$/, "")}${dir.includes("/") && !dir.includes("\\") ? "/" : "\\"}${name}`;

export function Setup(props: { info: SetupInfo; onDone(): void }) {
  const [info, setInfo] = useState(props.info);
  const [step, setStep] = useState(0);
  const steps = ["Claude", "Your library", "Course slides"];

  const reload = async () => {
    const r = await fetch("/api/setup");
    if (r.ok) setInfo((await r.json()) as SetupInfo);
  };
  const finish = async () => {
    await post("/api/setup/done");
    props.onDone();
  };

  return (
    <div className="setup" role="dialog" aria-modal="true" aria-label="Set up Rivendell">
      <div className="setup-card">
        <header className="setup-head">
          <div className="setup-ent" aria-hidden>
            <EntSprite mood={step === 3 ? "joy" : "idle"} stage={2} />
          </div>
          <div>
            <h1>{step === 3 ? "All set" : "Welcome to Rivendell"}</h1>
            <p className="setup-lead">
              {step === 3 ? "Your tutor is ready. Make a course for something you study, or start a quick lesson on anything." : "Three short steps and you can start learning. You can change all of it later in Settings."}
            </p>
          </div>
        </header>

        {step < 3 && (
          <ol className="setup-steps" aria-label="Steps">
            {steps.map((s, i) => (
              <li key={s} className={i === step ? "now" : i < step ? "done" : ""} aria-current={i === step ? "step" : undefined}>
                <span className="setup-step-n">{i < step ? "✓" : i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        )}

        {step === 0 && <ClaudeStep info={info} onCheck={reload} onNext={() => setStep(1)} />}
        {step === 1 && <LibraryStep info={info} onBack={() => setStep(0)} onNext={() => setStep(2)} />}
        {step === 2 && <MaterialsStep info={info} onBack={() => setStep(1)} onNext={() => setStep(3)} />}
        {step === 3 && (
          <div className="setup-foot">
            <span />
            <button className="primary big" onClick={() => void finish()} autoFocus>
              Start
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ClaudeStep(props: { info: SetupInfo; onCheck(): Promise<void>; onNext(): void }) {
  const [opened, setOpened] = useState<null | { opened: boolean; command: string }>(null);
  const [checking, setChecking] = useState(false);
  // while the sign-in window is open, look every few seconds whether it is done
  useEffect(() => {
    if (!opened || props.info.signedIn) return;
    const t = window.setInterval(() => void props.onCheck(), 3000);
    return () => window.clearInterval(t);
  }, [opened, props.info.signedIn]);

  return (
    <section className="setup-body">
      <h2>Sign in to Claude</h2>
      <p>The tutor is Claude, and it runs on your own Claude plan (Pro or Max).</p>
      {props.info.signedIn ? (
        <p className="setup-ok">✓ You are signed in on this computer.</p>
      ) : (
        <>
          <ol className="setup-howto">
            <li>Press <b>Open the sign-in</b>. A black window opens.</li>
            <li>Choose a look, then <b>Claude account with subscription</b>, and sign in in the browser.</li>
            <li>When the window says you are in, close it. This page notices by itself.</li>
          </ol>
          <div className="setup-actions">
            <button
              className="primary"
              onClick={async () => {
                const r = await post<{ opened: boolean; command: string }>("/api/setup/claude-sign-in");
                setOpened(r.data);
              }}
            >
              Open the sign-in
            </button>
            <button
              disabled={checking}
              onClick={async () => {
                setChecking(true);
                await props.onCheck();
                setChecking(false);
              }}
            >
              {checking ? "Checking…" : "I've signed in"}
            </button>
          </div>
          {opened && !opened.opened && (
            <p className="hint">
              Open a terminal and run <code>{opened.command}</code>, sign in, then come back here.
            </p>
          )}
          {opened?.opened && <p className="hint">Waiting for the sign-in…</p>}
        </>
      )}
      <div className="setup-foot">
        <span />
        <button className={props.info.signedIn ? "primary big" : "ghost"} onClick={props.onNext}>
          {props.info.signedIn ? "Next" : "Skip for now"}
        </button>
      </div>
    </section>
  );
}

function LibraryStep(props: { info: SetupInfo; onBack(): void; onNext(): void }) {
  const { info } = props;
  const drive = info.drives[0] ?? null;
  const [choice, setChoice] = useState<"here" | "drive" | "shared">(info.sharedLibrary ? "shared" : "here");
  const [driveDir, setDriveDir] = useState(drive ? join(drive, "Rivendell") : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const target = choice === "shared" ? info.sharedLibrary! : choice === "drive" ? driveDir.trim() : info.library;
  const pick = async () => {
    const r = await post<{ path: string | null }>("/api/setup/pick", { purpose: "library", path: drive ?? undefined });
    if (r.ok && r.data.path) setDriveDir(r.data.path);
    else if (!r.ok) setError(r.data.error ?? "Type the folder instead.");
  };
  const next = async () => {
    setError(null);
    if (target === info.library) return props.onNext();
    if (!target) return setError("Choose a folder first.");
    setBusy(true);
    const r = await post("/api/place", { library: target });
    setBusy(false);
    if (!r.ok) return setError(r.data.error ?? "Couldn't use that folder.");
    props.onNext();
  };

  return (
    <section className="setup-body">
      <h2>Where should your courses live?</h2>
      <p>Your courses, notes and lessons are kept in one folder: your library.</p>
      <div className="setup-options" role="radiogroup" aria-label="Where the library lives">
        {info.sharedLibrary && (
          <Option on={choice === "shared"} onPick={() => setChoice("shared")} title="Use the library from your other computer" badge="Found">
            Your Google Drive already has a Rivendell library: <code>{info.sharedLibrary}</code>. Pick this to see the same courses here.
          </Option>
        )}
        <Option on={choice === "here"} onPick={() => setChoice("here")} title="Only on this computer" badge={info.sharedLibrary ? undefined : "Simplest"}>
          Good if you study on one computer. Kept in <code>{info.library}</code>.
        </Option>
        <Option on={choice === "drive"} onPick={() => setChoice("drive")} title="In Google Drive, to study on two computers">
          {drive ? (
            <>Both computers then use the same courses. Set up the other computer the same way, with the same folder.</>
          ) : (
            <>
              Install <a href="https://www.google.com/drive/download/" target="_blank" rel="noreferrer">Google Drive for desktop</a> first, then choose a
              folder inside it.
            </>
          )}
        </Option>
      </div>
      {choice === "drive" && (
        <div className="setup-path">
          <input value={driveDir} onChange={(e) => setDriveDir(e.target.value)} placeholder="G:\My Drive\Rivendell" spellCheck={false} aria-label="Library folder" />
          {info.canPick && <button onClick={() => void pick()}>Choose…</button>}
        </div>
      )}
      {error && <p className="error-text">{error}</p>}
      <div className="setup-foot">
        <button className="ghost" onClick={props.onBack}>
          Back
        </button>
        <button className="primary big" disabled={busy} onClick={() => void next()}>
          {busy ? "Setting up…" : "Next"}
        </button>
      </div>
    </section>
  );
}

function MaterialsStep(props: { info: SetupInfo; onBack(): void; onNext(): void }) {
  const [look, setLook] = useState<Look | null>(null);
  const [typed, setTyped] = useState(props.info.materials ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async () => {
    setError(null);
    const r = await post<Look & { path: string | null }>("/api/setup/pick", { purpose: "materials", path: props.info.drives[0] });
    if (!r.ok) return setError(r.data.error ?? "Type the folder instead.");
    if (r.data.path) {
      setLook(r.data);
      setTyped(r.data.path);
    }
  };
  const check = async () => {
    setError(null);
    const r = await post<Look>("/api/setup/look", { path: typed });
    if (!r.ok) return setError(r.data.error ?? "That folder can't be opened.");
    setLook(r.data);
  };
  const save = async () => {
    if (!look) return;
    setBusy(true);
    const r = await post("/api/place", { materials: look.path });
    setBusy(false);
    if (!r.ok) return setError(r.data.error ?? "Couldn't save it.");
    props.onNext();
  };

  return (
    <section className="setup-body">
      <h2>Your course slides (optional)</h2>
      <p>If you keep your lecture slides and seminars as files, the tutor teaches from them. Choose the folder that holds <b>one folder per course</b>:</p>
      <pre className="setup-tree" aria-label="An example">
        {"Study  ← choose this one\n  Macroeconomics\n    Lecture 1.pdf\n    Seminar 1.pdf\n  Statistics\n    …"}
      </pre>
      <div className="setup-path">
        <input
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setLook(null);
          }}
          onBlur={() => typed.trim() && !look && void check()}
          placeholder="G:\My Drive\Study"
          spellCheck={false}
          aria-label="Course slides folder"
        />
        {props.info.canPick ? <button onClick={() => void pick()}>Choose…</button> : <button onClick={() => void check()}>Check</button>}
      </div>
      {look &&
        (look.looksRight ? (
          <p className="setup-ok">
            ✓ Found {look.courses.length} {look.courses.length === 1 ? "course" : "courses"}: {look.courses.slice(0, 4).join(", ")}
            {look.courses.length > 4 ? ` and ${look.courses.length - 4} more` : ""}.
          </p>
        ) : (
          <p className="setup-warn">{look.advice}</p>
        ))}
      {error && <p className="error-text">{error}</p>}
      <div className="setup-foot">
        <button className="ghost" onClick={props.onBack}>
          Back
        </button>
        <span className="setup-foot-right">
          <button className="ghost" onClick={props.onNext}>
            Skip
          </button>
          <button className="primary big" disabled={!look || busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Use this folder"}
          </button>
        </span>
      </div>
    </section>
  );
}

function Option(props: { on: boolean; onPick(): void; title: string; badge?: string; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={props.on} className={`setup-option${props.on ? " on" : ""}`} onClick={props.onPick}>
      <span className="setup-radio" aria-hidden />
      <span className="setup-option-text">
        <span className="setup-option-title">
          {props.title}
          {props.badge && <span className="setup-badge">{props.badge}</span>}
        </span>
        <span className="setup-option-body">{props.children}</span>
      </span>
    </button>
  );
}
