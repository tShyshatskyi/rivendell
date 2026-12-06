import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-free-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
afterAll(() => srv.close());

type Msg = { t: string; [k: string]: unknown };
async function tab() {
  const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
  const msgs: Msg[] = [];
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString()) as Msg;
    msgs.push(m);
    // behave like the board: acknowledge ops, answer snapshots with the region asked for
    if (m.t === "board") ws.send(JSON.stringify({ t: "board_ack", reqId: m.reqId }));
    if (m.t === "snapshot_req") ws.send(JSON.stringify({ t: "snapshot", reqId: m.reqId, pngBase64: Buffer.from(JSON.stringify(m)).toString("base64") }));
  });
  await new Promise((r) => ws.once("open", r));
  const waitFor = async (pred: (m: Msg) => boolean) => {
    for (let i = 0; i < 100; i++) {
      const m = msgs.find(pred);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error("message never came");
  };
  return { ws, msgs, waitFor };
}

describe("checking without a task", () => {
  it("My space opens the student's own frame under everything and makes it the task to check", async () => {
    const t = await tab();
    t.ws.send(JSON.stringify({ t: "start", topic: "Multiplier" }));
    await t.waitFor((m) => m.t === "lesson");
    t.ws.send(JSON.stringify({ t: "my_space" }));
    const board = (await t.waitFor((m) => m.t === "board" && JSON.stringify(m.ops).includes('"space"'))) as unknown as { ops: { op: string; kind?: string; id?: string }[] };
    const frame = board.ops.find((o) => o.op === "frame")!;
    expect(frame.kind).toBe("space");
    expect(await t.waitFor((m) => m.t === "task")).toMatchObject({ frameId: frame.id });
    t.ws.close();
  });

  it("a check with no frame keeps the region, and the tutor's snapshot of 'work' shows exactly that region", async () => {
    const t = await tab();
    t.ws.send(JSON.stringify({ t: "start", topic: "Elasticity" }));
    await t.waitFor((m) => m.t === "lesson");
    const region = { x: 40, y: 900, w: 300, h: 200 };
    t.ws.send(JSON.stringify({ t: "action", action: "check", confidence: 2, region }));
    await t.waitFor((m) => m.t === "chat" && (m.event as { text?: string }).text === "Check my work (confidence 2/4)");

    const c = new Client({ name: "t", version: "0" });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
    const r = (await c.callTool({ name: "board_snapshot", arguments: { frameId: "work" } })) as { content: { data: string }[] };
    await c.close();
    const asked = JSON.parse(Buffer.from(r.content[0].data, "base64").toString()) as { frameId: string; region: unknown };
    expect(asked).toMatchObject({ frameId: "work", region });
    t.ws.close();
  });
});

describe("continuing a saved practice", () => {
  it("brings back the record, board, chat and plan; new frames go below the old ones", async () => {
    const t = await tab();
    t.ws.send(JSON.stringify({ t: "start", topic: "IS curve" }));
    const lesson = (await t.waitFor((m) => m.t === "lesson" && m.topic === "IS curve")) as unknown as { course: string; sessionId: string };
    const c = new Client({ name: "t", version: "0" });
    await c.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
    await c.callTool({ name: "plan_set", arguments: { items: [{ title: "Warm-up", minutes: 5, kind: "warmup" }, { title: "IS curve", minutes: 20, kind: "explain" }] } });
    await c.callTool({ name: "plan_done", arguments: { item: 1 } });
    t.ws.send(JSON.stringify({ t: "user", text: "why does it slope down?" }));
    const scene = {
      elements: [
        { id: "f1", type: "frame", name: "IS curve: goods market", x: 0, y: 0, width: 900, height: 500, isDeleted: false },
        { id: "pen", type: "freedraw", x: 50, y: 60, width: 30, height: 30, isDeleted: false },
      ],
      files: {},
    };
    expect((await fetch(`${srv.url}/api/lesson/board?session=${lesson.sessionId}`, { method: "PUT", body: JSON.stringify(scene) })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 1200)); // the record is written within a second

    t.ws.send(JSON.stringify({ t: "start", topic: "Something else" }));
    await t.waitFor((m) => m.t === "lesson" && m.topic === "Something else");
    t.msgs.length = 0;

    t.ws.send(JSON.stringify({ t: "resume", course: lesson.course, sessionId: lesson.sessionId }));
    expect(await t.waitFor((m) => m.t === "lesson")).toMatchObject({ sessionId: lesson.sessionId, topic: "IS curve" });
    const load = (await t.waitFor((m) => m.t === "board" && JSON.stringify(m.ops).includes('"load"'))) as unknown as { ops: { op: string; elements: { id: string }[] }[] };
    expect(load.ops[0].elements.map((e) => e.id)).toEqual(["f1", "pen"]);
    expect(t.msgs.some((m) => m.t === "chat" && (m.event as { text?: string }).text === "why does it slope down?")).toBe(true);
    const plan = (await t.waitFor((m) => m.t === "plan" && m.plan !== null)) as unknown as { plan: { items: { done: boolean }[] } };
    expect(plan.plan.items.map((i) => i.done)).toEqual([true, false]);

    const r = (await c.callTool({ name: "board_new_frame", arguments: { kind: "explain", title: "Shifts" } })) as { content: { text: string }[] };
    await c.close();
    expect(r.content[0].text).toContain("frame f2");
    const frameOp = t.msgs
      .filter((m) => m.t === "board")
      .flatMap((m) => m.ops as { op: string; id?: string; y?: number }[])
      .find((o) => o.op === "frame" && o.id === "f2")!;
    expect(frameOp.y).toBe(500 + 200);
    t.ws.close();
  });
});
