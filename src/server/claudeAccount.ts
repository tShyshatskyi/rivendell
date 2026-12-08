// Which Claude account the tutor runs on. Claude Code keeps each login in a config folder: ~/.claude by default, or
// the folder CLAUDE_CONFIG_DIR names (people with two accounts keep the second in, say, ~/.claude-acc2). Rivendell
// finds those folders, shows who each one is signed in as and on which plan, and starts its tutor with the one chosen
// in Settings (kept for this computer only, in ~/.rivendell/device.json). It never signs in and never reads a token:
// only whether one is there.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { readPlace, writePlace } from "./place";

export type ClaudeAccount = {
  /** The folder's name in the home folder: ".claude", ".claude-acc2"… */
  id: string;
  dir: string;
  email?: string;
  org?: string;
  /** pro, max, team… as Claude Code saved it. */
  plan?: string;
  signedIn: boolean;
};

export const isAccountId = (s: unknown): s is string => typeof s === "string" && /^\.claude(-[A-Za-z0-9._-]{1,40})?$/.test(s);

/** Where the config folders are: the home folder (tests point it elsewhere). */
const home = () => process.env.RIVENDELL_CLAUDE_HOME ?? homedir();

function readJson(file: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(readFileSync(file, "utf8"));
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function describe(id: string): ClaudeAccount {
  const dir = path.join(home(), id);
  // the default login keeps its profile next to the folder (~/.claude.json); one in CLAUDE_CONFIG_DIR keeps it inside
  const profile = readJson(id === ".claude" ? path.join(home(), ".claude.json") : path.join(dir, ".claude.json"));
  const account = (profile?.oauthAccount ?? {}) as { emailAddress?: unknown; organizationName?: unknown };
  const creds = (readJson(path.join(dir, ".credentials.json"))?.claudeAiOauth ?? null) as { subscriptionType?: unknown; refreshToken?: unknown; accessToken?: unknown } | null;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const email = str(account.emailAddress);
  const plan = str(creds?.subscriptionType);
  return {
    id,
    dir,
    ...(email ? { email } : {}),
    ...(str(account.organizationName) ? { org: str(account.organizationName) } : {}),
    ...(plan ? { plan } : {}),
    // a stored login, or (where the system keychain holds the token) a profile Claude Code filled in after signing in
    signedIn: !!(creds && (creds.refreshToken || creds.accessToken)) || !!email,
  };
}

/** Every Claude Code login on this computer: ~/.claude and ~/.claude-*. */
export function listClaudeAccounts(): ClaudeAccount[] {
  let names: string[] = [];
  try {
    names = readdirSync(home()).filter((n) => isAccountId(n) && statSync(path.join(home(), n)).isDirectory());
  } catch {
    return [];
  }
  return names
    .filter((n) => existsSync(path.join(home(), n, ".credentials.json")) || existsSync(path.join(home(), n, ".claude.json")) || n === ".claude")
    .sort((a, b) => (a === ".claude" ? -1 : b === ".claude" ? 1 : a.localeCompare(b)))
    .map(describe);
}

/** The account chosen in Settings, if it is still there. */
export function chosenAccount(): string | undefined {
  const id = readPlace().claudeAccount;
  return id && existsSync(path.join(home(), id)) ? id : undefined;
}

export function chooseAccount(id: string): void {
  writePlace({ claudeAccount: id });
}

/** The account the tutor runs on now: the chosen one, else the one Rivendell itself was started with. */
export function currentAccountId(env: NodeJS.ProcessEnv = process.env): string {
  const chosen = chosenAccount();
  if (chosen) return chosen;
  const dir = env.CLAUDE_CONFIG_DIR;
  if (!dir) return ".claude";
  const rel = path.relative(home(), path.resolve(dir));
  return isAccountId(rel) ? rel : ".claude";
}

/**
 * How to start Claude Code on the chosen account: its folder in CLAUDE_CONFIG_DIR, or for the default login no
 * CLAUDE_CONFIG_DIR at all (so a folder Rivendell itself was started with doesn't leak in). Nothing chosen: as started.
 */
export function accountEnv(): { set: Record<string, string>; unset: string[] } {
  const id = chosenAccount();
  if (!id) return { set: {}, unset: [] };
  if (id === ".claude") return { set: {}, unset: ["CLAUDE_CONFIG_DIR"] };
  return { set: { CLAUDE_CONFIG_DIR: path.join(home(), id) }, unset: [] };
}

/** How an account is named to the student: its email, else its folder. */
export const accountLabel = (a: Pick<ClaudeAccount, "id" | "email">) => a.email ?? `~/${a.id}`;
