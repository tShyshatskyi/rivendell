import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { accountEnv, chooseAccount, currentAccountId, listClaudeAccounts } from "../src/server/claudeAccount";
import { childEnv } from "../src/server/agent/session";

let home: string;
const login = (id: string, o: { email?: string; plan?: string; token?: boolean } = {}) => {
  mkdirSync(path.join(home, id), { recursive: true });
  if (o.token !== false)
    writeFileSync(path.join(home, id, ".credentials.json"), JSON.stringify({ claudeAiOauth: { accessToken: "SECRET-A", refreshToken: "SECRET-R", subscriptionType: o.plan ?? "pro" } }));
  const profile = JSON.stringify({ oauthAccount: o.email ? { emailAddress: o.email, organizationName: "Org" } : {} });
  // the default login keeps its profile next to its folder, the others inside
  writeFileSync(id === ".claude" ? path.join(home, ".claude.json") : path.join(home, id, ".claude.json"), profile);
};

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "rv-claude-"));
  process.env.RIVENDELL_CLAUDE_HOME = home;
  process.env.RIVENDELL_DEVICE_DIR = mkdtempSync(path.join(tmpdir(), "rv-dev-"));
});

describe("Claude accounts on this computer", () => {
  it("finds ~/.claude and ~/.claude-*, with who they are and the plan, and never a token", () => {
    login(".claude", { email: "one@example.com" });
    login(".claude-acc2", { email: "two@example.com", plan: "max" });
    login(".claude-empty", { token: false });
    mkdirSync(path.join(home, ".claudex")); // not a Claude config folder
    const list = listClaudeAccounts();
    expect(list.map((a) => [a.id, a.email, a.plan, a.signedIn])).toEqual([
      [".claude", "one@example.com", "pro", true],
      [".claude-acc2", "two@example.com", "max", true],
      [".claude-empty", undefined, undefined, false],
    ]);
    expect(JSON.stringify(list)).not.toContain("SECRET");
  });

  it("nothing chosen: the tutor runs on the account Rivendell was started with", () => {
    login(".claude");
    login(".claude-acc2");
    expect(currentAccountId({})).toBe(".claude");
    expect(currentAccountId({ CLAUDE_CONFIG_DIR: path.join(home, ".claude-acc2") })).toBe(".claude-acc2");
    expect(accountEnv()).toEqual({ set: {}, unset: [] });
  });

  it("a chosen account sets CLAUDE_CONFIG_DIR; the default one takes it away", () => {
    login(".claude");
    login(".claude-acc2");
    chooseAccount(".claude-acc2");
    expect(currentAccountId({})).toBe(".claude-acc2");
    const env2 = childEnv({ PATH: "x" }, { env: accountEnv().set, unsetEnv: accountEnv().unset });
    expect(env2.CLAUDE_CONFIG_DIR).toBe(path.join(home, ".claude-acc2"));
    chooseAccount(".claude");
    const env1 = childEnv({ PATH: "x", CLAUDE_CONFIG_DIR: path.join(home, ".claude-acc2") }, { env: accountEnv().set, unsetEnv: accountEnv().unset });
    expect(env1.CLAUDE_CONFIG_DIR).toBeUndefined();
    expect(env1.PATH).toBe("x");
    expect(JSON.parse(readFileSync(path.join(process.env.RIVENDELL_DEVICE_DIR!, "device.json"), "utf8")).claudeAccount).toBe(".claude");
  });
});

describe("the account API", () => {
  it("lists the accounts, switches to a signed-in one, refuses the rest", async () => {
    process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-lib-"));
    login(".claude", { email: "one@example.com" });
    login(".claude-acc2", { email: "two@example.com" });
    login(".claude-empty", { token: false });
    const { startServer } = await import("../src/server/index");
    const srv = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: null });
    const post = (id: string) => fetch(`${srv.url}/api/claude`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    const got = (await (await fetch(`${srv.url}/api/claude`)).json()) as { accounts: { id: string; dir?: string }[]; current: string };
    expect(got.accounts.map((a) => a.id)).toEqual([".claude", ".claude-acc2", ".claude-empty"]);
    expect(got.accounts[0].dir).toBeUndefined();
    const r = await post(".claude-acc2");
    expect(await r.json()).toEqual({ current: ".claude-acc2", applied: "next-lesson" });
    expect((await post(".claude-empty")).status).toBe(409);
    expect((await post("../etc")).status).toBe(400);
    expect(((await (await fetch(`${srv.url}/api/claude`)).json()) as { current: string }).current).toBe(".claude-acc2");
    await srv.close();
  });
});
