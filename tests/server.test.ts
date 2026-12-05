import { describe, it, expect, afterAll } from "vitest";
import { WebSocket } from "ws";
import { startServer } from "../src/server/index";

describe("server", () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  afterAll(async () => srv?.close());

  it("serves MCP tools over HTTP", async () => {
    srv = await startServer({ port: 0, dev: false, startAgent: false });
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    const init = await fetch(`${srv.url}/mcp`, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } } }),
    });
    expect(init.status).toBe(200);
    const list = await fetch(`${srv.url}/mcp`, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
    });
    const text = await list.text();
    expect(text).toContain("board_plot");
  });

  it("accepts a browser websocket and tolerates stray acks", async () => {
    const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
    const first = await new Promise<string>((resolve, reject) => {
      ws.once("message", (d) => resolve(d.toString()));
      ws.once("error", reject);
    });
    expect(JSON.parse(first)).toMatchObject({ t: "status" });
    ws.send(JSON.stringify({ t: "board_ack", reqId: "nope" }));
    ws.send("not json");
    await new Promise((r) => setTimeout(r, 50));
    expect(ws.readyState).toBe(WebSocket.OPEN);
    ws.close();
  });

  it("lists courses and serves materials of the active course only", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const root = mkdtempSync(path.join(tmpdir(), "kse-"));
    mkdirSync(path.join(root, "Macro", "Week 3"), { recursive: true });
    writeFileSync(path.join(root, "Macro", "Week 3", "Lecture5.pdf"), "%PDF-1.4 test");
    writeFileSync(path.join(root, "secret.txt"), "no");
    process.env.RIVENDELL_MATERIALS = root;

    const courses = await (await fetch(`${srv.url}/api/courses`)).json();
    expect(courses).toEqual([{ name: "Macro" }]);

    expect((await fetch(`${srv.url}/materials/Week%203/Lecture5.pdf`)).status).toBe(404); // no lesson yet

    const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ t: "start", topic: "IS-LM", course: "Macro" }));
    await new Promise((r) => setTimeout(r, 100));

    const ok = await fetch(`${srv.url}/materials/Week%203/Lecture5.pdf`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/pdf");
    expect(await ok.text()).toBe("%PDF-1.4 test");
    expect((await fetch(`${srv.url}/materials/..%2Fsecret.txt`)).status).toBe(404);
    ws.close();
  });

  it("refuses websocket connections from other websites", async () => {
    const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`, { headers: { origin: "https://evil.example" } });
    const result = await new Promise<string>((resolve) => {
      ws.once("open", () => resolve("open"));
      ws.once("error", () => resolve("refused"));
      ws.once("unexpected-response", () => resolve("refused"));
    });
    expect(result).toBe("refused");
    const own = new WebSocket(`${srv.url.replace("http", "ws")}/ws`, { headers: { origin: srv.url } });
    expect(await new Promise((r) => own.once("open", () => r("open")))).toBe("open");
    own.close();
  });

  it("refuses requests for a foreign Host (DNS rebinding)", async () => {
    const http = await import("node:http");
    const u = new URL(srv.url);
    const status = await new Promise<number>((resolve) => {
      http.get({ host: u.hostname, port: u.port, path: "/api/courses", headers: { host: "evil.example" } }, (res) => resolve(res.statusCode ?? 0));
    });
    expect(status).toBe(403);
  });

  it("checks a typed final answer instantly", async () => {
    const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
    const msgs: { t: string; [k: string]: unknown }[] = [];
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      msgs.push(m);
      if (m.t === "board") ws.send(JSON.stringify({ t: "board_ack", reqId: m.reqId }));
    });
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ t: "start", topic: "multiplier" }));
    await new Promise((r) => setTimeout(r, 100));
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    const rpc = (id: number, method: string, params: unknown) =>
      fetch(`${srv.url}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) }).then((r) => r.text());
    await rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } });
    await rpc(2, "tools/call", { name: "board_new_frame", arguments: { kind: "task", title: "k", answer: "5", answerLabel: "k =" } });
    await new Promise((r) => setTimeout(r, 100));
    const task = msgs.find((m) => m.t === "task");
    expect(task).toMatchObject({ t: "task", answerLabel: "k =" });

    ws.send(JSON.stringify({ t: "action", action: "check", frameId: task!.frameId, confidence: 2, answer: "1/(1-0.8)" }));
    await new Promise((r) => setTimeout(r, 100));
    const quick = msgs.find((m) => m.t === "chat" && (m.event as { kind: string }).kind === "quick");
    expect(quick).toMatchObject({ event: { kind: "quick", verdict: "correct" } });
    ws.close();
  });

  it("rejects non-POST on /mcp", async () => {
    const r = await fetch(`${srv.url}/mcp`);
    expect(r.status).toBe(405);
  });
});
