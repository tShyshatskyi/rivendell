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

  it("rejects non-POST on /mcp", async () => {
    const r = await fetch(`${srv.url}/mcp`);
    expect(r.status).toBe(405);
  });
});
