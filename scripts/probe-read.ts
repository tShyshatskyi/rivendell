// Probe: can the agent read a course PDF from the linked materials folder?
import { AgentSession, claudeAgentConfig } from "../src/server/agent/session";
import { ensureCourse } from "../src/server/library";
const dir = process.argv[2];
const file = process.argv[3];
const s = new AgentSession(claudeAgentConfig(), { cwd: ensureCourse("probe", "probe"), mcpUrl: "http://127.0.0.1:9/mcp", systemPrompt: "You are a test agent.", additionalDirectories: [dir] });
s.on("update", (u: any) => { if (u.sessionUpdate?.startsWith("tool_call")) console.log("UPD", JSON.stringify(u).slice(0, 700)); });
s.on("chat", (e: any) => e.kind === "agent_text" && process.stdout.write(e.text));
s.on("log", (l: string) => /denied|error/i.test(l) && console.log("LOG", l.trim().slice(0, 300)));
await s.start();
await s.send(`Read pages 1-2 of the PDF "${file}" with the Read tool and tell me its title in one line.`);
await new Promise<void>((r) => s.on("status", (st: string) => st === "ready" && r()));
s.stop(); process.exit(0);
