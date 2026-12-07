import { describe, it, expect, beforeEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { BoardHub } from "../src/server/hub";
import { registerBoardTools, tableLatex } from "../src/server/mcp/tools";
import type { BoardOp, ServerMsg } from "../src/shared/protocol";

type FakeBrowser = { ops: BoardOp[]; ackError?: string; silent?: boolean };

function attachFake(hub: BoardHub, b: FakeBrowser) {
  return hub.attach((m: ServerMsg) => {
    if (b.silent) return;
    queueMicrotask(() => {
      if (m.t === "board") {
        b.ops.push(...m.ops);
        hub.receive({ t: "board_ack", reqId: m.reqId, error: b.ackError });
      } else if (m.t === "snapshot_req") {
        hub.receive({ t: "snapshot", reqId: m.reqId, pngBase64: "UE5HREFUQQ==", bounds: { x: 0, y: 0, w: 1000, h: 500 } });
      }
    });
  });
}

async function connect(hub: BoardHub) {
  const server = new McpServer({ name: "rivendell", version: "0.1.0" });
  registerBoardTools(server, hub);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);
  return client;
}

type ToolResult = { isError?: boolean; content: { type: string; text?: string; data?: string; mimeType?: string }[] };
const call = async (c: Client, name: string, args: Record<string, unknown>) =>
  (await c.callTool({ name, arguments: args })) as unknown as ToolResult;
const text = (r: ToolResult) => (r.content as { type: string; text?: string }[]).map((p) => p.text ?? "").join("\n");

