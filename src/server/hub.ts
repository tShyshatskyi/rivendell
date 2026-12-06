// BoardHub: the bridge between MCP tools (agent side) and the browser that owns the board.
import { randomUUID } from "node:crypto";
import type { BoardOp, ClientMsg, Region, ServerMsg } from "../shared/protocol";
import { FrameLayout } from "./layout";
import { CardDeck } from "./cards";

type Pending = { resolve: (v: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout };

export class BoardHub {
  readonly layout: FrameLayout;
  /** The course whose materials the tutor may show (null = topic without materials). */
  course: { name: string; dir: string } | null = null;
  /** Flashcards of the current lesson. */
  deck = new CardDeck();
  /** Expected final answers of task frames (for the instant check). */
  readonly answers = new Map<string, { answer: string; label?: string }>();
  /** Called when a task frame opens, so the UI can offer an answer box. */
  onTask: ((frameId: string, answerLabel?: string) => void) | null = null;
  /** Frame geometry ("x,y,w,h") the browser currently has, to send only what changed. */
  readonly sentFrames = new Map<string, string>();

  /** What the student drew since the last check, when they pressed Check without a task frame. */
  workRegion: Region | null = null;

  /** Start a fresh board (new lesson). */
  reset(): void {
    this.layout.clear();
    this.sentFrames.clear();
    this.answers.clear();
    this.history = [];
    this.workRegion = null;
  }
  private send: ((m: ServerMsg) => void) | null = null;
  private pending = new Map<string, Pending>();
  private timeoutMs: number;
  /** Every op ever applied, so a reconnecting browser can rebuild the board. */
  private history: BoardOp[] = [];

  constructor(opts: { timeoutMs?: number; idPrefix?: string } = {}) {
    this.timeoutMs = opts.timeoutMs ?? 10000;
    this.layout = new FrameLayout({ idPrefix: opts.idPrefix });
  }

  attach(send: (m: ServerMsg) => void): () => void {
    this.send = send;
    return () => {
      if (this.send === send) this.send = null;
    };
  }

  get connected(): boolean {
    return this.send !== null;
  }

  /** Ops to replay into a freshly connected browser. */
  replay(): BoardOp[] {
    return [...this.history];
  }

  async apply(ops: BoardOp[]): Promise<void> {
    await this.request((reqId) => ({ t: "board", reqId, ops }));
    this.history.push(...ops);
  }

  async snapshot(frameId: string, region?: Region): Promise<string> {
    return this.request((reqId) => ({ t: "snapshot_req", reqId, frameId, ...(region ? { region } : {}) }));
  }

  receive(m: ClientMsg): void {
    if (m.t !== "board_ack" && m.t !== "snapshot") return;
    const p = this.pending.get(m.reqId);
    if (!p) return;
    this.pending.delete(m.reqId);
    clearTimeout(p.timer);
    if (m.error) p.reject(new Error(m.error));
    else if (m.t === "snapshot") {
      if (m.pngBase64) p.resolve(m.pngBase64);
      else p.reject(new Error("Snapshot was empty"));
    } else p.resolve("");
  }

  private request(build: (reqId: string) => ServerMsg): Promise<string> {
    const send = this.send;
    if (!send) return Promise.reject(new Error("Board not open: the Rivendell window is not connected."));
    const reqId = randomUUID();
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new Error(`Board timed out after ${this.timeoutMs} ms`));
      }, this.timeoutMs);
      this.pending.set(reqId, { resolve, reject, timer });
      send(build(reqId));
    });
  }
}
