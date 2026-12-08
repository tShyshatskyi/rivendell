import { describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { BoardHub } from "../src/server/hub";
import { registerBoardTools } from "../src/server/mcp/tools";
import type { TaskCard } from "../src/shared/protocol";

async function setup() {
  const hub = new BoardHub({ timeoutMs: 2000 });
  hub.attach((m) => {
    if (m.t === "board") queueMicrotask(() => hub.receive({ t: "board_ack", reqId: m.reqId }));
  });
  const cards: (TaskCard | null)[] = [];
  hub.onCard = (c) => cards.push(c);
  const server = new McpServer({ name: "rivendell", version: "0" });
  registerBoardTools(server, hub);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "t", version: "0" });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown>) =>
    (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
  return { hub, cards, call };
}

describe("the task card on the PC", () => {
  it("a task with its statement and parts becomes the card; parts are ticked off as they are done", async () => {
    const { hub, cards, call } = await setup();
    await call("board_new_frame", {
      kind: "task",
      title: "Fiscal multiplier",
      statement: "C = 100 + 0.8Y, I = 200, G = 300.",
      parts: ["Find equilibrium Y.", "Find the multiplier.", "G rises by 50: find the new Y."],
    });
    expect(hub.card).toMatchObject({ frameId: "f1", title: "Fiscal multiplier", statement: "C = 100 + 0.8Y, I = 200, G = 300." });
    expect(hub.card!.parts!.map((p) => p.done)).toEqual([false, false, false]);

    expect((await call("task_part_done", { part: 2 })).isError).toBeFalsy();
    expect(hub.card!.parts!.map((p) => p.done)).toEqual([false, true, false]);
    expect((await call("task_part_done", { part: 7 })).isError).toBe(true);
    expect(cards.length).toBe(2);
  });

  it("a new explanation clears the card; a task without a statement shows its title", async () => {
    const { hub, call } = await setup();
    await call("board_new_frame", { kind: "task", title: "Try it" });
    expect(hub.card).toMatchObject({ title: "Try it" });
    await call("board_new_frame", { kind: "explain", title: "Next idea" });
    expect(hub.card).toBeNull();
    expect((await call("task_part_done", { part: 1 })).isError).toBe(true);
  });

  it("a choice question is a card the student answers with a click", async () => {
    const { hub, call } = await setup();
    await call("ask_choice", { question: "If MPC rises, the multiplier…", options: ["rises", "falls", "stays the same"], answer: 0, why: "Because." });
    expect(hub.card).toMatchObject({ frameId: null, title: "Quick question", statement: "If MPC rises, the multiplier…", choices: ["rises", "falls", "stays the same"] });
    expect(hub.pickChoice(1)).toBe("B) falls");
    expect(hub.card!.picked).toBe(1);
    expect(hub.pickChoice(0)).toBeNull(); // one answer per question
  });

  it("the right option and the reason reach the card only after the click", async () => {
    const { hub, call } = await setup();
    expect((await call("ask_choice", { question: "Q?", options: ["a", "b"], answer: 2, why: "x" })).isError).toBe(true);
    await call("ask_choice", { question: "If MPC rises, k…", options: ["rises", "falls"], answer: 0, why: "k = 1/(1 − MPC) grows as MPC grows." });
    expect(hub.card!.correct).toBeUndefined();
    expect(hub.card!.why).toBeUndefined();
    hub.pickChoice(1);
    expect(hub.card).toMatchObject({ picked: 1, correct: 0, why: "k = 1/(1 − MPC) grows as MPC grows." });
  });

  it("one quick question per turn: a second in the same turn is refused, the next turn may ask again", async () => {
    const { hub, call } = await setup();
    await call("ask_choice", { question: "Q1?", options: ["a", "b"], answer: 0, why: "Because." });
    const second = await call("ask_choice", { question: "Q2?", options: ["a", "b"], answer: 0, why: "Because." });
    expect(second.isError).toBe(true);
    expect(hub.card).toMatchObject({ statement: "Q1?" });
    hub.turn++; // the student wrote something instead of clicking
    expect((await call("ask_choice", { question: "Q3?", options: ["a", "b"], answer: 0, why: "Because." })).isError).toBeFalsy();
    expect(hub.card).toMatchObject({ statement: "Q3?" });
    hub.pickChoice(0);
    expect((await call("ask_choice", { question: "Q4?", options: ["a", "b"], answer: 0, why: "Because." })).isError).toBeFalsy();
  });

  it("flashcards are tagged with one of the lesson's topics, the first by default", async () => {
    const { hub, call } = await setup();
    hub.topics = ["Short-run costs", "Long-run costs"];
    await call("cards_add", { cards: [{ front: "A?", back: "a", topic: "long-run COSTS" }, { front: "B?", back: "b" }, { front: "C?", back: "c", topic: "Elsewhere" }] });
    expect(hub.deck.all().map((c) => c.topic)).toEqual(["Long-run costs", "Short-run costs", "Short-run costs"]);
  });
});