describe("board MCP tools", () => {
  let hub: BoardHub;
  let browser: FakeBrowser;
  let client: Client;

  beforeEach(async () => {
    hub = new BoardHub({ timeoutMs: 2000 });
    browser = { ops: [] };
    attachFake(hub, browser);
    client = await connect(hub);
  });

  it("lists the tools", async () => {
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(
      ["board_annotate", "board_clear", "board_mark", "board_math", "board_mermaid", "board_new_frame", "board_plot", "board_shapes", "board_slide", "board_snapshot", "board_table", "board_text", "cards_add", "materials_list", "materials_read", "ask_choice", "task_part_done"].sort(),
    );
  });

  it("board_new_frame emits frame + focus and returns the id", async () => {
    const r = await call(client, "board_new_frame", { kind: "explain", title: "AD-AS" });
    expect(r.isError).toBeFalsy();
    expect(r.content[0].text).toMatch(/frame f1/);
    expect(browser.ops.map((o) => o.op)).toEqual(["frame", "focus"]);
  });

  it("board_plot emits an image op into the latest frame", async () => {
    await call(client, "board_new_frame", { kind: "explain", title: "x" });
    const r = await call(client, "board_plot", { spec: { xRange: [0, 10], yRange: [0, 10], curves: [{ expr: "10-x", label: "AD" }] } });
    expect(r.isError).toBeFalsy();
    const img = browser.ops.find((o) => o.op === "image");
    expect(img && img.op === "image" && img.svg.startsWith("<svg")).toBe(true);
    expect(img && img.op === "image" && img.frameId).toBe("f1");
  });

  it("grows the frame when plots overflow it", async () => {
    await call(client, "board_new_frame", { kind: "explain", title: "x" });
    const spec = { xRange: [0, 10], yRange: [0, 10], curves: [{ expr: "x" }], width: 1300, height: 600 };
    await call(client, "board_plot", { spec });
    await call(client, "board_plot", { spec });
    const frames = browser.ops.filter((o) => o.op === "frame");
    const last = frames.at(-1)!;
    expect(frames.length).toBeGreaterThanOrEqual(2);
    expect(last.op === "frame" && last.h).toBeGreaterThanOrEqual(40 + 600 + 40 + 600 + 40); // two plots, one under the other
  });

  it("board_plot with a bad expression errors and draws nothing", async () => {
    await call(client, "board_new_frame", { kind: "explain", title: "x" });
    const before = browser.ops.length;
    const r = await call(client, "board_plot", { spec: { xRange: [0, 10], yRange: [0, 10], curves: [{ expr: "10-" }] } });
    expect(r.isError).toBe(true);
    expect(browser.ops.length).toBe(before);
  });

  it("drawing with no frame creates an explain frame first", async () => {
    const r = await call(client, "board_text", { text: "hello" });
    expect(r.isError).toBeFalsy();
    expect(browser.ops[0].op).toBe("frame");
  });

  it("board_snapshot of a task looks at the task and its work frame together", async () => {
    await call(client, "board_new_frame", { kind: "task", title: "Task 1" });
    const regions: unknown[] = [];
    hub.attach((m: ServerMsg) =>
      queueMicrotask(() => {
        if (m.t === "board") hub.receive({ t: "board_ack", reqId: m.reqId });
        else if (m.t === "snapshot_req") {
          regions.push(m.region);
          hub.receive({ t: "snapshot", reqId: m.reqId, pngBase64: "UkVHSU9O" });
        }
      }),
    );
    await call(client, "board_snapshot", {});
    expect(regions[0]).toEqual(hub.layout.taskBox("f1"));
    expect((regions[0] as { x: number }).x).toBeLessThan(0); // the work frame is on the left
  });

  it("board_snapshot returns the png as image content", async () => {
    await call(client, "board_new_frame", { kind: "task", title: "Task 1" });
    const r = await call(client, "board_snapshot", {});
    expect(r.content[0]).toMatchObject({ type: "image", data: "UE5HREFUQQ==", mimeType: "image/png" });
  });

  it("board_snapshot of a frame gone missing on the board: looks where it was and puts it back", async () => {
    await call(client, "board_new_frame", { kind: "explain", title: "Idea 1" });
    const reqs: unknown[] = [];
    hub.attach((m: ServerMsg) =>
      queueMicrotask(() => {
        if (m.t === "board") {
          browser.ops.push(...m.ops);
          hub.receive({ t: "board_ack", reqId: m.reqId });
        } else if (m.t === "snapshot_req") {
          reqs.push(m.region);
          hub.receive(m.region ? { t: "snapshot", reqId: m.reqId, pngBase64: "UkVHSU9O" } : { t: "snapshot", reqId: m.reqId, error: `Frame ${m.frameId} is not on the board` });
        }
      }),
    );
    browser.ops = [];
    const r = await call(client, "board_snapshot", { frameId: "f1" });
    expect(r.isError).toBeFalsy();
    expect(r.content[0]).toMatchObject({ type: "image", data: "UkVHSU9O" });
    expect(reqs[1]).toMatchObject({ x: expect.any(Number), w: expect.any(Number) });
    expect(browser.ops.some((o) => o.op === "frame")).toBe(true);
  });

  it("board_mark puts a teacher's marks on the student's work, where the snapshot showed it", async () => {
    await call(client, "board_new_frame", { kind: "task", title: "Task 1" });
    const before = await call(client, "board_mark", { marks: [{ box: [0.1, 0.2, 0.3, 0.4], kind: "circle" }] });
    expect(before.isError).toBe(true); // it has to look first
    await call(client, "board_snapshot", {});
    browser.ops = [];
    const r = await call(client, "board_mark", {
      marks: [
        { box: [0.1, 0.2, 0.3, 0.4], kind: "circle", label: "1: 1/0.2 = 5" },
        { box: [0.5, 0.6, 0.9, 0.7], kind: "underline", color: "orange" },
        { box: [0.5, 0.8, 0.6, 0.9], kind: "tick", color: "green" },
      ],
    });
    expect(r.isError).toBeFalsy();
    const op = browser.ops.find((o) => o.op === "elements");
    expect(op && op.op === "elements" && op.frameId).toBe(null); // the task and its work frame: in neither
    const sk = (op && op.op === "elements" ? op.skeleton : []) as { type: string; x: number; y: number; width?: number; text?: string; strokeColor?: string }[];
    const ring = sk.find((e) => e.type === "ellipse")!;
    // box 100..300 × 100..200 on the board, with a margin
    expect(ring.x).toBeLessThan(100);
    expect(ring.x + ring.width!).toBeGreaterThan(300);
    expect(ring.strokeColor).toBe("#e03131");
    expect(sk.find((e) => e.type === "text" && e.text?.includes("1/0.2"))!.x).toBeGreaterThan(300);
    expect(sk.some((e) => e.type === "line" && e.strokeColor === "#f08c00")).toBe(true);
    expect(sk.some((e) => e.type === "text" && e.text === "✓")).toBe(true);
  });

  it("a task's statement and parts stand at the top of its frame", async () => {
    browser.ops = [];
    await call(client, "board_new_frame", { kind: "task", title: "Tax", statement: "Qd = 30 − P, Qs = 2P − 6, t = 6.", parts: ["Find Pb", "Find the buyer's share"] });
    const els = browser.ops.filter((o) => o.op === "elements") as { skeleton: { text?: string }[] }[];
    expect(els[0].skeleton[0].text).toMatch(/^Qd = 30 − P[\s\S]*a\) Find Pb[\s\S]*b\) Find the buyer/);
  });

  it("board_plot refuses a graph whose labels disagree with it, and tells the tutor what a right one shows", async () => {
    await call(client, "board_new_frame", { kind: "explain", title: "Tax wedge" });
    browser.ops = [];
    const curves = [{ expr: "20 - x", label: "Demand" }, { expr: "x", label: "S" }, { expr: "x + 5", label: "S + t" }];
    const bad = await call(client, "board_plot", { spec: { xRange: [0, 14], yRange: [0, 20], curves, points: [{ x: 7.5, y: 12.5, label: "Pb = 11" }] } });
    expect(bad.isError).toBe(true);
    expect(text(bad)).toMatch(/says 11/);
    expect(browser.ops.some((o) => o.op === "image")).toBe(false);
    const good = await call(client, "board_plot", { spec: { xRange: [0, 14], yRange: [0, 20], curves, points: [{ x: 7.5, y: 12.5, label: "Pb = 12.5" }] } });
    expect(good.isError).toBeFalsy();
    expect(text(good)).toMatch(/Demand and S \+ t cross at \(7\.5, 12\.5\)/);
    expect(browser.ops.some((o) => o.op === "image")).toBe(true);
  });

  it("board_table draws a table (blank cells for the student to fill)", async () => {
    await call(client, "board_new_frame", { kind: "task", title: "Schedule" });
    browser.ops = [];
    const r = await call(client, "board_table", { header: ["P", "Q_d"], rows: [["10", "100"], ["12", ""]] });
    expect(r.isError).toBeFalsy();
    expect(browser.ops.some((o) => o.op === "image")).toBe(true);
  });

  it("tableLatex: text cells are escaped, $…$ cells are math, empty cells leave room", () => {
    const t = tableLatex(["Price, $", "Tax & cost"], [["$P^*$", ""]]);
    expect(t).toContain("\\textbf{Price, \\$}");
    expect(t).toContain("\\&");
    expect(t).toContain("P^*");
    expect(t).toContain("\\phantom");
  });

  it("board_shapes becomes a mermaid flowchart", async () => {
    await call(client, "board_new_frame", { kind: "explain", title: "x" });
    await call(client, "board_shapes", {
      nodes: [{ id: "A", label: "Rate up" }, { id: "B", label: "Investment down" }],
      edges: [{ from: "A", to: "B", label: "cost of borrowing" }],
    });
    const m = browser.ops.find((o) => o.op === "mermaid");
    expect(m && m.op === "mermaid" && m.code).toContain("A -->|cost of borrowing| B");
  });

  it("board_annotate writes into the feedback frame under the task", async () => {
    await call(client, "board_new_frame", { kind: "task", title: "T" });
    const r = await call(client, "board_annotate", { frameId: "f1", notes: [{ text: "Sign error in step 2", color: "red" }] });
    expect(r.isError).toBeFalsy();
    const frames = browser.ops.filter((o) => o.op === "frame");
    expect(frames.at(-1)).toMatchObject({ kind: "feedback" });
  });

  it("an ack error comes back as a tool error", async () => {
    await call(client, "board_new_frame", { kind: "explain", title: "x" });
    browser.ackError = "Mermaid parse error";
    const r = await call(client, "board_mermaid", { code: "graph LR; A--" });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toContain("Mermaid parse error");
  });
});

