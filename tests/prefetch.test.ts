import { describe, it, expect } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { RecordingHub } from "../src/server/recording";
import { Prefetcher, shiftPacket, shownNote, transcriptOf, registerPrepTools, type Packet, type PrepAgent } from "../src/server/prefetch";
import { registerBoardTools } from "../src/server/mcp/tools";
import { FrameLayout } from "../src/server/layout";

async function connect(hub: RecordingHub) {
  const server = new McpServer({ name: "prep", version: "0" });
  registerBoardTools(server, hub);
  registerPrepTools(server, hub);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "t", version: "0" });
  await client.connect(b);
  return client;
}
const call = (c: Client, name: string, args: Record<string, unknown>) =>
  c.callTool({ name, arguments: args }) as Promise<{ isError?: boolean; content: { text?: string }[] }>;

describe("RecordingHub", () => {
  it("records ops instead of sending them, with prefixed frame ids", async () => {
    const hub = new RecordingHub("p1-");
    const c = await connect(hub);
    await call(c, "board_new_frame", { kind: "explain", title: "Multiplier" });
    await call(c, "board_text", { text: "k = 1/(1-MPC)" });
    await call(c, "board_new_frame", { kind: "task", title: "Try it", answer: "5", answerLabel: "k =" });
    const snap = await call(c, "board_snapshot", {});
    expect(snap.isError).toBe(true);
    expect(hub.layout.all().map((f) => f.id)).toEqual(["p1-f1", "p1-f2", "p1-f3"]); // the task's work frame too
    expect(hub.ops.some((o) => o.op === "elements")).toBe(true);
    expect(hub.taskFrameId).toBe("p1-f2");
    await call(c, "packet_finish", { chat: "Here is the multiplier.", reference: "k = 1/(1-0.8) = 5" });
    expect(hub.finished).toMatchObject({ chat: "Here is the multiplier.", reference: "k = 1/(1-0.8) = 5" });
  });
});

describe("shiftPacket", () => {
  it("moves every positioned op and frame right by dx", () => {
    const p: Packet = {
      ops: [
        { op: "frame", id: "p1-f1", kind: "explain", title: "A", x: 0, y: 0, w: 1400, h: 900 },
        { op: "elements", frameId: "p1-f1", skeleton: [{ type: "text", x: 40, y: 40, text: "hi" }, { type: "arrow", x: 10, y: 5, points: [[0, 0], [5, 5]] }] },
        { op: "image", frameId: "p1-f1", id: "i", svg: "<svg/>", x: 40, y: 100, w: 10, h: 10 },
        { op: "mermaid", frameId: "p1-f1", code: "flowchart LR", x: 50, y: 60 },
        { op: "pdf", frameId: "p1-f1", id: "s", url: "/m", page: 1, x: 60, y: 70, w: 5, h: 5 },
        { op: "focus", frameId: "p1-f1" },
        { op: "shift", fromY: 300, dy: 50 },
      ],
      frames: new FrameLayout({ idPrefix: "p1-" }).all().slice(),
      chat: "c",
    };
    const s = shiftPacket(p, 3200);
    const ys = s.ops.map((o) => ("y" in o ? o.y : "fromY" in o ? o.fromY : null));
    expect(ys).toEqual([3200, null, 3300, 3260, 3270, null, 3500]);
    const sk = (s.ops[1] as { skeleton: { y: number; points?: number[][] }[] }).skeleton;
    expect(sk.map((e) => e.y)).toEqual([3240, 3205]);
    expect(sk[1].points).toEqual([[0, 0], [5, 5]]); // relative points untouched
    expect((p.ops[0] as { y: number }).y).toBe(0); // original not mutated
  });
});

describe("FrameLayout import", () => {
  it("imports shifted frames and continues after them", () => {
    const main = new FrameLayout();
    main.newFrame("explain", "a");
    const prep = new FrameLayout({ idPrefix: "p1-" });
    prep.newFrame("explain", "b");
    prep.newFrame("task", "c");
    const dy = main.nextFrameY;
    main.importFrames(prep.all().map((f) => ({ ...f, y: f.y + dy })));
    const c = main.get("p1-f2")!;
    expect(c.y).toBe(dy + prep.get("p1-f2")!.y);
    expect(main.workOf("p1-f2")).toBeTruthy(); // came along with its task
    const b = main.get("p1-f1")!;
    expect(main.newFrame("explain", "d").y).toBe(b.y + b.h + 200); // the notes go on below the notes, the task is beside them
    expect(main.newFrame("explain", "e").id).toBe("f3"); // own ids keep counting, no clash with p1-
  });
});

