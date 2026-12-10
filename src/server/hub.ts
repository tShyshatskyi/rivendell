// BoardHub: the bridge between MCP tools (agent side) and the browser that owns the board.
import { randomUUID } from "node:crypto";
import type { BoardOp, ClientMsg, Region, ServerMsg, TaskCard } from "../shared/protocol";
import { FrameLayout } from "./layout";
import { CardDeck } from "./cards";

type SceneEl = { id: string; version?: number; [k: string]: unknown };

/** onOk runs the moment the answer arrives, before anything else the browser sent right behind it. */
type Pending = { resolve: (v: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout; onOk?: () => void };

export class BoardHub {
  readonly layout: FrameLayout;
  /** The course whose materials the tutor may show (null = topic without materials). */
  course: { name: string; dir: string } | null = null;
  /** Flashcards of the current lesson's course. */
  deck = new CardDeck();
  /** The lesson's topics, to tag its flashcards (the first is the default). */
  topics: string[] = [];
  /** Expected final answers of task frames (for the instant check). */
  readonly answers = new Map<string, { answer: string; label?: string }>();
  /** Called when a task frame opens, so the UI can offer an answer box. */
  onTask: ((frameId: string, answerLabel?: string) => void) | null = null;
  /** Frame geometry ("x,y,w,h") the browser currently has, to send only what changed. */
  readonly sentFrames = new Map<string, string>();

  /** What the student drew since the last check, when they pressed Check without a task frame. */
  workRegion: Region | null = null;

  /** Counts the student's messages to the tutor: each starts a new turn. */
  turn = 0;
  /** The turn in which the open quick question was asked. */
  choiceTurn = -1;
  /** The turn in which the tutor last opened a task frame (a task's short intro needs no explanation). */
  taskTurn = -1;
  /** The turn in which the tutor last drew in an explain frame (a task then waits for the next turn). */
  explainTurn = -1;
  /**
   * The live lesson paces explanation and practice: a task waits for the reply after an explanation, and a worked
   * example goes one or two steps per reply. A prepared next step (prefetch) is one packet, so it is exempt.
   */
  paced = true;
  /** The task the PC shows (statement, parts, or a choice question). */
  card: TaskCard | null = null;
  onCard: ((c: TaskCard | null) => void) | null = null;
  setCard(c: TaskCard | null): void {
    this.card = c;
    this.onCard?.(c);
  }
  /** The open quick question's right option and reason: kept here, so they reach the screens only after the click. */
  choiceKey: { answer: number; why: string } | null = null;
  /** The student clicked a choice: its text ("B) falls"), or null if there is nothing to pick. The card then
   *  carries the right option and the reason, so the student sees the verdict without waiting for the tutor. */
  pickChoice(i: number): string | null {
    const c = this.card;
    if (!c?.choices || c.picked !== undefined || !Number.isInteger(i) || i < 0 || i >= c.choices.length) return null;
    const key = this.choiceKey;
    this.setCard({ ...c, picked: i, ...(key ? { correct: key.answer, why: key.why } : {}) });
    return `${String.fromCharCode(65 + i)}) ${c.choices[i]}`;
  }

  /** Called after a batch of tutor ops reached the board (the desk follows the tutor's focus). */
  onApplied: ((ops: BoardOp[]) => void) | null = null;

  /** The board as the editing device last reported it, student strokes included. */
  private els = new Map<string, SceneEl>();
  private files: Record<string, unknown> = {};
  /** How many history ops the synced scene already contains. */
  private syncedAt = 0;
  /** For each acknowledged batch: the history length once it was in. */
  private marks = new Map<string, number>();
  /** History length when the board last got a full replay. */
  private replayedAt = 0;

  /** Start a fresh board (new lesson). */
  reset(): void {
    this.card = null;
    this.els.clear();
    this.files = {};
    this.syncedAt = 0;
    this.marks.clear();
    this.replayedAt = 0;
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

  /**
   * Ops that rebuild the board on a device taking it over: the synced scene (student strokes included) and the tutor's
   * batches after it, or just the tutor's history when nothing was synced yet.
   */
  replay(): BoardOp[] {
    if (!this.els.size) return [...this.history];
    return [{ op: "load", elements: [...this.els.values()], files: { ...this.files } }, ...this.history.slice(this.syncedAt)];
  }

  /** The board as the editing device last synced it (live elements, used files), if it includes every tutor batch. */
  savedScene(): { elements: unknown[]; files: Record<string, unknown> } | null {
    if (!this.els.size || this.syncedAt < this.history.length) return null;
    const live = [...this.els.values()].filter((e) => !(e as { isDeleted?: boolean }).isDeleted);
    const used = new Set(live.map((e) => (e as { fileId?: unknown }).fileId).filter((f): f is string => typeof f === "string"));
    return { elements: live, files: Object.fromEntries(Object.entries(this.files).filter(([id]) => used.has(id))) };
  }

  /** The device was just sent a replay: what it syncs next includes everything so far. */
  replayed(): void {
    this.replayedAt = this.history.length;
  }

  /** Changed elements from the device that edits the board. `after`: the last tutor batch they include. */
  sync(m: { elements: unknown[]; files?: Record<string, unknown>; after?: string }): void {
    for (const raw of m.elements) {
      const e = raw as SceneEl;
      if (!e || typeof e.id !== "string") continue;
      const had = this.els.get(e.id);
      if (!had || Number(e.version ?? 0) >= Number(had.version ?? 0)) this.els.set(e.id, e);
    }
    if (m.files) Object.assign(this.files, m.files);
    this.syncedAt = Math.max(this.syncedAt, (m.after ? this.marks.get(m.after) : undefined) ?? this.replayedAt);
  }

  /** Let the layout see the student's strokes (see FrameLayout.studentWork); true when a frame grew. */
  studentWork(): boolean {
    return this.layout.studentWork([...this.els.values()] as never);
  }

  scene(): { elements: SceneEl[]; files: Record<string, unknown> } {
    return { elements: [...this.els.values()], files: { ...this.files } };
  }

  async apply(ops: BoardOp[]): Promise<void> {
    let id = "";
    await this.request(
      (reqId) => {
        id = reqId;
        return { t: "board", reqId, ops };
      },
      () => {
        // at once: the board's sync can follow its acknowledgement in the same breath
        this.history.push(...ops);
        this.marks.set(id, this.history.length);
      },
    );
    this.onApplied?.(ops);
  }


  async snapshot(frameId: string, region?: Region): Promise<string> {
    return this.request((reqId) => {
      return { t: "snapshot_req", reqId, frameId, ...(region ? { region } : {}) };
    });
  }

  receive(m: ClientMsg): void {
    if (m.t !== "board_ack" && m.t !== "snapshot") return;
    const p = this.pending.get(m.reqId);
    if (!p) return;
    this.pending.delete(m.reqId);
    clearTimeout(p.timer);
    if (m.error) p.reject(new Error(m.error));
    else if (m.t === "board_ack") {
      p.onOk?.();
      p.resolve("");
    } else if (m.pngBase64) p.resolve(m.pngBase64);
    else p.reject(new Error("Snapshot was empty"));
  }

  private request(build: (reqId: string) => ServerMsg, onOk?: () => void): Promise<string> {
    const send = this.send;
    if (!send) return Promise.reject(new Error("Board not open: the Rivendell window is not connected."));
    const reqId = randomUUID();
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new Error(`Board timed out after ${this.timeoutMs} ms`));
      }, this.timeoutMs);
      this.pending.set(reqId, { resolve, reject, timer, onOk });
      send(build(reqId));
    });
  }
}
