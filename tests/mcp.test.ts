import { describe, it, expect, beforeEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { BoardHub } from "../src/server/hub";
import { registerBoardTools } from "../src/server/mcp/tools";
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
        hub.receive({ t: "snapshot", reqId: m.reqId, pngBase64: "UE5HREFUQQ==" });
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
      ["board_annotate", "board_clear", "board_math", "board_mermaid", "board_new_frame", "board_plot", "board_shapes", "board_snapshot", "board_text"].sort(),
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
    expect(frames.length).toBe(2);
    expect(frames[1].op === "frame" && frames[1].h).toBeGreaterThan(900);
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

  it("board_snapshot returns the png as image content", async () => {
    await call(client, "board_new_frame", { kind: "task", title: "Task 1" });
    const r = await call(client, "board_snapshot", {});
    expect(r.content[0]).toMatchObject({ type: "image", data: "UE5HREFUQQ==", mimeType: "image/png" });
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