describe("materials tools", () => {
  it("lists materials and shows a slide page as a pdf op", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const dir = mkdtempSync(path.join(tmpdir(), "course-"));
    mkdirSync(path.join(dir, "Week 3"));
    writeFileSync(path.join(dir, "Week 3", "BA_Macro1_Lecture5.pdf"), "%PDF");
    writeFileSync(path.join(dir, "Week 3", "Seminar5_answers.pdf"), "%PDF");
    writeFileSync(path.join(dir, "Week 3", "notes.md"), "# IS-LM notes\nIS slopes down.");

    const hub = new BoardHub({ timeoutMs: 2000 });
    const browser: FakeBrowser = { ops: [] };
    attachFake(hub, browser);
    hub.course = { name: "Macro", dir };
    const client = await connect(hub);

    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain("materials_list");
    expect(names).toContain("board_slide");

    const list = await call(client, "materials_list", {});
    expect(list.content[0].text).toContain("Week 3/BA_Macro1_Lecture5.pdf [lecture]");
    expect(list.content[0].text).toContain("[answers]");

    const r = await call(client, "board_slide", { file: "Week 3/BA_Macro1_Lecture5.pdf", page: 4 });
    expect(r.isError).toBeFalsy();
    const op = browser.ops.find((o) => o.op === "pdf");
    expect(op).toMatchObject({ op: "pdf", page: 4, url: "/materials/Week%203/BA_Macro1_Lecture5.pdf" });

    const bad = await call(client, "board_slide", { file: "../outside.pdf", page: 1 });
    expect(bad.isError).toBe(true);

    const md = await call(client, "materials_read", { file: "Week 3/notes.md" });
    expect(md.isError).toBeFalsy();
    expect(md.content[0].text).toContain("IS slopes down.");
    const broken = await call(client, "materials_read", { file: "Week 3/Seminar5_answers.pdf" });
    expect(broken.isError).toBe(true); // "%PDF" is not a real PDF

    const answers = await call(client, "board_slide", { file: "Week 3/Seminar5_answers.pdf", page: 1 });
    expect(answers.isError).toBe(true);
    expect(answers.content[0].text).toMatch(/answer key/i);
  });

  it("explains when no course is linked", async () => {
    const hub = new BoardHub({ timeoutMs: 2000 });
    attachFake(hub, { ops: [] });
    const client = await connect(hub);
    const r = await call(client, "materials_list", {});
    expect(r.content[0].text).toMatch(/no course materials/i);
  });
});

