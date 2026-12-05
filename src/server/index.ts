// Rivendell server: serves the app, the board WebSocket, the MCP endpoint, and runs the tutor agent.
import http from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import type { AgentStatus, ChatEvent, ClientMsg, ServerMsg } from "../shared/protocol";
import { BoardHub } from "./hub";
import { handleMcp } from "./mcp/http";
import { AgentSession, claudeAgentConfig } from "./agent/session";
import { buildActionPrompt, loadSystemPrompt, startPrompt } from "./tutor/messages";
import { ensureCourse, slugify } from "./library";
import { listCourses, materialsRoot, resolveMaterial } from "./materials";
import { compareAnswers } from "./answer";
import { CardDeck } from "./cards";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".pdf": "application/pdf",
  ".md": "text/markdown; charset=utf-8",
};

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Only this machine's own pages may talk to the server (blocks DNS rebinding and other websites). */
export function isLocalHost(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  try {
    return LOCAL_HOSTS.has(new URL(`http://${hostHeader}`).hostname);
  } catch {
    return false;
  }
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // non-browser clients (tests, scripts) send no Origin
  try {
    const u = new URL(origin);
    return (u.protocol === "http:" || u.protocol === "https:") && LOCAL_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

export type ServerOptions = { port?: number; dev?: boolean; startAgent?: boolean };

export async function startServer(opts: ServerOptions = {}): Promise<{ url: string; close(): Promise<void> }> {
  const hub = new BoardHub();
  let browser: WebSocket | null = null;
  let agent: AgentSession | null = null;
  let status: { agent: AgentStatus; detail?: string } = { agent: "idle" };
  let topic: string | undefined;
  let chatLog: ChatEvent[] = [];
  let pendingGuess: string | null = null;
  /** Adds the student's pre-feedback guess to the next message for the tutor. */
  const withGuess = (text: string) => {
    if (!pendingGuess) return text;
    const t = `(My guess before your feedback: ${pendingGuess})
${text}`;
    pendingGuess = null;
    return t;
  };
  let url = "";

  const send = (m: ServerMsg) => {
    if (browser && browser.readyState === browser.OPEN) browser.send(JSON.stringify(m));
  };
  const pushChat = (e: ChatEvent) => {
    chatLog.push(e);
    send({ t: "chat", event: e });
  };
  hub.onTask = (frameId, answerLabel) => send({ t: "task", frameId, answerLabel });
  const setStatus = (agentStatus: AgentStatus, detail?: string) => {
    status = { agent: agentStatus, detail };
    send({ t: "status", ...status, topic });
  };

  async function startLesson(newTopic: string, courseName?: string) {
    agent?.stop();
    topic = newTopic;
    chatLog = [];
    hub.reset();
    const root = materialsRoot();
    const course = courseName && root ? listCourses(root).find((c) => c.name === courseName) : undefined;
    hub.course = course ?? null;
    pendingGuess = null;
    const workspace = ensureCourse(slugify(course ? course.name : newTopic), course ? course.name : newTopic);
    hub.deck = new CardDeck(path.join(workspace, "cards.json"));
    send({ t: "reset" });
    if (opts.startAgent === false) return;
    const cwd = workspace;
    const a = new AgentSession(claudeAgentConfig(), {
      cwd,
      mcpUrl: `${url}/mcp`,
      systemPrompt: loadSystemPrompt(),
      additionalDirectories: course ? [course.dir] : [],
    });
    agent = a;
    a.on("chat", (e: ChatEvent) => agent === a && pushChat(e));
    a.on("status", (s: AgentStatus, d?: string) => agent === a && setStatus(s, d));
    a.on("log", (l: string) => process.env.RIVENDELL_DEBUG && process.stderr.write(`[agent] ${l}`));
    try {
      await a.start();
      await a.send(startPrompt(newTopic, course?.name));
    } catch {
      /* status + chat error already emitted */
    }
  }

  function onClient(m: ClientMsg) {
    switch (m.t) {
      case "board_ack":
      case "snapshot":
        hub.receive(m);
        return;
      case "start":
        if (m.topic.trim()) void startLesson(m.topic.trim(), m.course);
        return;
      case "restart":
        if (topic) void startLesson(topic, hub.course?.name);
        return;
      case "card_next": {
        const c = hub.deck.next();
        send({ t: "card", card: c ? { id: c.id, front: c.front, back: c.back } : undefined });
        return;
      }
      case "card_grade":
        hub.deck.grade(m.id, m.grade);
        return;
      case "guess":
        if (m.text.trim()) pendingGuess = m.text.trim().slice(0, 300);
        return;
      case "cancel":
        void agent?.cancel();
        return;
      case "user":
        if (!m.text.trim()) return;
        pushChat({ kind: "user", text: m.text });
        if (agent) void agent.send(withGuess(m.text));
        else pushChat({ kind: "error", text: "Start a lesson first: type a topic at the top and press Start." });
        return;
      case "action": {
        let quick: ReturnType<typeof compareAnswers>["verdict"] | undefined;
        const expected = m.frameId ? hub.answers.get(m.frameId) : undefined;
        if (m.action === "check" && m.answer?.trim() && expected) {
          quick = compareAnswers(m.answer, expected.answer).verdict;
          if (quick !== "unknown") {
            pushChat({
              kind: "quick",
              verdict: quick,
              text: quick === "correct" ? "Final answer ✓ — the tutor is checking your steps…" : "Final answer ✗ — the tutor is looking at where it went off…",
            });
          }
        }
        const prompt = buildActionPrompt(m.action, { frameId: m.frameId, confidence: m.confidence, answer: m.answer, quick });
        const label = { check: "Check my work", hint: "Hint", rephrase: "Explain differently", disagree: "I disagree", next: "Next" }[m.action];
        pushChat({ kind: "user", text: m.action === "check" ? `${label} (confidence ${m.confidence ?? "?"}/4)` : label });
        if (agent) void agent.send(withGuess(prompt));
        return;
      }
    }
  }

  let vite: import("vite").ViteDevServer | null = null;
  const server = http.createServer(async (req, res) => {
    if (!isLocalHost(req.headers.host) || !isAllowedOrigin(req.headers.origin)) {
      res.writeHead(403, { "content-type": "text/plain" }).end("Forbidden");
      return;
    }
    const u = new URL(req.url ?? "/", "http://localhost");
    if (u.pathname === "/mcp") return void handleMcp(req, res, hub);
    if (u.pathname === "/api/courses") {
      const root = materialsRoot();
      const list = root ? listCourses(root).map((c) => ({ name: c.name })) : [];
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(list));
      return;
    }
    if (u.pathname.startsWith("/materials/")) {
      let file: string;
      try {
        if (!hub.course) throw new Error("no course");
        file = resolveMaterial(hub.course.dir, decodeURIComponent(u.pathname.slice("/materials/".length)));
      } catch {
        res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
        return;
      }
      res.writeHead(200, { "content-type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
      createReadStream(file).pipe(res);
      return;
    }
    if (vite) return vite.middlewares(req, res);
    // production: static files from dist/
    const dist = path.join(ROOT, "dist");
    let file = path.join(dist, decodeURIComponent(u.pathname));
    if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(dist, "index.html");
    if (!existsSync(file)) {
      res.writeHead(503, { "content-type": "text/plain" }).end("Rivendell UI is not built. Run `npm run build` or `npm run dev`.");
      return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const u = new URL(req.url ?? "/", "http://localhost");
    if (u.pathname !== "/ws") return; // Vite HMR handles its own upgrades
    if (!isLocalHost(req.headers.host) || !isAllowedOrigin(req.headers.origin)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  });
  wss.on("connection", (ws: WebSocket) => {
    browser?.close();
    browser = ws;
    const detach = hub.attach(send);
    ws.send(JSON.stringify({ t: "status", ...status, topic } satisfies ServerMsg));
    const replay = hub.replay();
    if (replay.length) ws.send(JSON.stringify({ t: "board", reqId: "replay", ops: replay } satisfies ServerMsg));
    for (const e of chatLog) ws.send(JSON.stringify({ t: "chat", event: e } satisfies ServerMsg));
    ws.on("message", (data) => {
      let m: ClientMsg;
      try {
        m = JSON.parse(data.toString());
      } catch {
        return;
      }
      try {
        onClient(m);
      } catch (e) {
        pushChat({ kind: "error", text: `Server error: ${(e as Error).message}` });
      }
    });
    ws.on("close", () => {
      if (browser === ws) {
        browser = null;
        detach();
      }
    });
  });

  if (opts.dev) {
    const { createServer } = await import("vite");
    vite = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: { server } }, appType: "spa" });
  }

  await new Promise<void>((resolve) => server.listen(opts.port ?? 4646, "127.0.0.1", resolve));
  const addr = server.address();
  url = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : opts.port}`;

  return {
    url,
    async close() {
      agent?.stop();
      wss.clients.forEach((c) => c.terminate());
      await vite?.close();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}
