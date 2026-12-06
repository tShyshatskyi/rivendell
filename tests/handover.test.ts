import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { startServer } from "../src/server/index";
import { shouldRetry } from "../src/web/ws";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rivendell-handover-"));

describe("one active screen", () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  afterAll(async () => srv?.close());

  it("tells the old screen who took over, and closes it with 4001", async () => {
    srv = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: null });
    const url = `${srv.url.replace("http", "ws")}/ws`;
    const a = new WebSocket(url);
    const aMsgs: { t: string; by?: string }[] = [];
    a.on("message", (d) => aMsgs.push(JSON.parse(d.toString())));
    await new Promise((r) => a.once("open", r));
    const closed = new Promise<number>((r) => a.once("close", (code) => r(code)));
    const b = new WebSocket(url);
    await new Promise((r) => b.once("open", r));
    expect(await closed).toBe(4001);
    expect(aMsgs.find((m) => m.t === "replaced")).toEqual({ t: "replaced", by: "this PC" });
    b.close();
  });

  it("does not reconnect by itself after a hand-over or removal", () => {
    expect(shouldRetry(4001)).toBe(false);
    expect(shouldRetry(4003)).toBe(false);
    expect(shouldRetry(1006)).toBe(true);
    expect(shouldRetry(1000)).toBe(true);
  });
});
