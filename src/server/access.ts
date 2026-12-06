// Who is asking: this PC itself, the student's own device through Tailscale, or someone who must be refused.
// Whoever reaches Rivendell drives the user's coding agent, so anything unexpected is forbidden.
import { execFile } from "node:child_process";
import type { IncomingHttpHeaders } from "node:http";

export type Access = "local" | "remote" | "forbidden";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function hostnameOf(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Only this machine's own pages may talk to the server (blocks DNS rebinding and other websites). */
export function isLocalHost(hostHeader: string | undefined): boolean {
  const h = hostnameOf(hostHeader);
  return h !== null && LOCAL_HOSTS.has(h);
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // non-browser clients (tests, scripts) send no Origin
  try {
    const u = new URL(origin);
    return (u.protocol === "http:" || u.protocol === "https:") && LOCAL_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

const PROXY_HEADERS = ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "forwarded", "tailscale-user-login", "tailscale-user-name"];

/** A request that came through a proxy (Tailscale Serve) — never treated as this PC, whatever its Host says. */
export function isForwarded(headers: IncomingHttpHeaders): boolean {
  return PROXY_HEADERS.some((h) => headers[h] !== undefined);
}

export function classifyRequest(h: { host?: string; origin?: string; forwarded: boolean }, remoteHost: string | null): Access {
  const host = hostnameOf(h.host);
  if (host === null) return "forbidden";
  const remote = remoteHost?.toLowerCase() ?? null;
  const remoteOrigin = (o: string | undefined) => o === undefined || (remote !== null && o.toLowerCase() === `https://${remote}`);

  if (LOCAL_HOSTS.has(host)) {
    if (h.forwarded) return remote !== null && remoteOrigin(h.origin) ? "remote" : "forbidden";
    return isAllowedOrigin(h.origin) ? "local" : "forbidden";
  }
  if (remote !== null && host === remote && remoteOrigin(h.origin)) return "remote";
  return "forbidden";
}

export function parseTailscaleStatus(json: string): string | null {
  try {
    const name = (JSON.parse(json) as { Self?: { DNSName?: unknown } }).Self?.DNSName;
    if (typeof name !== "string" || !name) return null;
    return name.replace(/\.$/, "").toLowerCase();
  } catch {
    return null;
  }
}

type Runner = (file: string, args: string[]) => Promise<string>;

const runFile: Runner = (file, args) =>
  new Promise((resolve, reject) =>
    execFile(file, args, { timeout: 3000, windowsHide: true }, (err, stdout) => (err ? reject(err) : resolve(stdout))),
  );

/** The PC's Tailscale name (`RIVENDELL_REMOTE_HOST` wins), or null when Tailscale isn't set up. */
export async function detectRemoteHost(run: Runner = runFile): Promise<string | null> {
  const env = process.env.RIVENDELL_REMOTE_HOST?.trim();
  if (env) return env.toLowerCase();
  const candidates = ["tailscale"];
  if (process.platform === "win32") candidates.push("C:\\Program Files\\Tailscale\\tailscale.exe");
  for (const file of candidates) {
    try {
      const host = parseTailscaleStatus(await run(file, ["status", "--json"]));
      if (host) return host;
    } catch {
      // not installed / not running: try the next place
    }
  }
  return null;
}
