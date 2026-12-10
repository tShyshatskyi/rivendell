// The live lesson's pacing: explanation before practice, a worked example a step or two at a time, a verdict on every
// check, an explanation under every picture, and an open quick question that stays open.
import { describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { BoardHub } from "../src/server/hub";
import { registerBoardTools } from "../src/server/mcp/tools";
import { ExplainGuard } from "../src/server/tutor/explainGuard";
import { FrameLayout, SIDE_X, GAP } from "../src/server/layout";
import { plotFacts } from "../src/server/render/plot";

async function setup() {
  const hub = new BoardHub({ timeoutMs: 2000 });
  hub.attach((m) => {
    if (m.t === "board") queueMicrotask(() => hub.receive({ t: "board_ack", reqId: m.reqId }));
  });
  const server = new McpServer({ name: "rivendell", version: "0" });
  registerBoardTools(server, hub);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "t", version: "0" });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  return { hub, call };
}

describe("explanation before practice", () => {
  it("a task waits for the reply after an explanation", async () => {
    const { hub, call } = await setup();
    hub.turn = 1;
    await call("board_new_frame", { kind: "explain", title: "Cartels" });
    await call("board_math", { latex: "MR = MC" });
    const early = await call("board_new_frame", { kind: "task", title: "Practice" });
    expect(early.isError).toBe(true);
    expect(early.content[0].text).toMatch(/next reply/);
    hub.turn = 2; // the student pressed Next
    expect((await call("board_new_frame", { kind: "task", title: "Practice" })).isError).toBeFalsy();
  });

  it("a worked example goes at most two steps per reply", async () => {
    const { hub, call } = await setup();
    hub.turn = 1;
    await call("board_new_frame", { kind: "explain", title: "Worked example: CIPEC" });
    await call("board_text", { text: "Problem: TD = 100 − 4P." }); // the problem line is not a step
    expect((await call("board_math", { latex: "Q = 120 - 8P" })).isError).toBeFalsy();
    expect((await call("board_math", { latex: "MR = 15 - Q/4" })).isError).toBeFalsy();
    const third = await call("board_math", { latex: "Q = 12" });
    expect(third.isError).toBe(true);
    expect(third.content[0].text).toMatch(/one or two steps per reply/);
    hub.turn = 2;
    expect((await call("board_math", { latex: "Q = 12" })).isError).toBeFalsy();
  });

  it("a new explanation leaves an unanswered quick question open", async () => {
    const { hub, call } = await setup();
    await call("ask_choice", { question: "Which?", options: ["A", "B"], answer: 0, why: "Because." });
    await call("board_new_frame", { kind: "explain", title: "Explained differently" });
    expect(hub.card?.choices).toEqual(["A", "B"]);
    hub.pickChoice(0);
    await call("board_new_frame", { kind: "explain", title: "Next idea" });
    expect(hub.card).toBeNull();
  });
});

describe("the explanation guard", () => {
  it("asks for an explanation under a picture that got one line", () => {
    const g = new ExplainGuard();
    g.see({ kind: "tool", id: "1", title: "board_plot", status: "completed" }, 5);
    g.see({ kind: "agent_text", id: "t", text: "The graph is complete. Press Next." }, 5);
    expect(g.nudge(5, -1)).toMatch(/^\[EXPLAIN\].*board_plot/);
    g.nudged(5);
    // its own reply is never nudged again
    g.see({ kind: "agent_text", id: "t", text: "ok" }, 6);
    expect(g.nudge(6, -1)).toBeNull();
  });

  it("leaves a real explanation, and a task's short intro, alone", () => {
    const g = new ExplainGuard();
    g.see({ kind: "tool", id: "1", title: "board_plot", status: "completed" }, 3);
    g.see({ kind: "agent_text", id: "t", text: "x".repeat(250) }, 3);
    expect(g.nudge(3, -1)).toBeNull();
    g.see({ kind: "tool", id: "2", title: "board_table", status: "completed" }, 4);
    g.see({ kind: "agent_text", id: "t", text: "Solve it, then press Check." }, 4);
    expect(g.nudge(4, 4)).toBeNull();
  });

  it("asks for the verdict when a check reply has none", () => {
    const g = new ExplainGuard();
    g.expectVerdict(7);
    g.see({ kind: "agent_text", id: "t", text: "Each firm can launch only one cereal..." }, 7);
    expect(g.nudge(7, -1)).toMatch(/^\[VERDICT\]/);
    const ok = new ExplainGuard();
    ok.expectVerdict(8);
    ok.see({ kind: "agent_text", id: "t", text: "✓ Correct\nAll three parts are right." }, 8);
    expect(ok.nudge(8, -1)).toBeNull();
  });
});

describe("the board", () => {
  it("puts a task right of a note that grew wider than the notes column", () => {
    const l = new FrameLayout();
    const ex = l.newFrame("explain", "Worked example");
    l.place(ex.id, 1900, 300); // a wide table
    const t = l.newFrame("task", "Practice");
    expect(t.x).toBe(Math.max(SIDE_X, ex.x + ex.w + GAP));
    expect(t.x).toBeGreaterThanOrEqual(ex.x + ex.w);
    expect(l.workOf(t.id)!.x).toBe(t.x);
  });

  it("tells the tutor when a curve with its own domain falls outside the y range", () => {
    const { facts } = plotFacts({
      xRange: [0, 16],
      yRange: [0, 16],
      curves: [{ expr: "25 - 3*x", label: "MR lower", domain: [10, 16] }],
    } as Parameters<typeof plotFacts>[0]);
    expect(facts.join("\n")).toMatch(/MR lower goes down to y = -23, below the y range/);
  });
});
