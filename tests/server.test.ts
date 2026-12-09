import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it, expect, afterAll } from "vitest";
import { WebSocket } from "ws";
import { startServer } from "../src/server/index";

// keep tests out of the real ~/Rivendell library
process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rivendell-home-"));
process.env.RIVENDELL_PREFETCH = "1"; // these tests cover the step-ahead helper, which is off by default

describe("server", () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  afterAll(async () => srv?.close());

  it("serves MCP tools over HTTP", async () => {
    srv = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: null });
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

  it("keeps the lesson's flashcards for practice on the course page, with their topic and grades", async () => {
    const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ t: "start", topic: "cards topic" }));
    await new Promise((r) => setTimeout(r, 100));
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    const rpc = (id: number, method: string, params: unknown) =>
      fetch(`${srv.url}/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) }).then((r) => r.text());
    await rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } });
    await rpc(2, "tools/call", { name: "cards_add", arguments: { cards: [{ front: "Q1", back: "A1" }] } });
    const url = `${srv.url}/api/library/courses/quick-lessons/cards`;
    const { cards } = (await (await fetch(url)).json()) as { cards: { id: string; front: string; topic?: string; last: string | null }[] };
    expect(cards).toEqual([expect.objectContaining({ front: "Q1", topic: "cards topic", last: null })]);
    const r = await fetch(`${url}/${cards[0].id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grade: "again" }) });
    expect(r.status).toBe(204);
    expect((await fetch(`${url}/${cards[0].id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grade: "meh" }) })).status).toBe(400);
    expect((await fetch(`${url}/c999`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grade: "good" }) })).status).toBe(404);
    const again = (await (await fetch(url)).json()) as { cards: { last: string | null }[] };
    expect(again.cards[0].last).toBe("again");
    ws.close();
  });

  it("plays a prepared next step instantly on Next", async () => {
    const rpcAt = (endpoint: string) => {
      const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
      let id = 0;
      return (method: string, params: unknown) =>
        fetch(endpoint, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) }).then((r) => r.text());
    };
    const prepUrls: string[] = [];
    const s2 = await startServer({
      port: 0,
      dev: false,
      startAgent: false,
      remoteHost: null,
      prepAgent: (mcpUrl) => ({
        start: async () => {},
        stop: () => {},
        send: async () => {
          prepUrls.push(mcpUrl);
          const rpc = rpcAt(mcpUrl);
          await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "prep", version: "0" } });
          const tool = (name: string, args: unknown) => rpc("tools/call", { name, arguments: args });
          await tool("board_new_frame", { kind: "explain", title: "Next idea" });
          await tool("board_text", { text: "k = 1/(1-MPC)" });
          await tool("board_new_frame", { kind: "task", title: "Practice", answer: "5", answerLabel: "k =" });
          await tool("packet_finish", { chat: "Now the multiplier.", reference: "k = 5" });
        },
      }),
    });
    const ws = new WebSocket(`${s2.url.replace("http", "ws")}/ws`);
    const msgs: { t: string; [k: string]: unknown }[] = [];
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      msgs.push(m);
      if (m.t === "board") ws.send(JSON.stringify({ t: "board_ack", reqId: m.reqId }));
    });
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify({ t: "start", topic: "prefetch topic" }));
    await new Promise((r) => setTimeout(r, 100));
    const main = rpcAt(`${s2.url}/mcp`);
    await main("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } });
    await main("tools/call", { name: "board_new_frame", arguments: { kind: "task", title: "First task" } });
    s2.prefetchNow();
    await new Promise((r) => setTimeout(r, 400));
    expect(prepUrls[0]).toMatch(/\/mcp-prep\/1-/);
    expect((await fetch(prepUrls[0], { method: "POST", body: "{}" })).status).toBe(404); // stale after finishing

    msgs.length = 0;
    ws.send(JSON.stringify({ t: "action", action: "next" }));
    await new Promise((r) => setTimeout(r, 150));
    const board = msgs.find((m) => m.t === "board") as unknown as { ops: { op: string; id?: string; x?: number; y?: number; frameId?: string }[] };
    const frame = board.ops.find((o) => o.op === "frame" && o.id === "p1-f1")!;
    expect(frame.x).toBe(0);
    expect(frame.y).toBeGreaterThan(0); // a new row: below the first task and its work frame
    expect(board.ops.at(-1)).toEqual({ op: "focus", frameId: "p1-f1" });
    expect(msgs.some((m) => m.t === "chat" && (m.event as { text?: string }).text?.startsWith("Now the multiplier."))).toBe(true);
    expect(msgs.find((m) => m.t === "task")).toMatchObject({ frameId: "p1-f2", answerLabel: "k =" });

    ws.send(JSON.stringify({ t: "action", action: "check", frameId: "p1-f2", confidence: 3, answer: "5" }));
    await new Promise((r) => setTimeout(r, 100));
    expect(msgs.some((m) => m.t === "chat" && (m.event as { kind: string; verdict?: string }).verdict === "correct")).toBe(true);
    ws.close();
    await s2.close();
  });

  it("tells the browser the course's Ent stage (an acorn for a new course) and replays it on reconnect", async () => {
    const open = () => {
      const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
      const msgs: { t: string; [k: string]: unknown }[] = [];
      ws.on("message", (d) => msgs.push(JSON.parse(d.toString())));
      return { ws, msgs, ready: new Promise((r) => ws.once("open", r)) };
    };
    const a = open();
    await a.ready;
    a.ws.send(JSON.stringify({ t: "start", topic: "ent stage topic" }));
    await new Promise((r) => setTimeout(r, 100));
    expect(a.msgs.find((m) => m.t === "ent")).toEqual({ t: "ent", stage: 1, awayDays: 0 });
    const b = open();
    await b.ready;
    await new Promise((r) => setTimeout(r, 100));
    expect(b.msgs.find((m) => m.t === "ent")).toEqual({ t: "ent", stage: 1, awayDays: 0 });
    b.ws.close();
  });

  it("rejects non-POST on /mcp", async () => {
    const r = await fetch(`${srv.url}/mcp`);
    expect(r.status).toBe(405);
  });
});
