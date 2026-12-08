// Runs the student's own coding agent (Claude Code via its ACP adapter) as the tutor.
import { agentErrorText, isRateLimit, retryOnRateLimit } from "./errors";
import { findClaudeExecutable } from "./claudeExe";
import { spawn, type ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { Readable, Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import type { AgentStatus, ChatEvent } from "../../shared/protocol";
import { decidePermission } from "./permissions";
import { toChatEvents } from "./events";
import { accountEnv } from "../claudeAccount";

/** unsetEnv: variables taken out of the inherited environment (e.g. CLAUDE_CONFIG_DIR for the default account). */
export type AgentConfig = { id: "claude"; command: string; args: string[]; env?: Record<string, string>; unsetEnv?: string[] };

/** The environment Claude Code starts with: Rivendell's own, with the config's variables set and taken out. */
export function childEnv(base: NodeJS.ProcessEnv, cfg: Pick<AgentConfig, "env" | "unsetEnv">): NodeJS.ProcessEnv {
  const env = { ...base, ...cfg.env };
  for (const k of cfg.unsetEnv ?? []) delete env[k];
  return env;
}

export function claudeAgentConfig(): AgentConfig {
  const require = createRequire(import.meta.url);
  const bin = require.resolve("@zed-industries/claude-agent-acp/dist/index.js");
  // Tool search defers MCP tools behind an extra round trip; the tutor needs them immediately.
  const exe = findClaudeExecutable();
  // on the Claude account chosen in Settings
  const acc = accountEnv();
  return {
    id: "claude",
    command: process.execPath,
    args: [bin],
    // ENABLE_CLAUDEAI_MCP_SERVERS: the student's claude.ai connectors (Notion, Vercel, Gmail…) would add hundreds of tools
    // to every tutor request – over 600k tokens with a few big ones connected – and the tutor needs none of them
    env: { ENABLE_TOOL_SEARCH: "false", ENABLE_CLAUDEAI_MCP_SERVERS: "false", ...(exe ? { CLAUDE_CODE_EXECUTABLE: exe } : {}), ...acc.set },
    ...(acc.unset.length ? { unsetEnv: acc.unset } : {}),
  };
}

// tools a tutor never uses: each one's description goes with every request the lesson makes
const DISALLOWED = [
  "Bash", "Edit", "Write", "NotebookEdit", "Task", "Agent", "WebFetch",
  "WebSearch", "TodoWrite", "ExitPlanMode", "BashOutput", "KillShell", "KillBash", "SlashCommand", "Skill",
  "NotebookRead", "ListMcpResourcesTool", "ReadMcpResourceTool",
];

export type TutorModels = { available: { id: string; name: string; description?: string }[]; current: string | null };

/** The model list a new session reports (ACP config option "model", or the older "models" field). */
export function modelsOf(res: unknown): TutorModels {
  const r = (res ?? {}) as {
    configOptions?: { id: string; currentValue?: string; options?: { value: string; name: string; description?: string | null }[] }[];
    models?: { currentModelId?: string; availableModels?: { modelId: string; name: string; description?: string | null }[] };
  };
  const opt = r.configOptions?.find((o) => o.id === "model");
  if (opt?.options?.length)
    return { available: opt.options.map((o) => ({ id: o.value, name: o.name, ...(o.description ? { description: o.description } : {}) })), current: opt.currentValue ?? null };
  const m = r.models;
  return {
    available: (m?.availableModels ?? []).map((o) => ({ id: o.modelId, name: o.name, ...(o.description ? { description: o.description } : {}) })),
    current: m?.currentModelId ?? null,
  };
}

export type SessionOptions = { cwd: string; mcpUrl: string; systemPrompt: string; additionalDirectories?: string[]; model?: string };

export class AgentSession extends EventEmitter {
  private child: ChildProcess | null = null;
  private conn: acp.ClientConnection | null = null;
  private session: acp.ActiveSession | null = null;
  private queue: string[] = [];
  private busy = false;
  private turn = 0;
  private stopped = false;
  /** The models the student's Claude Code offers, and the one in use. */
  models: TutorModels = { available: [], current: null };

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
        env: childEnv(process.env, this.cfg),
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
            // only the course folder's settings: the student's own Claude Code plugins, hooks and MCP servers would add
            // tens of thousands of tokens to every lesson request (and hit "too many requests" sooner) for nothing
            // strictMcpConfig: only the rivendell server given here, no other MCP servers from anywhere
            claudeCode: { options: { disallowedTools: DISALLOWED, settingSources: ["project", "local"], strictMcpConfig: true } },
          },
        })
        .start();
      this.models = modelsOf(this.session.newSessionResponse);
      // the adapter picks its own model after start; the student's choice is applied on top (aliases like "sonnet" work)
      if (this.opts.model) {
        try {
          await ctx.request("session/set_config_option", { sessionId: this.session.sessionId, configId: "model", value: this.opts.model });
          this.models = { ...this.models, current: this.opts.model };
        } catch (e) {
          this.emit("log", `could not set model ${this.opts.model}: ${e instanceof Error ? e.message : String(e)}
`);
        }
      }
      this.emit("models", this.models);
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

  /** Switch the model of the running session (takes effect from the next turn). */
  async setModel(model: string): Promise<boolean> {
    if (!this.conn || !this.session) return false;
    try {
      await this.conn.agent.request("session/set_config_option", { sessionId: this.session.sessionId, configId: "model", value: model });
      this.models = { ...this.models, current: model };
      this.emit("models", this.models);
      return true;
    } catch (e) {
      this.emit("log", `could not set model ${model}: ${e instanceof Error ? e.message : String(e)}
`);
      return false;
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
      this.chat({ kind: "error", text: agentErrorText(e), ...(isRateLimit(e) ? { limit: true } : {}) });
    } finally {
      this.busy = false;
      if (!this.stopped) this.status("ready");
    }
    void this.pump();
  }

  /** A turn is running or waiting to run. */
  get working(): boolean {
    return this.busy || this.queue.length > 0;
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
