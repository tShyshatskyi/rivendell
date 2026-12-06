// One real tutor turn without the UI: which Claude Code and model answer, and how big the first request is.
// `npx tsx scripts/agent-probe.ts [model]`
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AgentSession, claudeAgentConfig } from "../src/server/agent/session";

const cfg = claudeAgentConfig();
console.log("executable:", cfg.env?.CLAUDE_CODE_EXECUTABLE ?? "(bundled)");
const s = new AgentSession(cfg, {
  cwd: mkdtempSync(path.join(tmpdir(), "rv-probe-")),
  mcpUrl: "http://127.0.0.1:9/mcp",
  systemPrompt: "You are a terse assistant.",
  model: process.argv[2],
});
s.on("models", (m: unknown) => console.log("models:", JSON.stringify(m)));
s.on("log", (l: string) => /model/.test(l) && console.log("log:", l.trim()));
let text = "";
s.on("chat", (e: { kind: string; text?: string }) => {
  if (e.text) text += e.text;
  if (e.kind === "error") console.log("ERROR:", e.text);
});
s.on("update", (u: { sessionUpdate?: string; _meta?: unknown }) => void u);
const t0 = Date.now();
await s.start();
await new Promise<void>((resolve) => {
  s.on("status", (st: string) => st === "ready" && resolve());
  void s.send("Which exact model are you (model id)? Answer in one line.");
});
console.log(`reply in ${((Date.now() - t0) / 1000).toFixed(1)}s:`, text.trim().slice(0, 200));
s.stop();
process.exit(0);