describe("BoardHub without a browser", () => {
  it("snapshot fails fast with 'Board not open'", async () => {
    const hub = new BoardHub({ timeoutMs: 2000 });
    const client = await connect(hub);
    const r = await call(client, "board_snapshot", {});
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toContain("Board not open");
  });

  it("a silent browser times out", async () => {
    const hub = new BoardHub({ timeoutMs: 50 });
    attachFake(hub, { ops: [], silent: true });
    const client = await connect(hub);
    const r = await call(client, "board_new_frame", { kind: "explain", title: "x" });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toContain("timed out");
  });
});

describe("task answers", () => {
  it("stores the expected answer and announces the task", async () => {
    const hub = new BoardHub({ timeoutMs: 2000 });
    attachFake(hub, { ops: [] });
    const announced: [string, string | undefined][] = [];
    hub.onTask = (id, label) => announced.push([id, label]);
    const client = await connect(hub);
    await call(client, "board_new_frame", { kind: "task", title: "Multiplier", answer: "1/(1-0.8)", answerLabel: "k =" });
    await call(client, "board_new_frame", { kind: "task", title: "Explain" });
    expect(hub.answers.get("f1")).toEqual({ answer: "1/(1-0.8)", label: "k =" });
    expect(announced).toEqual([["f1", "k ="], ["f3", undefined]]); // f2 is the first task's work frame
  });
});

describe("cards_add", () => {
  it("adds flashcards to the lesson deck", async () => {
    const { CardDeck } = await import("../src/server/cards");
    const hub = new BoardHub({ timeoutMs: 2000 });
    attachFake(hub, { ops: [] });
    hub.deck = new CardDeck();
    const client = await connect(hub);
    const r = await call(client, "cards_add", { cards: [{ front: "What shifts IS right?", back: "G up, T down, confidence up" }] });
    expect(r.isError).toBeFalsy();
    expect(hub.deck.all()).toHaveLength(1);
  });
});

describe("tables render as a readable image", () => {
  it("the frame is outlined, not filled, and the rules have a width", async () => {
    const { texToSvg } = await import("../src/server/render/math");
    const svg = texToSvg(tableLatex(["", "MPC"], [["A", ""]]), true).svg;
    expect(svg).toMatch(/<rect data-frame="true" fill="none" stroke-width="40"/);
    expect(svg).toMatch(/<line data-line="[vh]" stroke-width="40"/);
  });
});
