// Prepares the next lesson step in a helper agent session while the student works on the current task,
// so "Next" shows it instantly. The helper draws into a RecordingHub; the server replays it on demand.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { BoardOp, ChatEvent } from "../shared/protocol";
import type { Frame } from "./layout";
import { RecordingHub } from "./recording";

export type Packet = {
  ops: BoardOp[];
  frames: Frame[];
  chat: string;
  taskFrameId?: string;
  taskTitle?: string;
  reference?: string;
  answer?: { answer: string; label?: string };
};

export type PrepAgent = { start(): Promise<void>; send(text: string): Promise<void>; stop(): void };

/** Off unless RIVENDELL_PREFETCH=1: the helper is a whole second Claude Code session per task, started from scratch,
 * so it roughly doubles what a lesson costs from the Claude plan's limits. */
export function prefetchEnabled(): boolean {
  return process.env.RIVENDELL_PREFETCH === "1";
}

/** Move a packet drawn at x=0 to its real place on the student's board. */
/** Move a packet drawn at the top of its own board down to its real place (below the student's frames). */
export function shiftPacket(p: Packet, dy: number): Packet {
  const ops = p.ops.map((o): BoardOp => {
    switch (o.op) {
      case "frame":
      case "image":
      case "mermaid":
      case "pdf":
        return { ...o, y: o.y + dy };
      case "shift":
        return { ...o, fromY: o.fromY + dy };
      case "elements":
        return {
          ...o,
          skeleton: o.skeleton.map((e) => {
            const el = e as { y?: unknown };
            return typeof el.y === "number" ? { ...(e as object), y: el.y + dy } : e;
          }),
        };
      default:
        return o;
    }
  });
  return { ...p, ops, frames: p.frames.map((f) => ({ ...f, y: f.y + dy })) };
}

/** The lesson so far as plain dialogue (tool calls left out), keeping the most recent part. */
export function transcriptOf(log: ChatEvent[], max = 6000): string {
  const lines: { who: string; id?: string; text: string }[] = [];
  for (const e of log) {
    if (e.kind === "agent_text") {
      const last = lines[lines.length - 1];
      if (last && last.id === e.id) last.text += e.text;
      else lines.push({ who: "Tutor", id: e.id, text: e.text });
    } else if (e.kind === "user") lines.push({ who: "Student", text: e.text });
  }
  const out = lines.map((l) => `${l.who}: ${l.text.trim()}`).join("\n");
  return out.length > max ? "…" + out.slice(out.length - max) : out;
}

export function prepPrompt(transcript: string, boardTitles: string[]): string {
  return [
    "[PREP] You are a helper of the tutor. The tutor is running the lesson below in another session, and the student is now solving the latest task. You cannot see their work.",
    "Prepare, in advance, what the tutor will show when the student presses Next: one `explain` frame for the next idea (visual: a diagram, graph or slide, plus at most 3 short text lines) and one `task` frame with an exercise on it (pass `answer` and `answerLabel` if it has one numeric or algebraic final answer). Add 1-2 flashcards with cards_add.",
    "Your board is empty and separate from the student's; do not take snapshots and do not repeat what is already on the board.",
    "Finish by calling packet_finish with `chat` (what the tutor says when showing this, at most 3 sentences, ending with what the student should do) and `reference` (a worked solution of the new task, for checking later). Then reply with one word.",
    "",
    `Board so far: ${boardTitles.length ? boardTitles.map((t) => `"${t}"`).join(", ") : "(empty)"}`,
    "Lesson so far:",
    transcript || "(nothing yet)",
  ].join("\n");
}

/** Context note for the main tutor about a step the app showed from a prepared packet. */
export function shownNote(p: Packet, titles: string[]): string {
  return [
    `[SHOWN] When the student pressed Next, the app showed a step prepared in advance by your helper: frames ${titles.map((t) => `"${t}"`).join(", ")}.`,
    `It said to the student: "${p.chat}"`,
    p.taskFrameId ? `The new task is in frame ${p.taskFrameId}${p.taskTitle ? ` ("${p.taskTitle}")` : ""}.` : "",
    p.reference ? `Reference solution (for your checking only): ${p.reference}` : "",
    "Continue from there; do not redraw it. Now the student's message:",
  ]
    .filter(Boolean)
    .join("\n");
}

export function registerPrepTools(server: McpServer, hub: RecordingHub): void {
  server.registerTool(
    "packet_finish",
    {
      description: "Call once when the prepared step is fully drawn.",
      inputSchema: {
        chat: z.string().describe("What the tutor says when this step is shown (at most 3 sentences)"),
        reference: z.string().optional().describe("Worked solution of the new task"),
      },
    },
    async ({ chat, reference }) => {
      hub.finish({ chat, reference });
      return { content: [{ type: "text" as const, text: "Packet saved. Reply with one word." }] };
    },
  );
}

export class Prefetcher {
  state: "idle" | "preparing" | "ready" = "idle";
  currentToken: string | null = null;
  private hub: RecordingHub | null = null;
  private agent: PrepAgent | null = null;
  private timer: NodeJS.Timeout | null = null;
  private packet: Packet | null = null;
  private seq = 0;
  private timeoutMs: number;

  constructor(
    private makeAgent: (token: string) => PrepAgent,
    private opts: { timeoutMs?: number; setup?: (hub: RecordingHub) => void } = {},
  ) {
    this.timeoutMs = opts.timeoutMs ?? 240_000;
  }

  /** Start preparing the next step (abandons any previous preparation). */
  start(transcript: string, boardTitles: string[] = []): void {
    this.abandon();
    const n = ++this.seq;
    const token = `${n}-${randomUUID().slice(0, 8)}`;
    const hub = new RecordingHub(`p${n}-`);
    this.opts.setup?.(hub);
    hub.onFinish = () => this.complete(token);
    this.currentToken = token;
    this.hub = hub;
    this.state = "preparing";
    const agent = this.makeAgent(token);
    this.agent = agent;
    this.timer = setTimeout(() => this.currentToken === token && this.abandon(), this.timeoutMs);
    void (async () => {
      try {
        await agent.start();
        if (this.currentToken !== token) return;
        await agent.send(prepPrompt(transcript, boardTitles));
      } catch {
        if (this.currentToken === token) this.abandon();
      }
    })();
  }

  /** The recording hub the helper with this token may draw into (null once stale). */
  hubFor(token: string): RecordingHub | null {
    return token === this.currentToken && this.state === "preparing" ? this.hub : null;
  }

  /** Hand over the ready packet, or null (and stop preparing) if it is not ready. */
  take(): Packet | null {
    if (this.state !== "ready" || !this.packet) {
      this.abandon();
      return null;
    }
    const p = this.packet;
    this.packet = null;
    this.state = "idle";
    this.currentToken = null;
    return p;
  }

  stop(): void {
    this.abandon();
  }

  private complete(token: string): void {
    const hub = this.hub;
    if (token !== this.currentToken || !hub?.finished) return;
    const task = hub.taskFrameId ? hub.layout.get(hub.taskFrameId) : undefined;
    this.packet = {
      ops: [...hub.ops],
      frames: hub.layout.all().map((f) => ({ ...f })),
      chat: hub.finished.chat,
      reference: hub.finished.reference,
      taskFrameId: task?.id,
      taskTitle: task?.title,
      answer: task ? hub.answers.get(task.id) : undefined,
    };
    this.state = "ready";
    this.release();
  }

  private release(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.agent?.stop();
    this.agent = null;
    this.hub = null;
  }

  private abandon(): void {
    this.release();
    this.packet = null;
    this.currentToken = null;
    this.state = "idle";
  }
}
