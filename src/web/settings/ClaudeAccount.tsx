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

  useEffect(() => {
    fetch("/api/claude")
      .then((r) => r.json())
      .then((d: { accounts: Account[]; current: string }) => {
        setAccounts(d.accounts);
        setCurrent(d.current);
      })
      .catch(() => setError("Couldn't read the Claude accounts on this computer."));
  }, []);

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
      <details className="hint">
        <summary>Add another account</summary>
        In a terminal: <code>set CLAUDE_CONFIG_DIR=%USERPROFILE%\.claude-acc2</code> (on a Mac: <code>export CLAUDE_CONFIG_DIR=~/.claude-acc2</code>), then
        run <code>claude</code> and sign in with the other account. Close it; the account shows up here the next time you open Settings.
      </details>
    </section>
  );
}
