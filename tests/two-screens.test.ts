import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-two-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, startAgent: false, remoteHost: null });
afterAll(() => srv.close());

type Msg = { t: string; [k: string]: unknown };
/** A screen; `edits` screens acknowledge board batches like the real board does, then sync what they have. */
async function screen(asBoard: boolean) {
  const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws${asBoard ? "?role=board" : ""}`);
  const msgs: Msg[] = [];
  ws.on("message", (d) => {
    const m = JSON.parse(d.toString()) as Msg;
    msgs.push(m);
    if (m.t === "board") ws.send(JSON.stringify({ t: "board_ack", reqId: m.reqId }));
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
  const role = () => [...msgs].reverse().find((m) => m.t === "role")?.role;
  return { ws, msgs, waitFor, role, send: (m: object) => ws.send(JSON.stringify(m)) };
}
const tutor = async () => {
  const c = new Client({ name: "t", version: "0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
  return c;
};

describe("a PC and a tablet together", () => {
  it("the tablet gets the tutor's drawings, the PC a mirror of what the tablet has, and the board comes back to the PC", async () => {
    const pc = await screen(false);
    await pc.waitFor((m) => m.t === "role");
    expect(pc.role()).toBe("full");
    pc.send({ t: "start", topic: "Multiplier" });
    await pc.waitFor((m) => m.t === "lesson");

    const pad = await screen(true);
    await pad.waitFor((m) => m.t === "role");
    expect(pad.role()).toBe("board");
    await pc.waitFor((m) => m.t === "role" && m.role === "desk");
    expect(pc.role()).toBe("desk");
    expect(pad.msgs.some((m) => m.t === "lesson")).toBe(true); // it knows the lesson too

    const c = await tutor();
    await c.callTool({ name: "board_new_frame", arguments: { kind: "task", title: "Try it" } });
    const batch = (await pad.waitFor((m) => m.t === "board" && m.reqId !== "replay")) as unknown as { reqId: string };
    expect(pc.msgs.some((m) => m.t === "board" && m.reqId !== "replay")).toBe(false); // the desk doesn't draw
    expect(await pc.waitFor((m) => m.t === "follow")).toMatchObject({ frameId: "f1" });
    expect(await pc.waitFor((m) => m.t === "task")).toMatchObject({ frameId: "f1" });

    // the student writes on the tablet; the PC sees it
    const pen = { id: "pen", type: "freedraw", version: 2, isDeleted: false };
    pad.send({ t: "sync", elements: [{ id: "f1", type: "frame", version: 1, isDeleted: false }, pen], after: batch.reqId });
    expect(await pc.waitFor((m) => m.t === "mirror" && !m.reset)).toMatchObject({ elements: [{ id: "f1" }, pen] });
    // the desk can't overwrite the board
    pc.send({ t: "sync", elements: [{ id: "pen", type: "freedraw", version: 9, isDeleted: true }] });

    // a Check pressed on the tablet reaches the lesson
    pad.send({ t: "action", action: "check", frameId: "f1", confidence: 3 });
    await pc.waitFor((m) => m.t === "chat" && (m.event as { text?: string }).text === "Check my work (confidence 3/4)");

    // the tablet goes away: the PC gets the board back with the student's stroke
    pad.ws.close();
    await pc.waitFor((m) => m.t === "role" && m.role === "full");
    const replay = (await pc.waitFor((m) => m.t === "board" && m.reqId === "replay" && JSON.stringify(m.ops).includes('"pen"'))) as unknown as { ops: { op: string; elements?: { id: string; isDeleted: boolean }[] }[] };
    const loaded = replay.ops.filter((o) => o.op === "load").at(-1)!;
    expect(loaded.elements!.find((e) => e.id === "pen")!.isDeleted).toBe(false);

    await c.callTool({ name: "board_new_frame", arguments: { kind: "explain", title: "Next idea" } });
    await pc.waitFor((m) => m.t === "board" && JSON.stringify(m.ops).includes("Next idea"));
    await c.close();
    pc.ws.close();
  });
});