describe("transcript and note", () => {
  it("joins streamed agent chunks and user turns, keeping the end", () => {
    const t = transcriptOf([
      { kind: "user", text: "Teach me IS-LM" },
      { kind: "agent_text", id: "turn-1", text: "The IS curve " },
      { kind: "tool", id: "x", title: "board_plot", status: "completed" },
      { kind: "agent_text", id: "turn-1", text: "slopes down." },
    ]);
    expect(t).toBe("Student: Teach me IS-LM\nTutor: The IS curve slopes down.");
  });

  it("tells the main tutor what was shown", () => {
    const note = shownNote({ ops: [], frames: [], chat: "Now the LM curve.", taskFrameId: "p1-f2", taskTitle: "Shift LM", reference: "r rises" }, ["Money market", "Shift LM"]);
    expect(note).toContain("[SHOWN]");
    expect(note).toContain("Money market");
    expect(note).toContain("frame p1-f2");
    expect(note).toContain("r rises");
  });
});

function fakeAgent(onPrompt: (hub: RecordingHub) => Promise<void> | void, opts: { failStart?: boolean } = {}) {
  const made: { stopped: boolean; prompts: string[] }[] = [];
  let pf: Prefetcher;
  const factory = (token: string): PrepAgent => {
    const rec = { stopped: false, prompts: [] as string[] };
    made.push(rec);
    return {
      start: async () => {
        if (opts.failStart) throw new Error("no agent");
      },
      send: async (text) => {
        rec.prompts.push(text);
        const hub = pf.hubFor(token);
        if (hub) await onPrompt(hub);
      },
      stop: () => {
        rec.stopped = true;
      },
    };
  };
  pf = new Prefetcher(factory, { timeoutMs: 1000 });
  return { pf, made };
}

const tick = () => new Promise((r) => setTimeout(r, 20));

describe("Prefetcher", () => {
  it("prepares a packet in a helper session and hands it over once", async () => {
    const { pf, made } = fakeAgent(async (hub) => {
      const f = hub.layout.newFrame("explain", "Next idea");
      await hub.apply([{ op: "frame", id: f.id, kind: "explain", title: f.title, x: f.x, y: 0, w: f.w, h: f.h }]);
      const t = hub.layout.newFrame("task", "Practice");
      hub.answers.set(t.id, { answer: "5", label: "k =" });
      hub.taskFrameId = t.id;
      hub.finish({ chat: "Next: the multiplier.", reference: "5" });
    });
    pf.start("Student: hi");
    await tick();
    expect(pf.state).toBe("ready");
    const p = pf.take()!;
    expect(p.chat).toBe("Next: the multiplier.");
    expect(p.frames.map((f) => f.title)).toEqual(["Next idea", "Practice", "Your work"]);
    expect(p.taskFrameId).toBe(p.frames[1].id);
    expect(p.answer).toEqual({ answer: "5", label: "k =" });
    expect(made[0].prompts[0]).toContain("Student: hi");
    expect(made[0].stopped).toBe(true);
    expect(pf.take()).toBeNull();
  });

  it("Next before the packet is ready: returns null and abandons the helper", async () => {
    const { pf, made } = fakeAgent(() => new Promise(() => {})); // never finishes
    pf.start("x");
    await tick();
    expect(pf.state).toBe("preparing");
    expect(pf.take()).toBeNull();
    expect(made[0].stopped).toBe(true);
    expect(pf.state).toBe("idle");
  });

  it("a helper that cannot start leaves the lesson alone", async () => {
    const { pf } = fakeAgent(() => {}, { failStart: true });
    pf.start("x");
    await tick();
    expect(pf.state).toBe("idle");
    expect(pf.take()).toBeNull();
  });

  it("gives up after the timeout", async () => {
    const { made } = fakeAgent(() => {});
    const pf2 = new Prefetcher(
      (token) => ({ start: async () => {}, send: async () => {}, stop: () => void made.push({ stopped: true, prompts: [token] }) }),
      { timeoutMs: 30 },
    );
    pf2.start("x");
    await new Promise((r) => setTimeout(r, 80));
    expect(pf2.state).toBe("idle");
    expect(made.some((m) => m.stopped)).toBe(true);
  });

  it("a stale helper's token stops working after a new start", async () => {
    const { pf } = fakeAgent(() => new Promise(() => {}));
    pf.start("a");
    await tick();
    const first = pf.currentToken!;
    pf.start("b");
    await tick();
    expect(pf.hubFor(first)).toBeNull();
    expect(pf.hubFor(pf.currentToken!)).not.toBeNull();
  });
});
