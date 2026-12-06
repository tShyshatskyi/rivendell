import { describe, expect, it } from "vitest";
import { BoardHub } from "../src/server/hub";
import type { BoardOp, ServerMsg } from "../src/shared/protocol";

/** A hub with a fake board that acknowledges every batch at once. */
function hubWithBoard() {
  const hub = new BoardHub();
  const sent: ServerMsg[] = [];
  hub.attach((m) => {
    sent.push(m);
    if (m.t === "board") queueMicrotask(() => hub.receive({ t: "board_ack", reqId: m.reqId }));
  });
  const lastReq = () => (sent.filter((m) => m.t === "board").at(-1) as { reqId: string }).reqId;
  return { hub, lastReq };
}
const text = (id: string): BoardOp => ({ op: "elements", frameId: "f1", skeleton: [{ type: "text", id, x: 0, y: 0, text: id }] });
const el = (id: string, version: number) => ({ id, type: "freedraw", version, isDeleted: false });

describe("the board the server keeps", () => {
  it("without a synced scene, a new board gets the tutor's history", async () => {
    const { hub } = hubWithBoard();
    await hub.apply([text("a")]);
    expect(hub.replay()).toEqual([text("a")]);
  });

  it("gives a new board the synced scene plus the tutor's batches after it", async () => {
    const { hub, lastReq } = hubWithBoard();
    await hub.apply([text("a")]);
    hub.sync({ elements: [el("a", 1), el("pen", 3)], files: { img: { id: "img" } }, after: lastReq() });
    await hub.apply([text("b")]);
    const r = hub.replay();
    expect(r[0]).toEqual({ op: "load", elements: [el("a", 1), el("pen", 3)], files: { img: { id: "img" } } });
    expect(r.slice(1)).toEqual([text("b")]);
  });

  it("a sync right behind the acknowledgement, before anything else runs, already counts that batch", async () => {
    const hub = new BoardHub();
    hub.attach((m) => {
      if (m.t !== "board") return;
      // the tablet's two messages arrive in one go: handled back to back
      queueMicrotask(() => {
        hub.receive({ t: "board_ack", reqId: m.reqId });
        hub.sync({ elements: [el("a", 1)], after: m.reqId });
      });
    });
    await hub.apply([text("a")]);
    expect(hub.replay()).toHaveLength(1); // just the load: the batch is not replayed twice
  });

  it("keeps the newest version of each element, deletions included", async () => {
    const { hub } = hubWithBoard();
    hub.sync({ elements: [el("pen", 3)] });
    hub.sync({ elements: [el("pen", 2), el("pen2", 1)] }); // late, older copy of pen
    hub.sync({ elements: [{ ...el("pen2", 2), isDeleted: true }] });
    expect(hub.scene().elements).toEqual([el("pen", 3), { ...el("pen2", 2), isDeleted: true }]);
  });

  it("a sync that doesn't say which batch it includes counts from the last replay", async () => {
    const { hub } = hubWithBoard();
    await hub.apply([text("a")]);
    hub.replayed(); // the board just got everything so far
    hub.sync({ elements: [el("a", 1)] });
    expect(hub.replay()).toHaveLength(1);
  });

  it("a new lesson forgets the scene", async () => {
    const { hub } = hubWithBoard();
    hub.sync({ elements: [el("pen", 1)] });
    hub.reset();
    expect(hub.replay()).toEqual([]);
    expect(hub.scene().elements).toEqual([]);
  });
});
