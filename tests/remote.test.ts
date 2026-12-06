import { mkdtempSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { startServer } from "../src/server/index";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rivendell-remote-"));
const HOST = "pc.tail1.ts.net";
const REMOTE = { host: HOST, "x-forwarded-for": "100.64.0.2" };

type Res = { status: number; body: string; headers: http.IncomingHttpHeaders };

describe("remote access", () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  let port = 0;
  beforeAll(async () => {
    srv = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: HOST });
    port = Number(new URL(srv.url).port);
  });
  afterAll(async () => srv?.close());

  const call = (method: string, p: string, headers: Record<string, string>, body?: unknown): Promise<Res> =>
    new Promise((resolve, reject) => {
      const data = body === undefined ? undefined : JSON.stringify(body);
      const r = http.request(
        { host: "127.0.0.1", port, path: p, method, headers: { ...headers, ...(data ? { "content-type": "application/json" } : {}) } },
        (res) => {
          let b = "";
          res.on("data", (c) => (b += c));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: b, headers: res.headers }));
        },
      );
      r.on("error", reject);
      r.end(data);
    });
  const pair = async (name: string) => {
    const start = await call("POST", "/api/pair/start", { host: "127.0.0.1" });
    const { code } = JSON.parse(start.body) as { code: string };
    const claim = await call("POST", "/api/pair/claim", REMOTE, { code, name });
    const cookie = String(claim.headers["set-cookie"]?.[0] ?? "").split(";")[0];
    return { claim, cookie };
  };
  const openWs = (headers: Record<string, string>) =>
    new Promise<{ ws: WebSocket; ok: boolean }>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers, origin: `https://${HOST}` });
      ws.once("open", () => resolve({ ws, ok: true }));
      ws.once("error", () => resolve({ ws, ok: false }));
    });

  it("refuses an unpaired device everything but the app and pairing", async () => {
    expect((await call("GET", "/api/courses", REMOTE)).status).toBe(401);
    expect((await call("GET", "/materials/x.pdf", REMOTE)).status).toBe(401);
    expect((await call("GET", "/api/ping", REMOTE)).body).toBe("rivendell");
    expect((await openWs(REMOTE)).ok).toBe(false);
  });

  it("starts pairing only on the PC itself", async () => {
    expect((await call("POST", "/api/pair/start", REMOTE)).status).toBe(401); // unpaired
    const r = await call("POST", "/api/pair/start", { host: "127.0.0.1" });
    expect(r.status).toBe(200);
    expect(JSON.parse(r.body).url).toMatch(new RegExp(`^https://${HOST.replace(/\./g, "\\.")}/pair#[A-Z2-9]{8}$`));
  });

  it("pairs a device and lets it in with its cookie", async () => {
    const { claim, cookie } = await pair("Tablet");
    expect(claim.status).toBe(200);
    expect(String(claim.headers["set-cookie"]?.[0])).toMatch(/rv_device=.+; Path=\/; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict/);
    expect((await call("GET", "/api/courses", { ...REMOTE, cookie })).status).toBe(200);
    const devices = JSON.parse((await call("GET", "/api/devices", { ...REMOTE, cookie })).body);
    expect(devices.map((d: { name: string }) => d.name)).toContain("Tablet");
    const { ws, ok } = await openWs({ ...REMOTE, cookie });
    expect(ok).toBe(true);
    ws.close();
  });

  it("refuses a wrong pairing code", async () => {
    const r = await call("POST", "/api/pair/claim", REMOTE, { code: "AAAAAAAA", name: "x" });
    expect(r.status).toBe(403);
    expect(JSON.parse(r.body).reason).toBe("invalid");
  });

  it("never lets a device reach the agent's endpoints", async () => {
    const { cookie } = await pair("Laptop");
    expect((await call("POST", "/mcp", { ...REMOTE, cookie }, {})).status).toBe(403);
    expect((await call("POST", "/api/pair/start", { ...REMOTE, cookie })).status).toBe(403); // paired, but not the PC
    expect((await call("POST", "/mcp-prep/abc", { ...REMOTE, cookie }, {})).status).toBe(403);
  });

  it("cuts a removed device's open connection at once", async () => {
    const { cookie, claim } = await pair("Old tablet");
    const id = JSON.parse(claim.body).device.id as string;
    const { ws, ok } = await openWs({ ...REMOTE, cookie });
    expect(ok).toBe(true);
    const closed = new Promise<number>((r) => ws.once("close", (code) => r(code)));
    expect((await call("DELETE", `/api/devices/${id}`, { host: "127.0.0.1" })).status).toBe(204);
    expect(await closed).toBe(4003);
    expect((await call("GET", "/api/courses", { ...REMOTE, cookie })).status).toBe(401);
  });

  it("serves the setup guide, even to a device that isn't paired yet", async () => {
    for (const h of [{ host: "127.0.0.1" }, REMOTE]) {
      const r = await call("GET", "/help/remote-access", h);
      expect(r.status).toBe(200);
      expect(r.body).toContain("tailscale serve");
    }
  });

  it("reports the remote address", async () => {
    const r = JSON.parse((await call("GET", "/api/remote", { host: "127.0.0.1" })).body);
    expect(r.host).toBe(HOST);
    expect(typeof r.serving).toBe("boolean");
  });
});
