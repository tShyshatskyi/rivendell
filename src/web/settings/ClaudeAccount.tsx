// Settings → Claude account: which of this computer's Claude Code logins the tutor runs on. Each login has its own
// usage limits, so when one runs out the lesson can go on on another.
import { useEffect, useState } from "react";

type Account = { id: string; email?: string; org?: string; plan?: string; signedIn: boolean };

const planName = (p?: string) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : null);
const label = (a: Account) => a.email ?? `~/${a.id}`;

export function ClaudeAccount() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** "opened": a sign-in window is open; otherwise the command to run by hand (not on Windows). */
  const [adding, setAdding] = useState<string | null>(null);

  const load = () =>
    fetch("/api/claude")
      .then((r) => r.json())
      .then((d: { accounts: Account[]; current: string }) => {
        setAccounts(d.accounts);
        setCurrent(d.current);
      })
      .catch(() => setError("Couldn't read the Claude accounts on this computer."));
  useEffect(() => {
    void load();
  }, []);
  // while a sign-in window is open, the new account appears by itself
  useEffect(() => {
    if (adding !== "opened") return;
    const t = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(t);
  }, [adding]);

  const use = async (a: Account) => {
    setNote(null);
    setError(null);
    const r = await fetch("/api/claude", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: a.id }) });
    if (!r.ok) {
      const e = (await r.json().catch(() => ({}))) as { error?: string };
      return setError(e.error ?? "Couldn't switch.");
    }
    const { applied } = (await r.json()) as { applied: "now" | "after-reply" | "next-lesson" };
    setCurrent(a.id);
    setNote(
      applied === "now"
        ? `The tutor now runs on ${label(a)}. The lesson goes on where it was.`
        : applied === "after-reply"
          ? `The tutor finishes its reply, then goes on with the lesson on ${label(a)}.`
          : `Lessons now run on ${label(a)}.`,
    );
  };

  const inUse = accounts?.find((a) => a.id === current);
  return (
    <section>
      <h3>Claude account</h3>
      {inUse && (
        <p className="account-current">
          The tutor runs on <b>{label(inUse)}</b>
          {planName(inUse.plan) && <span className="account-plan">{planName(inUse.plan)}</span>}
        </p>
      )}
      {accounts && accounts.length > 1 && (
        <ul className="account-list">
          {accounts.map((a) => (
            <li key={a.id} className={a.id === current ? "on" : ""}>
              <span className="account-name">
                {label(a)}
                {planName(a.plan) && <span className="account-plan">{planName(a.plan)}</span>}
                <span className="hint"> ~/{a.id}</span>
              </span>
              {a.id === current ? (
                <span className="account-inuse">In use</span>
              ) : a.signedIn ? (
                <button type="button" onClick={() => void use(a)}>
                  Use this one
                </button>
              ) : (
                <span className="hint">Not signed in</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {note && <p className="hint ok-text">{note}</p>}
      {error && <p className="error-text">{error}</p>}
      <p className="hint">
        Usage limits belong to each account. When the tutor's account reaches its limit, the lesson offers to go on on another one, with
        the board, the conversation and the plan as they are. Switching in the middle of a lesson waits until the tutor finishes its reply.
      </p>
      <div className="account-add">
        <button
          type="button"
          onClick={async () => {
            setError(null);
            const r = await fetch("/api/setup/claude-sign-in", { method: "POST", body: JSON.stringify({ another: true }) });
            const d = (await r.json().catch(() => ({}))) as { opened?: boolean; command?: string; error?: string };
            if (!r.ok) return setError(d.error ?? "Couldn't open the sign-in.");
            setAdding(d.opened ? "opened" : d.command ?? "");
          }}
        >
          + Sign in with another account
        </button>
        {adding === "opened" && (
          <p className="hint">
            A window opened: sign in there with the other account, then close it. It shows up here (press{" "}
            <button type="button" className="link-button" onClick={() => void load()}>
              refresh
            </button>
            ).
          </p>
        )}
        {adding && adding !== "opened" && (
          <p className="hint">
            In a terminal run <code>{adding}</code> and sign in with the other account; then{" "}
            <button type="button" className="link-button" onClick={() => void load()}>
              refresh
            </button>
            .
          </p>
        )}
      </div>
    </section>
  );
}
