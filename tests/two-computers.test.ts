import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { startServer } from "../src/server/index";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-two-pc-"));

type Msg = { t: string; [k: string]: unknown };

async function screen(srv: { url: string }) {
  const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
  const msgs: Msg[] = [];
  ws.on("message", (d) => msgs.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.once("open", r));
  const waitFor = async (pred: (m: Msg) => boolean) => {
    for (let i = 0; i < 100; i++) {
      const m = msgs.find(pred);
      if (m) return m;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw new Error("no such message; got " + msgs.map((m) => m.t).join(","));
  };
  return { ws, msgs, waitFor, send: (m: object) => ws.send(JSON.stringify(m)) };
}

describe("one library, two computers (Google Drive)", () => {
  const servers: Awaited<ReturnType<typeof startServer>>[] = [];
  afterAll(async () => {
    for (const s of servers) await s.close();
  });

  it("sees the lesson on the other computer, refuses to open it twice, and takes it over after a hand-over", async () => {
    const pc = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: "pc.tail.ts.net", computerName: "PC" });
    const yoga = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: null, computerName: "YOGA" });
    servers.push(pc, yoga);

    const a = await screen(pc);
    a.send({ t: "start", topic: "IS-LM" });
    const lesson = (await a.waitFor((m) => m.t === "lesson")) as Msg & { course: string; sessionId: string };

    const seen = (await (await fetch(`${yoga.url}/api/presence`)).json()) as { here: string; others: { name: string; url?: string; lesson: { sessionId: string } | null }[] };
    expect(seen.here).toBe("YOGA");
    expect(seen.others).toMatchObject([{ name: "PC", url: "https://pc.tail.ts.net", lesson: { sessionId: lesson.sessionId } }]);

    const b = await screen(yoga);
    b.send({ t: "resume", course: lesson.course, sessionId: lesson.sessionId });
    const refused = (await b.waitFor((m) => m.t === "chat")) as unknown as { event: { kind: string; text: string } };
    expect(refused.event.kind).toBe("error");
    expect(refused.event.text).toContain("PC");

    a.send({ t: "hand_over" });
    await a.waitFor((m) => m.t === "handed_over");
    const after = (await (await fetch(`${yoga.url}/api/presence`)).json()) as { others: { lesson: unknown }[]; handOvers: { from: string; sessionId: string; topic: string; ready: boolean }[] };
    expect(after.others[0].lesson).toBeNull();
    expect(after.handOvers).toMatchObject([{ from: "PC", sessionId: lesson.sessionId, topic: "IS-LM", ready: true }]);

    b.msgs.length = 0;
    b.send({ t: "resume", course: lesson.course, sessionId: lesson.sessionId });
    expect(await b.waitFor((m) => m.t === "lesson")).toMatchObject({ sessionId: lesson.sessionId, topic: "IS-LM" });
    // taken: no longer offered
    const taken = (await (await fetch(`${yoga.url}/api/presence`)).json()) as { handOvers: unknown[] };
    expect(taken.handOvers).toEqual([]);
    a.ws.close();
    b.ws.close();
  });

  it("tells where the library and the materials are", async () => {
    const r = (await (await fetch(`${servers[0].url}/api/place`)).json()) as { library: string; fixed: boolean };
    expect(r.library).toBe(process.env.RIVENDELL_HOME);
    expect(r.fixed).toBe(true);
  });
});
