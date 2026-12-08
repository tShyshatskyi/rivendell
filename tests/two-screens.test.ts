import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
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
    expect(await pc.waitFor((m) => m.t === "follow")).toMatchObject({ frameId: "f1" }); // the task, with its work frame under it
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

describe("the task card, choices and slides", () => {
  it("a choice question reaches every screen; a click answers it once", async () => {
    const pc = await screen(false);
    pc.send({ t: "start", topic: "Multiplier" });
    await pc.waitFor((m) => m.t === "lesson" && m.topic === "Multiplier");
    const c = await tutor();
    await c.callTool({ name: "ask_choice", arguments: { question: "If MPC rises, k…", options: ["rises", "falls"], answer: 0, why: "Because." } });
    expect(await pc.waitFor((m) => m.t === "task_card" && m.card !== null)).toMatchObject({ card: { choices: ["rises", "falls"] } });
    pc.send({ t: "choice", index: 0 });
    pc.send({ t: "choice", index: 1 }); // a second click changes nothing
    await pc.waitFor((m) => m.t === "chat" && (m.event as { text?: string }).text === "My answer: A) rises");
    await new Promise((r) => setTimeout(r, 100));
    expect(pc.msgs.filter((m) => m.t === "chat" && String((m.event as { text?: string }).text).startsWith("My answer")).length).toBe(1);
    // a new screen gets the card too
    const late = await screen(false);
    expect(await late.waitFor((m) => m.t === "task_card")).toMatchObject({ card: { picked: 0 } });
    await c.close();
    late.ws.close();
  });

  it("lists the lesson's slides without answer keys and puts a page on the board in its own frame", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "rv-mat-"));
    mkdirSync(path.join(root, "Macro", "Lectures"), { recursive: true });
    writeFileSync(path.join(root, "Macro", "Lectures", "Lecture 5 IS-LM.pdf"), "%PDF-1.4 test");
    writeFileSync(path.join(root, "Macro", "Lectures", "Seminar 4 answers.pdf"), "%PDF-1.4 test");
    process.env.RIVENDELL_MATERIALS = root;
    const pc = await screen(false);
    pc.send({ t: "start", topic: "IS-LM", course: "Macro" });
    await pc.waitFor((m) => m.t === "lesson" && m.topic === "IS-LM");
    const list = (await (await fetch(`${srv.url}/api/lesson/materials`)).json()) as { items: { path: string }[] };
    expect(list.items.map((i) => i.path)).toEqual(["Lectures/Lecture 5 IS-LM.pdf"]);

    pc.send({ t: "slide_to_board", file: "Lectures/Seminar 4 answers.pdf", page: 1 }); // refused: an answer key
    pc.send({ t: "slide_to_board", file: "../secret.pdf", page: 1 }); // refused: outside the course
    pc.send({ t: "slide_to_board", file: "Lectures/Lecture 5 IS-LM.pdf", page: 3 });
    const b = (await pc.waitFor((m) => m.t === "board" && JSON.stringify(m.ops).includes('"pdf"'))) as unknown as { ops: { op: string; title?: string; page?: number }[] };
    expect(b.ops.find((o) => o.op === "frame")!.title).toBe("Lecture 5 IS-LM, p. 3");
    expect(b.ops.find((o) => o.op === "pdf")!.page).toBe(3);
    await new Promise((r) => setTimeout(r, 100));
    expect(pc.msgs.filter((m) => m.t === "board" && JSON.stringify(m.ops).includes('"pdf"')).length).toBe(1);
    delete process.env.RIVENDELL_MATERIALS;
    pc.ws.close();
  });
});
