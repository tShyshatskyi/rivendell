// Runs the student's own coding agent (Claude Code via its ACP adapter) as the tutor.
import { agentErrorText, retryOnRateLimit } from "./errors";
import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { Readable, Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import type { AgentStatus, ChatEvent } from "../../shared/protocol";
import { decidePermission } from "./permissions";
import { toChatEvents } from "./events";

export type AgentConfig = { id: "claude"; command: string; args: string[]; env?: Record<string, string> };

export function claudeAgentConfig(): AgentConfig {
  const require = createRequire(import.meta.url);
  const bin = require.resolve("@zed-industries/claude-agent-acp/dist/index.js");
  // Tool search defers MCP tools behind an extra round trip; the tutor needs them immediately.
  return { id: "claude", command: process.execPath, args: [bin], env: { ENABLE_TOOL_SEARCH: "false" } };
}

const DISALLOWED = ["Bash", "Edit", "Write", "NotebookEdit", "Task", "Agent", "WebFetch"];

export type SessionOptions = { cwd: string; mcpUrl: string; systemPrompt: string; additionalDirectories?: string[] };

export class AgentSession extends EventEmitter {
  private child: ChildProcess | null = null;
  private conn: acp.ClientConnection | null = null;
  private session: acp.ActiveSession | null = null;
  private queue: string[] = [];
  private busy = false;
  private turn = 0;
  private stopped = false;

  constructor(
    private cfg: AgentConfig,
    private opts: SessionOptions,
  ) {
    super();
  }

  private status(s: AgentStatus, detail?: string) {
    this.emit("status", s, detail);
  }

  private chat(e: ChatEvent) {
    this.emit("chat", e);
  }

  async start(): Promise<void> {
    this.status("starting");
    try {
      const child = spawn(this.cfg.command, this.cfg.args, {
        cwd: this.opts.cwd,
        env: { ...process.env, ...this.cfg.env },
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      this.child = child;
      const spawned = new Promise<void>((resolve, reject) => {
        child.once("spawn", resolve);
        child.once("error", reject);
      });
      child.stderr?.on("data", (d: Buffer) => this.emit("log", d.toString()));
      child.on("exit", (code) => {
        if (!this.stopped) {
          this.status("error", `The agent exited (code ${code}).`);
          this.chat({ kind: "error", text: `The agent stopped unexpectedly (exit code ${code}). Press Restart.` });
        }
      });
      await spawned;

      const stream = acp.ndJsonStream(Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>, Readable.toWeb(child.stdout!) as ReadableStream<Uint8Array>);
      this.conn = acp
        .client({ name: "rivendell" })
        .onRequest("session/request_permission", async ({ params }) => {
          const meta = params.toolCall?._meta as { claudeCode?: { toolName?: string } } | undefined;
          const name = meta?.claudeCode?.toolName ?? (params.toolCall?.title ?? "").split(" ")[0];
          const roots = [this.opts.cwd, ...(this.opts.additionalDirectories ?? [])];
          const decision = decidePermission(name, (params.toolCall?.rawInput ?? {}) as Record<string, unknown>, roots);
          const wanted = decision === "allow" ? ["allow_once", "allow_always"] : ["reject_once", "reject_always"];
          const opt = params.options.find((o) => wanted.includes(o.kind));
          if (!opt) return { outcome: { outcome: "cancelled" } };
          if (decision === "deny") this.emit("log", `denied tool ${name}\n`);
          return { outcome: { outcome: "selected", optionId: opt.optionId } };
        })
        .onNotification("session/update", async () => {})
        .connect(stream);

      const ctx = this.conn.agent;
      await ctx.request("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false } } });
      this.session = await ctx
        .buildSession({
          cwd: this.opts.cwd,
          ...(this.opts.additionalDirectories?.length ? { additionalDirectories: this.opts.additionalDirectories } : {}),
          mcpServers: [{ type: "http", name: "rivendell", url: this.opts.mcpUrl, headers: [] }],
          _meta: {
            systemPrompt: this.opts.systemPrompt,
            claudeCode: { options: { disallowedTools: DISALLOWED } },
          },
        })
        .start();
      this.status("ready");
      void this.pump();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.status("error", msg);
      this.chat({ kind: "error", text: `Could not start the agent: ${msg}` });
      this.stop();
      throw e;
    }
  }

  /** Queue a message for the agent; turns run one at a time. */
  async send(text: string): Promise<void> {
    this.queue.push(text);
    void this.pump();
  }

  private async pump(): Promise<void> {
    if (this.busy || !this.session) return;
    const text = this.queue.shift();
    if (text === undefined) return;
    this.busy = true;
    this.status("busy");
    const turnId = `turn-${++this.turn}`;
    try {
      const session = this.session;
      await retryOnRateLimit(
        async (progressed) => {
          const done = session.prompt(text);
          done.catch(() => {}); // its failure also reaches nextUpdate(), which is where it is handled
          for (;;) {
            const m = await session.nextUpdate();
            if (m.kind === "stop") break;
            progressed();
            this.emit("update", m.update);
            for (const e of toChatEvents(m.update, turnId)) this.chat(e);
          }
          await done;
        },
        {
          delaysMs: [20_000, 60_000],
          wait: (ms) => new Promise((r) => setTimeout(r, ms)),
          onRetry: (ms) => this.chat({ kind: "error", text: `Claude is getting too many requests at once — trying again in ${ms / 1000} s…` }),
        },
      );
    } catch (e) {
      this.chat({ kind: "error", text: agentErrorText(e) });
    } finally {
      this.busy = false;
      if (!this.stopped) this.status("ready");
    }
    void this.pump();
  }

  async cancel(): Promise<void> {
    if (this.conn && this.session) await this.conn.agent.notify("session/cancel", { sessionId: this.session.sessionId });
  }

  stop(): void {
    this.stopped = true;
    this.session?.dispose();
    this.session = null;
    this.child?.kill();
    this.child = null;
  }
}
