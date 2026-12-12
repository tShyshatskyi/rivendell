// Rivendell server: serves the app, the board WebSocket, the MCP endpoint, and runs the tutor agent.
import http from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { homedir, hostname } from "node:os";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, type WebSocket } from "ws";
import type { AgentStatus, BoardOp, ChatEvent, ClientMsg, Depth, ServerMsg, SessionRequest } from "../shared/protocol";
import { BoardHub } from "./hub";
import { handleMcp } from "./mcp/http";
import { registerPlanTools } from "./mcp/planTools";
import { registerLessonTools } from "./mcp/lessonTools";
import { accountLabel, chooseAccount, currentAccountId, isAccountId, listClaudeAccounts } from "./claudeAccount";
import { isDepth, PlanStore, planText, sessionRequestOk } from "./plan";
import { CuratorJobs, loadCuratorPrompt, type CuratorAgent } from "./curator";
import { diffMaterials, readSeen, snapshotMaterials } from "./materialsWatch";
import { AgentSession, claudeAgentConfig } from "./agent/session";
import { ExplainGuard } from "./tutor/explainGuard";
import { answerPrompt, buildActionPrompt, loadSystemPrompt, resumePrompt, startPrompt, type ClassContext } from "./tutor/messages";
import { materialUrl, SLIDE_H, SLIDE_W, withLayout } from "./mcp/tools";
import { Screens } from "./screens";
import { ensureCourse, libraryRoot, slugify } from "./library";
import { DeviceStore, type Device } from "./devices";
import { classify, listCourses, listMaterials, materialsRoot, resolveMaterial } from "./materials";
import { compareAnswers } from "./answer";
import { CardDeck } from "./cards";
import { touchEnt } from "./ent";
import { BOARD_LIMIT, SessionRecorder, addTopic, courseGround, classOutline, courseProgress, readCourseProgress, stageFor, withPractised, coursesDir, isCourseSlug, isSessionId, listLibrary, listSessions, readCourse, readSession, removeTopic, listTrash, restoreCourse, renameCourse, renameTopic, setCourseOrder, trashCourse, upsertCourse } from "./courses";
import { computeStats } from "./stats";
import { BEAT_MS, Presence, type HandOver } from "./presence";
import { currentLibrary, moveDeviceFiles, readPlace, useLibrary, writePlace } from "./place";
import { findDriveFolders, findSharedLibrary, lookAtMaterials, nextAccountDir, openClaudeSignIn, pickFolder } from "./setup";
import { FALLBACK_MODELS, isModelId, readTutorSettings, writeTutorSettings, type ModelInfo } from "./tutorSettings";
import { classifyRequest, detectRemoteHost, isForwarded, type Access } from "./access";
import { Prefetcher, prefetchEnabled, registerPrepTools, shiftPacket, shownNote, transcriptOf, type Packet, type PrepAgent } from "./prefetch";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".pdf": "application/pdf",
  ".md": "text/markdown; charset=utf-8",
};

export { isAllowedOrigin, isLocalHost } from "./access";

const COOKIE = "rv_device";
const LOCAL_DEVICE = "this PC";

function tokenOf(req: http.IncomingMessage): string {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return "";
}

/** Reads a request body as text, refusing anything over the limit. */
function readBody(req: http.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** Reads a small JSON body (pairing, device names). */
function readJson(req: http.IncomingMessage, limit = 4096): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

const json = (res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) =>
  res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));

/** Paths a remote device may load before it is paired: the app itself and the pairing call. */
function isPublicPath(p: string): boolean {
  if (p === "/api/ping" || p === "/api/pair/claim") return true;
  return !(p.startsWith("/api/") || p.startsWith("/materials/") || p === "/ws" || p === "/mcp" || p.startsWith("/mcp-prep/") || p.startsWith("/mcp-course/"));
}

export type ServerOptions = {
  port?: number;
  dev?: boolean;
  startAgent?: boolean;
  /** Replaces the helper agent that prepares the next step (tests). */
  prepAgent?: (mcpUrl: string) => PrepAgent;
  /** Replaces the agent that checks a course's new materials (tests). */
  curatorAgent?: (mcpUrl: string) => CuratorAgent;
  /** The PC's Tailscale name. Omitted: detected in the background; null: no remote access (tests). */
  remoteHost?: string | null;
  /** This computer's name in the shared library (default: the hostname). */
  computerName?: string;
};

export async function startServer(
  opts: ServerOptions = {},
): Promise<{ url: string; close(): Promise<void>; /** test hook: prepare the next step now */ prefetchNow(): void }> {
  const hub = new BoardHub();
  let remoteHost: string | null = opts.remoteHost ?? null;
  if (opts.remoteHost === undefined) void detectRemoteHost().then((h) => (remoteHost = h));
  const devices = new DeviceStore(moveDeviceFiles());
  /** Other computers on the same library (Google Drive): who has Rivendell open, and lessons handed over. */
  const presence = new Presence(libraryRoot, opts.computerName ?? hostname());
  let handedOver: HandOver | null = null;
  /** The device behind each browser socket, so removing a device can cut it off. */
  const deviceOf = new Map<WebSocket, { id: string | null; name: string }>();
  const accessOf = (req: http.IncomingMessage): Access =>
    classifyRequest({ host: req.headers.host, origin: req.headers.origin, forwarded: isForwarded(req.headers) }, remoteHost);
  const wsSend = (ws: WebSocket | null, m: ServerMsg) => {
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
  };
  // which screen does what: one screen is the whole app; with a tablet as the board, the PC is the desk
  const screens = new Screens<WebSocket>({
    role: (c, role) => wsSend(c, { t: "role", role }),
    kick: (c, by) => {
      wsSend(c, { t: "replaced", by });
      c.close(4001, "replaced");
    },
  });
  /** The screen the tutor's drawings currently go to. */
  let holder: WebSocket | null = null;
  let detachHolder: () => void = () => {};
  let desk: WebSocket | null = null;
  /** After screens join or leave: give the board to the right screen, the mirror to the desk. */
  const settleScreens = () => {
    const h = screens.holder();
    if (h !== holder) {
      detachHolder();
      holder = h;
      if (h) {
        detachHolder = hub.attach((m) => wsSend(h, m));
        // it rebuilds the board from the server: synced scene (student strokes too) + the tutor's later ops
        wsSend(h, { t: "board", reqId: "replay", ops: [{ op: "load", elements: [], files: {} }, ...hub.replay()] });
        hub.replayed();
      } else detachHolder = () => {};
    }
    const d = screens.desk();
    if (d !== desk) {
      if (!!d !== !!desk) noteScreens();
      desk = d;
      if (d) {
        const sc = hub.scene();
        wsSend(d, { t: "mirror", elements: sc.elements, files: sc.files, reset: true });
        const f = hub.layout.latest();
        if (f) wsSend(d, { t: "follow", frameId: f.id });
      }
    }
  };
  /** Tells the tutor how many screens the student has, with the next message. */
  const screensNote = () =>
    screens.desk()
      ? "[SCREENS two] I now have two screens: the PC shows the chat and the task card, I write on a tablet that shows only the board. Put long text in chat and full task text in `statement`; keep the board for drawings, short headers and my writing."
      : "[SCREENS one] I am back to one screen (chat and board side by side).";
  let lastScreens = "";
  const noteScreens = () => {
    const n = screensNote();
    if (n === lastScreens) return;
    lastScreens = n;
    if (agent) pendingNotes.push(n);
  };
  hub.onCard = (card) => send({ t: "task_card", card });
  hub.onApplied = (ops) => {
    for (const op of ops) if (op.op === "focus") wsSend(desk, { t: "follow", frameId: op.frameId });
  };
  let agent: AgentSession | null = null;
  let status: { agent: AgentStatus; detail?: string } = { agent: "idle" };
  let topic: string | undefined;
  let chatLog: ChatEvent[] = [];
  /** The current course's Ent (sent on lesson start and to every newly connected browser). */
  let entMsg: Extract<ServerMsg, { t: "ent" }> | null = null;
  let pendingNotes: string[] = [];
  const explainGuard = new ExplainGuard();
  /** Adds context notes ([SHOWN] steps, [TIME]) to the next message for the tutor; each one starts a new turn. */
  const withNotes = (text: string) => {
    hub.turn++;
    const parts = [...pendingNotes];
    const plan = planStore.plan;
    if (plan) {
      const used = Math.max(0, Math.round((Date.now() - Date.parse(plan.started)) / 60_000));
      const at = plan.items.findIndex((i) => !i.done && !i.skip);
      parts.push(`[TIME] ${used} min in; ${at < 0 ? "all plan items are done" : `on plan item ${at + 1}`}.`);
    }
    pendingNotes = [];
    return [...parts, text].join("\n");
  };
  let lesson: { cwd: string; dirs: string[] } | null = null;
  let prefetchedFor: string | null = null;
  const prefetcher = new Prefetcher(
    (token) => {
      const mcpUrl = `${url}/mcp-prep/${token}`;
      if (opts.prepAgent) return opts.prepAgent(mcpUrl);
      const a = new AgentSession(claudeAgentConfig(), {
        cwd: lesson?.cwd ?? process.cwd(),
        mcpUrl,
        systemPrompt: loadSystemPrompt(),
        additionalDirectories: lesson?.dirs ?? [],
        model: readTutorSettings(libraryRoot()).model,
      });
      a.on("log", (l: string) => process.env.RIVENDELL_DEBUG && process.stderr.write(`[prep] ${l}`));
      return a;
    },
    {
      setup: (h) => {
        h.course = hub.course;
        h.deck = hub.deck;
        h.topics = hub.topics;
      },
    },
  );
  /** When the tutor has just set a task, prepare the following step in the background. */
  function maybePrefetch() {
    if (!prefetchEnabled() || !lesson) return;
    const latest = hub.layout.latest();
    if (!latest || latest.kind !== "task" || prefetchedFor === latest.id) return;
    prefetchedFor = latest.id;
    const titles = hub.layout.all().filter((f) => f.kind !== "feedback").map((f) => f.title);
    prefetcher.start(transcriptOf(chatLog), titles);
  }
  async function playPacket(p: Packet) {
    const shifted = shiftPacket(p, hub.layout.nextFrameY);
    const first = shifted.frames.find((f) => f.kind === "explain") ?? shifted.frames[0];
    const ops: BoardOp[] = shifted.ops.filter((o) => o.op !== "focus");
    if (first) ops.push({ op: "focus", frameId: first.id });
    hub.layout.importFrames(shifted.frames);
    for (const f of shifted.frames) hub.sentFrames.set(f.id, `${f.x},${f.y},${f.w},${f.h}`);
    if (p.taskFrameId && p.answer) hub.answers.set(p.taskFrameId, p.answer);
    try {
      await hub.apply(ops);
    } catch (e) {
      pushChat({ kind: "error", text: `Could not show the prepared step: ${(e as Error).message}` });
      if (agent) void agent.send(withNotes(buildActionPrompt("next", {})));
      return;
    }
    const hasTask = p.taskFrameId && p.taskFrameId !== first?.id;
    pushChat({ kind: "agent_text", id: `prep-${first?.id ?? "x"}`, text: p.chat + (hasTask ? " (The task is in the next frame on the right.)" : "") });
    if (p.taskFrameId) send({ t: "task", frameId: p.taskFrameId, answerLabel: p.answer ? (p.answer.label ?? "Final answer") : undefined, workId: hub.layout.workOf(p.taskFrameId)?.id });
    pendingNotes.push(shownNote(p, shifted.frames.map((f) => f.title)));
    maybePrefetch();
  }
  let url = "";

  /** The task being worked on, as last sent: a screen that connects (a reloaded page) gets it too. */
  let taskMsg: ServerMsg | null = null;
  const send = (m: ServerMsg) => {
    if (m.t === "task") taskMsg = m;
    else if (m.t === "reset") taskMsg = null;
    for (const ws of screens.all()) wsSend(ws, m);
  };
  const pushChat = (e: ChatEvent) => {
    chatLog.push(e);
    recorder?.add(e);
    send({ t: "chat", event: e });
  };
  hub.onTask = (frameId, answerLabel) => send({ t: "task", frameId, answerLabel, workId: hub.layout.workOf(frameId)?.id });
  const setStatus = (agentStatus: AgentStatus, detail?: string) => {
    status = { agent: agentStatus, detail };
    send({ t: "status", ...status, topic });
  };

  /** The lesson being recorded, and the message that tells the browser about it. */
  let recorder: SessionRecorder | null = null;
  /** The last few lessons, so a board saved just as a new lesson starts still reaches its own lesson. */
  const recentRecorders: SessionRecorder[] = [];
  let lessonMsg: Extract<ServerMsg, { t: "lesson" }> | null = null;
  /** The syllabus class the open lesson goes over, if it does (its brief is saved there). */
  let lessonClass: { slug: string; id: string } | null = null;
  const beat = () =>
    presence.beat(Date.now(), lessonMsg ? { course: lessonMsg.course, topic: lessonMsg.topic, sessionId: lessonMsg.sessionId } : null, {
      url: remoteHost ? `https://${remoteHost}` : null,
      handedOver,
    });
  const beatTimer = setInterval(beat, BEAT_MS);
  beatTimer.unref?.();
  /** The plan the tutor keeps for this lesson; saved with the lesson and shown above the chat. */
  const planStore = new PlanStore(undefined, (plan) => {
    if (plan) recorder?.savePlan(plan);
    send({ t: "plan", plan });
  });
  let lastSession: SessionRequest | undefined;
  let lastDepth: Depth = "standard";

  /** "Check for new materials": a short-lived agent per check, with its own MCP endpoint. */
  const curator = new CuratorJobs((token, slug, materialsDir) => {
    const mcpUrl = `${url}/mcp-course/${token}`;
    if (opts.curatorAgent) return opts.curatorAgent(mcpUrl);
    const a = new AgentSession(claudeAgentConfig(), {
      cwd: path.join(coursesDir(), slug),
      mcpUrl,
      systemPrompt: loadCuratorPrompt(),
      additionalDirectories: [materialsDir],
      // skimming file titles and headings needs no big model
      model: "sonnet",
    });
    a.on("log", (l: string) => process.env.RIVENDELL_DEBUG && process.stderr.write(`[course agent] ${l}`));
    let lastError: string | undefined;
    a.on("chat", (e: ChatEvent) => {
      if (e.kind === "error") lastError = e.text;
    });
    return {
      async run(prompt: string) {
        await a.start();
        await new Promise<void>((resolve) => {
          let busy = false;
          a.on("status", (st: AgentStatus) => {
            if (st === "busy") busy = true;
            else if ((busy && st === "ready") || st === "error") resolve();
          });
          void a.send(prompt);
        });
        if (lastError) throw new Error(lastError);
      },
      stop: () => a.stop(),
    };
  });
  /** The KSE folder linked to a library course, if it can be found. */
  const materialsDirOf = (kseCourse?: string) => {
    const root = materialsRoot();
    return kseCourse && root ? (listCourses(root).find((c) => c.name === kseCourse)?.dir ?? null) : null;
  };

  async function startLesson(newTopic: string, courseName?: string, courseSlug?: string, session?: SessionRequest, resume?: { slug: string; id: string }, depth: Depth = "standard") {
    // continuing a saved practice: its record, board, chat and plan come back
    const saved = resume ? readSession(resume.slug, resume.id) : null;
    if (resume && !saved) {
      pushChat({ kind: "error", text: "That practice couldn't be found any more." });
      return;
    }
    const busy = resume ? presence.busyElsewhere(resume.slug, resume.id, Date.now()) : null;
    if (busy) {
      // not recorded into whatever lesson is open here
      send({ t: "chat", event: { kind: "error", text: `This practice is open on ${busy} right now. Press “Continue on another computer” there first, or open ${busy}'s Rivendell from Home.` } });
      return;
    }
    if (resume && handedOver?.sessionId === resume.id) handedOver = null; // taken back here
    if (resume) {
      courseSlug = resume.slug;
      newTopic = saved!.meta.topic;
    }
    lastSession = session;
    lastDepth = depth;
    planStore.plan = null; // the old lesson keeps its saved plan
    send({ t: "plan", plan: null });
    agent?.stop();
    prefetcher.stop();
    prefetchedFor = null;
    pendingNotes = [];
    lastScreens = "";
    if (screens.desk()) noteScreens();
    topic = newTopic;
    chatLog = [];
    hub.reset();
    // which course: a library course opened on Home, else the KSE course chosen at the top, else "Quick lessons"
    const libCourse = courseSlug && isCourseSlug(courseSlug) ? readCourse(courseSlug) : null;
    const kseName = courseName ?? libCourse?.kseCourse;
    const root = materialsRoot();
    const course = kseName && root ? listCourses(root).find((c) => c.name === kseName) : undefined;
    hub.course = course ?? null;
    const slug = libCourse ? courseSlug! : courseName ? slugify(courseName) : "quick-lessons";
    const title = libCourse?.title ?? courseName ?? "Quick lessons";
    const workspace = ensureCourse(slug, title);
    upsertCourse(slug, title, course?.name);
    // a planned session is on topics the course already has: its title (the topics joined) is not a topic of its own
    if (session) for (const t of session.topics) addTopic(slug, t);
    else addTopic(slug, newTopic);
    recorder?.flush();
    const onSaveError = (e: unknown) => process.stderr.write(`[library] could not save the lesson: ${e}\n`);
    const rec = (resume && SessionRecorder.resume(resume.slug, resume.id, undefined, onSaveError)) || new SessionRecorder(slug, newTopic, undefined, onSaveError);
    recorder = rec;
    recentRecorders.unshift(rec);
    recentRecorders.length = Math.min(recentRecorders.length, 3);
    lessonMsg = { t: "lesson", course: slug, courseTitle: title, topic: newTopic, sessionId: rec.meta.id };
    hub.deck = new CardDeck(path.join(workspace, "cards.json"));
    hub.topics = session ? [...session.topics] : [newTopic];
    send({ t: "reset" });
    const ent = touchEnt(workspace, new Date());
    // the Ent grows with the course's progress (a new course starts as an acorn)
    entMsg = { t: "ent", stage: stageFor(courseProgress(readCourseProgress(slug) ?? { topics: [] })), awayDays: ent.awayDays };
    send(entMsg);
    send(lessonMsg);
    beat();
    // a lesson on one class of the syllabus (a continued one is found by its title, the lesson's topic)
    const klass = libCourse?.classes?.find((k) => (session?.classId ? k.id === session.classId : !!saved && k.title === newTopic));
    const cls: ClassContext | undefined = klass && {
      title: klass.title,
      when: klass.when,
      brief: klass.brief,
      stale: klass.briefStale,
      sources: klass.sources,
      readings: klass.readings,
      outline: classOutline(libCourse!.classes!, klass.id),
    };
    lessonClass = klass ? { slug, id: klass.id } : null;
    let resumeText: string | null = null;
    if (saved) {
      chatLog = [...saved.chat];
      for (const e of chatLog) send({ t: "chat", event: e });
      const board = saved.board as { elements?: { id: string; type: string; isDeleted?: boolean; x: number; y: number; width: number; height: number; name?: string }[]; files?: Record<string, unknown> } | null;
      const frames = (board?.elements ?? []).filter((e) => e.type === "frame" && !e.isDeleted).sort((a, b) => a.y - b.y || a.x - b.x);
      hub.layout.importFrames(
        frames.map((f) => ({ id: f.id, kind: (f.name ?? "").startsWith("Feedback") ? "feedback" : "explain", title: f.name ?? "", x: f.x, y: f.y, w: f.width, h: f.height })),
      );
      for (const f of hub.layout.all()) hub.sentFrames.set(f.id, `${f.x},${f.y},${f.w},${f.h}`);
      if (board?.elements?.length) {
        await hub.apply([{ op: "load", elements: board.elements, files: board.files ?? {} }]).catch((e: Error) => pushChat({ kind: "error", text: `Couldn't put the saved board back: ${e.message}` }));
      }
      if (saved.plan) {
        // the break doesn't count as time used
        const gap = Math.max(0, Date.now() - Date.parse(saved.meta.updated));
        planStore.plan = { ...saved.plan, started: new Date(Date.parse(saved.plan.started) + gap).toISOString() };
        send({ t: "plan", plan: planStore.plan });
      }
      resumeText = resumePrompt({
        topic: newTopic,
        when: new Date(saved.meta.started).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
        transcript: transcriptOf(chatLog),
        frames: frames.map((f) => f.name ?? f.id),
        plan: planStore.plan ? planText(planStore.plan) : undefined,
        course: course?.name,
        cls,
      });
    }
    lesson = { cwd: workspace, dirs: course ? [course.dir] : [] };
    if (opts.startAgent === false) return;
    const wanted = (session?.topics ?? [newTopic]).map((t) => t.toLowerCase());
    const topicSources = (libCourse?.topics ?? [])
      .filter((t) => t.sources?.length && wanted.includes(t.title.toLowerCase()))
      .map((t) => ({ topic: t.title, sources: t.sources! }));
    const ground = courseGround(slug, session?.topics ?? [newTopic], rec.meta.id);
    await launchTutor(resumeText ?? startPrompt(newTopic, course?.name, session, topicSources, session?.depth ?? depth, cls, ground));
  }

  /** An error from the tutor; when it is the account's limit, it offers another signed-in Claude account. */
  function withSwitch(e: ChatEvent): ChatEvent {
    if (e.kind !== "error" || !e.limit) return e;
    const cur = currentAccountId();
    const other = listClaudeAccounts().find((x) => x.signedIn && x.id !== cur);
    return { kind: "error", text: e.text, ...(other ? { switchTo: { id: other.id, label: accountLabel(other) } } : {}) };
  }

  /** Start the tutor for the open lesson, on the Claude account chosen in Settings, and send it its first message. */
  async function launchTutor(first: string) {
    if (!lesson) return;
    const a = new AgentSession(claudeAgentConfig(), {
      cwd: lesson.cwd,
      mcpUrl: `${url}/mcp`,
      systemPrompt: loadSystemPrompt(),
      additionalDirectories: lesson.dirs,
      model: readTutorSettings(libraryRoot()).model,
    });
    agent = a;
    // remember what this Claude Code offers, so Settings can list it even before the next lesson
    a.on("models", (m: { available: ModelInfo[] }) => {
      if (m.available.length) writeTutorSettings(libraryRoot(), { knownModels: m.available });
    });
    a.on("chat", (e: ChatEvent) => {
      if (agent !== a) return;
      explainGuard.see(e, hub.turn);
      pushChat(withSwitch(e));
    });
    a.on("status", (s: AgentStatus, d?: string) => {
      if (agent !== a) return;
      setStatus(s, d);
      if (s !== "ready") return;
      // a turn that drew a picture but said almost nothing about it gets one nudge to explain it (the student
      // saw "The graph is complete. Press Next" under a new graph, more than once)
      const nudge = explainGuard.nudge(hub.turn, hub.taskTurn);
      if (nudge) {
        void a.send(withNotes(nudge));
        explainGuard.nudged(hub.turn);
        return;
      }
      maybePrefetch();
    });
    a.on("log", (l: string) => process.env.RIVENDELL_DEBUG && process.stderr.write(`[agent] ${l}`));
    try {
      await a.start();
      // the lesson's first message is a turn of its own (a check of the last lesson's turn must not carry over)
      hub.turn++;
      await a.send(first);
    } catch {
      /* status + chat error already emitted */
    }
  }

  /**
   * Use another Claude account from now on. In a lesson the tutor finishes what it is saying, then a fresh tutor on
   * the new account takes over the same lesson (board, chat and plan stay as they are). Returns when it applies.
   */
  function switchAccount(id: string): "now" | "after-reply" | "next-lesson" {
    chooseAccount(id);
    // a step prepared on the old account is dropped; the next one is prepared on the new account
    prefetcher.stop();
    prefetchedFor = null;
    const old = agent;
    if (!old || !lesson || !lessonMsg) return "next-lesson";
    const label = accountLabel(listClaudeAccounts().find((x) => x.id === id) ?? { id });
    const take = () => {
      if (agent !== old) return; // a new lesson started meanwhile: it already runs on the new account
      old.stop();
      agent = null;
      pushChat({ kind: "error", info: true, text: `The tutor now runs on ${label}. It picks up where you stopped.` });
      void launchTutor(
        resumePrompt({
          topic: topic ?? lessonMsg?.topic ?? "",
          when: "today",
          transcript: transcriptOf(chatLog),
          frames: hub.layout.all().map((f) => f.title),
          plan: planStore.plan ? planText(planStore.plan) : undefined,
          course: hub.course?.name,
          switched: true,
        }),
      );
    };
    if (!old.working) {
      take();
      return "now";
    }
    const onStatus = (st: AgentStatus) => {
      if (st === "busy" || old.working) return;
      old.off("status", onStatus);
      take();
    };
    old.on("status", onStatus);
    return "after-reply";
  }

  function onClient(m: ClientMsg) {
    switch (m.t) {
      case "board_ack":
      case "snapshot":
        hub.receive(m);
        return;
      case "start":
        if (m.topic.trim()) void startLesson(m.topic.trim(), m.course, m.courseSlug, sessionRequestOk(m.session) ? m.session : undefined, undefined, isDepth(m.depth) ? m.depth : "standard");
        return;
      case "resume":
        // already running: just show it
        if (recorder?.meta.id === m.sessionId && lessonMsg) send(lessonMsg);
        else if (isCourseSlug(m.course) && isSessionId(m.sessionId)) void startLesson("", undefined, undefined, undefined, { slug: m.course, id: m.sessionId });
        return;
      case "hand_over": {
        if (!lessonMsg || !recorder) return;
        const scene = hub.savedScene();
        if (scene) recorder.saveBoard(JSON.stringify(scene));
        recorder.flush();
        handedOver = { course: lessonMsg.course, topic: lessonMsg.topic, sessionId: lessonMsg.sessionId, updated: recorder.meta.updated };
        const gone = lessonMsg.topic;
        agent?.stop();
        agent = null;
        prefetcher.stop();
        prefetchedFor = null;
        recorder = null;
        lessonMsg = null;
        topic = "";
        chatLog = [];
        planStore.plan = null;
        hub.reset();
        send({ t: "plan", plan: null });
        send({ t: "reset" });
        setStatus("idle");
        send({ t: "handed_over", topic: gone });
        beat();
        return;
      }
      case "restart":
        if (topic) void startLesson(topic, hub.course?.name, lessonMsg?.course, lastSession, undefined, lastDepth);
        return;
      case "switch_account": {
        if (isAccountId(m.id) && listClaudeAccounts().some((x) => x.id === m.id && x.signedIn)) switchAccount(m.id);
        return;
      }
      case "cancel":
        void agent?.cancel();
        return;
      case "user":
        if (!m.text.trim()) return;
        pushChat({ kind: "user", text: m.text });
        if (m.answer) recorder?.check();
        if (agent) void agent.send(withNotes(m.answer ? answerPrompt(m.text) : m.text));
        else pushChat({ kind: "error", text: "Start a lesson first: type a topic at the top and press Start." });
        return;
      case "plan_skip": {
        const item = planStore.plan?.items[m.item - 1];
        if (!item || !planStore.skip(m.item, m.skip)) return;
        // the tutor reads it with the student's next message, before it teaches anything else
        pendingNotes = pendingNotes.filter((n) => !n.startsWith(`[PLAN] item ${m.item} `));
        pendingNotes.push(
          m.skip
            ? `[PLAN] item ${m.item} "${item.title}": I unticked it. Leave it out; don't teach or check it, and don't count it as a weak spot.`
            : `[PLAN] item ${m.item} "${item.title}": I ticked it again. Teach it in its place in the plan.`,
        );
        return;
      }
      case "plan_go": {
        if (!agent || !planStore.plan) return;
        const skipped = planStore.plan.items.filter((i) => i.skip).map((i) => `"${i.title}"`);
        // the [PLAN] notes already carry each unticked part; [GO] says the plan is settled
        pendingNotes = pendingNotes.filter((n) => !n.startsWith("[PLAN] item "));
        void agent.send(
          withNotes(
            `[GO] I've looked at the plan.${skipped.length ? ` Leave out ${skipped.join(", ")}: I don't need ${skipped.length === 1 ? "it" : "them"}.` : " Keep all of it."} Start now: your 1-2 opening questions, then teach.`,
          ),
        );
        return;
      }
      case "choice": {
        const picked = hub.pickChoice(m.index);
        if (!picked) return;
        pushChat({ kind: "user", text: `My answer: ${picked}` });
        recorder?.check();
        // the app shows the verdict itself (the tutor once went straight on and left a wrong answer unjudged);
        // the tutor's part is the misconception behind a wrong pick
        if (agent) {
          const c = hub.card;
          const right = c?.correct === undefined ? null : c.picked === c.correct;
          const note =
            right === null
              ? "(Judge this answer before anything else: start your reply with ✓ Correct or ✗ Not yet and say why in a sentence or two.)"
              : right
                ? "(The app already showed the student ✓ Correct and your reason. Don't repeat the verdict: go on with the lesson's next step, explained in full in chat.)"
                : `(The app already showed the student ✗ Not yet, the right option ${String.fromCharCode(65 + c!.correct!)}) and your reason. Start your reply with ✗ and, in 2-3 sentences, the thinking that leads to the wrong option and why it fails, on the picture if there is one. Then go on.)`;
          void agent.send(withNotes(`[CHOICE] ${picked}\n${note}`));
        }
        return;
      }
      case "slide_to_board": {
        // the student puts a lecture page on the board to write on it
        const c = hub.course;
        if (!c || !lessonMsg || !Number.isInteger(m.page) || m.page < 1) return;
        try {
          resolveMaterial(c.dir, m.file);
        } catch {
          return;
        }
        if (!m.file.toLowerCase().endsWith(".pdf") || classify(m.file.split("/").pop() ?? m.file) === "answers") return;
        const name = (m.file.split("/").pop() ?? m.file).replace(/\.pdf$/i, "");
        const f = hub.layout.newFrame("explain", `${name}, p. ${m.page}`);
        const pos = hub.layout.place(f.id, SLIDE_W, SLIDE_H);
        const ops: BoardOp[] = [
          { op: "frame", id: f.id, kind: f.kind, title: f.title, x: f.x, y: f.y, w: f.w, h: f.h },
          { op: "pdf", frameId: f.id, id: randomUUID(), url: materialUrl(m.file), page: m.page, x: pos.x, y: pos.y, w: SLIDE_W, h: SLIDE_H },
          { op: "focus", frameId: f.id },
        ];
        hub
          .apply(withLayout(hub, ops))
          .then(() => pendingNotes.push(`[SLIDE] I put ${m.file} page ${m.page} on the board (frame ${f.id}) to write on it.`))
          .catch((e: Error) => pushChat({ kind: "error", text: `Couldn't put the slide on the board: ${e.message}` }));
        return;
      }
      case "my_space": {
        // a frame of the student's own, left of the frame they were on (the tutor's feedback is on the right): they
        // explain their thinking there, then press Check. Pressed again, it takes them back to the same space.
        if (!lessonMsg) return;
        const anchor = [...hub.layout.all()].reverse().find((x) => x.kind === "task" || x.kind === "explain");
        const known = anchor ? hub.layout.all().find((x) => x.kind === "space" && x.forTask === anchor.id) : undefined;
        const f = anchor ? hub.layout.spaceFor(anchor.id) : hub.layout.newFrame("space", "My space: explain your thinking");
        const focus: BoardOp = { op: "focus", frameId: f.id, ...(anchor ? { alsoShow: anchor.id } : {}) };
        const ops: BoardOp[] = known ? [focus] : [{ op: "frame", id: f.id, kind: f.kind, title: f.title, x: f.x, y: f.y, w: f.w, h: f.h }, focus];
        void hub
          .apply(withLayout(hub, ops))
          .then(() => send({ t: "task", frameId: f.id }))
          .catch((e: Error) => pushChat({ kind: "error", text: `Couldn't open your space: ${e.message}` }));
        return;
      }
      case "action": {
        if (m.action === "next") {
          const packet = prefetcher.take();
          if (packet) {
            pushChat({ kind: "user", text: "Next" });
            void playPacket(packet);
            return;
          }
        }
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
        if (m.action === "check") recorder?.check();
        const space = !!m.frameId && hub.layout.get(m.frameId)?.kind === "space";
        if (m.action === "check" && !m.frameId) hub.workRegion = m.region ?? null;
        const prompt = buildActionPrompt(m.action, { frameId: m.frameId, confidence: m.confidence, answer: m.answer, quick, space, work: !!m.region });
        const label = { check: "Check my work", hint: "Hint", rephrase: "Explain differently", disagree: "I disagree", next: "Next" }[m.action];
        pushChat({ kind: "user", text: m.action === "check" ? `${label} (confidence ${m.confidence ?? "?"}/4)` : label });
        if (agent) {
          const text = withNotes(prompt);
          if (m.action === "check") explainGuard.expectVerdict(hub.turn);
          void agent.send(text);
        }
        return;
      }
    }
  }

  let vite: import("vite").ViteDevServer | null = null;
  const server = http.createServer(async (req, res) => {
    const access = accessOf(req);
    const u = new URL(req.url ?? "/", "http://localhost");
    // the agent's endpoints belong to this PC only, whoever asks
    const agentPath = u.pathname === "/mcp" || u.pathname.startsWith("/mcp-prep/") || u.pathname.startsWith("/mcp-course/");
    if (access === "forbidden" || (agentPath && access !== "local")) {
      res.writeHead(403, { "content-type": "text/plain" }).end("Forbidden");
      return;
    }
    const device: Device | null = access === "remote" ? devices.verify(tokenOf(req), Date.now()) : null;
    if (access === "remote" && !device && !isPublicPath(u.pathname)) {
      res.writeHead(401, { "content-type": "text/plain" }).end("Pair this device first");
      return;
    }
    if (u.pathname === "/api/pair/start" && req.method === "POST") {
      if (access !== "local") return void json(res, 403, { error: "Pair new devices from the PC" });
      if (!remoteHost) return void json(res, 409, { error: "no-remote-host" });
      const p = devices.startPairing(Date.now());
      return void json(res, 200, { ...p, url: `https://${remoteHost}/pair#${p.code}` });
    }
    if (u.pathname === "/api/pair/claim" && req.method === "POST") {
      let body: { code?: unknown; name?: unknown };
      try {
        body = (await readJson(req)) as typeof body;
      } catch {
        return void json(res, 400, { reason: "invalid" });
      }
      const r = devices.claim(String(body.code ?? ""), String(body.name ?? ""), Date.now());
      if (!r.ok) return void json(res, 403, { reason: r.reason });
      const cookie = `${COOKIE}=${r.token}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Strict`;
      return void json(res, 200, { device: r.device }, { "set-cookie": cookie });
    }
    if (u.pathname === "/api/devices" && req.method === "GET") return void json(res, 200, devices.list());
    if (u.pathname.startsWith("/api/devices/") && req.method === "DELETE") {
      const id = decodeURIComponent(u.pathname.slice("/api/devices/".length));
      if (!devices.remove(id)) return void json(res, 404, { error: "unknown device" });
      for (const [ws, d] of deviceOf) if (d.id === id) ws.close(4003, "device removed");
      res.writeHead(204).end();
      return;
    }
    // a change to the library or the folders that went through: every open screen loads it again
    if (req.method !== "GET" && (u.pathname.startsWith("/api/library") || u.pathname === "/api/place")) {
      res.once("finish", () => {
        if (res.statusCode < 400) send({ t: "library_changed" });
      });
    }
    // ---- library: Home, courses, topics, saved practice
    if (u.pathname === "/api/library" && req.method === "GET") {
      const courses = listLibrary();
      const sessions = courses.flatMap((c) => listSessions(c.slug));
      const cards = courses.flatMap((c) => {
        try {
          const raw = JSON.parse(readFileSync(path.join(coursesDir(), c.slug, "cards.json"), "utf8")) as { cards?: { grades?: string[] }[] };
          return (raw.cards ?? []).map((x) => ({ grades: Array.isArray(x.grades) ? x.grades : [] }));
        } catch {
          return [];
        }
      });
      const active = lessonMsg ? { course: lessonMsg.course, topic: lessonMsg.topic } : null;
      return void json(res, 200, { courses, stats: computeStats(sessions, cards, new Date()), active, trash: listTrash() });
    }
    if (u.pathname === "/api/library/courses" && req.method === "POST") {
      let body: { title?: unknown; kseCourse?: unknown };
      try {
        body = (await readJson(req)) as typeof body;
      } catch {
        return void json(res, 400, { error: "bad json" });
      }
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      if (!title) return void json(res, 400, { error: "a course needs a name" });
      let slug = slugify(title);
      for (let i = 2; readCourse(slug) && readCourse(slug)!.title !== title; i++) slug = `${slugify(title).slice(0, 56)}-${i}`;
      ensureCourse(slug, title);
      upsertCourse(slug, title, typeof body.kseCourse === "string" && body.kseCourse ? body.kseCourse : undefined);
      return void json(res, 200, { slug });
    }
    const restore = /^\/api\/library\/trash\/([^/]+)\/restore$/.exec(u.pathname);
    if (restore && req.method === "POST") {
      const slug = restoreCourse(decodeURIComponent(restore[1]));
      if (!slug) return void json(res, 404, { error: "nothing to restore" });
      return void json(res, 200, { slug });
    }
    if (u.pathname === "/api/library/order" && req.method === "PUT") {
      let body: { slugs?: unknown };
      try {
        body = (await readJson(req)) as typeof body;
      } catch {
        return void json(res, 400, { error: "bad json" });
      }
      if (!Array.isArray(body.slugs) || !body.slugs.every((x) => typeof x === "string")) return void json(res, 400, { error: "slugs must be a list" });
      setCourseOrder(body.slugs as string[]);
      res.writeHead(204).end();
      return;
    }
    const courseRoute = /^\/api\/library\/courses\/([a-z0-9-]+)(?:\/(topics|sessions|materials|cards)(?:\/([^/]+))?)?$/.exec(u.pathname);
    if (courseRoute) {
      const [, slug, kind, id] = courseRoute;
      const course = readCourse(slug);
      if (!course) return void json(res, 404, { error: "no such course" });
      if (!kind && req.method === "GET") {
        const sessions = listSessions(slug);
        return void json(res, 200, { slug, ...withPractised(course, sessions), sessions });
      }
      if (!kind && req.method === "PATCH") {
        let body: { title?: unknown; kseCourse?: unknown };
        try {
          body = (await readJson(req)) as typeof body;
        } catch {
          return void json(res, 400, { error: "bad json" });
        }
        if (typeof body.kseCourse === "string" && body.kseCourse) {
          if (!materialsDirOf(body.kseCourse)) return void json(res, 400, { error: "no such KSE course" });
          upsertCourse(slug, course.title, body.kseCourse);
          if (body.title === undefined) return void json(res, 200, { title: course.title });
        }
        if (typeof body.title !== "string" || !renameCourse(slug, body.title)) return void json(res, 400, { error: "a course needs a name" });
        if (lessonMsg?.course === slug) {
          lessonMsg = { ...lessonMsg, courseTitle: body.title.trim().slice(0, 120) };
          send(lessonMsg);
        }
        return void json(res, 200, { title: readCourse(slug)!.title });
      }
      if (!kind && req.method === "DELETE") {
        if (lessonMsg?.course === slug) return void json(res, 409, { error: "a lesson of this course is running; start another lesson first" });
        trashCourse(slug);
        res.writeHead(204).end();
        return;
      }
      if (kind === "topics" && id && req.method === "PATCH") {
        let body: { title?: unknown };
        try {
          body = (await readJson(req)) as typeof body;
        } catch {
          return void json(res, 400, { error: "bad json" });
        }
        const before = course.topics.find((t) => t.id === decodeURIComponent(id))?.title;
        const r = typeof body.title === "string" ? renameTopic(slug, decodeURIComponent(id), body.title) : "missing";
        if (r === "taken") return void json(res, 409, { error: "this course already has a topic with that name" });
        if (r === "missing") return void json(res, 404, { error: "no such topic" });
        // the topic's practice cards follow it
        const after = readCourse(slug)?.topics.find((t) => t.id === decodeURIComponent(id))?.title;
        if (before && after) (lessonMsg?.course === slug ? hub.deck : new CardDeck(path.join(coursesDir(), slug, "cards.json"))).renameTopic(before, after);
        return void json(res, 200, {});
      }
      if (kind === "topics" && !id && req.method === "POST") {
        let body: { title?: unknown };
        try {
          body = (await readJson(req)) as typeof body;
        } catch {
          return void json(res, 400, { error: "bad json" });
        }
        if (typeof body.title !== "string" || !body.title.trim()) return void json(res, 400, { error: "a topic needs a name" });
        return void json(res, 200, addTopic(slug, body.title));
      }
      if (kind === "topics" && id && req.method === "DELETE") {
        if (!removeTopic(slug, decodeURIComponent(id))) return void json(res, 404, { error: "no such topic" });
        res.writeHead(204).end();
        return;
      }
      if (kind === "materials" && !id && (req.method === "GET" || req.method === "POST")) {
        const dir = materialsDirOf(course.kseCourse);
        if (req.method === "POST") {
          if (!dir) return void json(res, 409, { error: course.kseCourse ? "the course's KSE folder wasn't found" : "no KSE materials are linked to this course" });
          if (curator.busyWith()) return void json(res, 409, { error: "another course is being checked; try again in a minute" });
          void curator.start(slug, dir, randomBytes(16).toString("hex"));
          return void json(res, 202, { check: curator.status(slug) });
        }
        const seen = readSeen(slug);
        const diff = dir && curator.busyWith() !== slug ? diffMaterials(seen?.files ?? null, snapshotMaterials(dir)) : null;
        return void json(res, 200, {
          linked: !!course.kseCourse,
          found: !!dir,
          lastChecked: seen?.checked ?? null,
          pending: diff ? { added: diff.added.length, changed: diff.changed.length, removed: diff.removed.length, firstCheck: !seen, noClasses: !course.classes?.length } : null,
          check: curator.status(slug),
        });
      }
      if (kind === "cards") {
        // the course's practice cards; a running lesson of this course holds the same deck in memory, so use that one
        const deck = lessonMsg?.course === slug ? hub.deck : new CardDeck(path.join(coursesDir(), slug, "cards.json"));
        if (!id && req.method === "GET") {
          const cards = deck.practice().map(({ id, front, back, choices, answer, topic, grades }) => ({ id, front, back, choices, answer, topic, last: grades[grades.length - 1] ?? null }));
          return void json(res, 200, { cards });
        }
        if (id && req.method === "POST") {
          let body: { grade?: unknown };
          try {
            body = (await readJson(req)) as typeof body;
          } catch {
            return void json(res, 400, { error: "bad json" });
          }
          const g = body.grade;
          if (g !== "again" && g !== "hard" && g !== "good") return void json(res, 400, { error: "grade must be again, hard or good" });
          if (!deck.all().some((c) => c.id === id)) return void json(res, 404, { error: "no such card" });
          deck.grade(id, g);
          res.writeHead(204).end();
          return;
        }
      }
      if (kind === "sessions" && id && req.method === "GET") {
        const sess = isSessionId(id) ? readSession(slug, id) : null;
        if (!sess) return void json(res, 404, { error: "no such practice" });
        return void json(res, 200, sess);
      }
      return void json(res, 405, { error: "not allowed" });
    }
    if (u.pathname === "/api/lesson/materials" && req.method === "GET") {
      // the lesson's course slides and seminars for the PC's viewer (never the answer keys)
      const c = hub.course;
      const items = c ? listMaterials(c.dir).filter((x) => x.kind !== "answers" && x.path.toLowerCase().endsWith(".pdf")) : [];
      return void json(res, 200, { course: c?.name ?? null, items: items.map((x) => ({ path: x.path, kind: x.kind, url: materialUrl(x.path) })) });
    }
    if (u.pathname === "/api/lesson/board" && req.method === "PUT") {
      // only the screen in control saves, so a stale tab can't overwrite the board
      const by = holder ? deviceOf.get(holder) : undefined;
      const fromHere = access === "local" ? by?.id === null : !!device && by?.id === device.id;
      if (!fromHere) return void json(res, 409, { error: "another screen is in control" });
      const target = recentRecorders.find((r) => r.meta.id === u.searchParams.get("session"));
      if (!target) return void json(res, 409, { error: "not a recent lesson" });
      let text: string;
      try {
        text = await readBody(req, BOARD_LIMIT);
        JSON.parse(text);
      } catch {
        return void json(res, 413, { error: "board too large or broken" });
      }
      return void json(res, target.saveBoard(text) ? 200 : 500, {});
    }
    // ---- one library on two computers
    if (u.pathname === "/api/presence" && req.method === "GET") {
      const now = Date.now();
      const handOvers = presence
        .handOvers(now)
        .filter((h) => h.handedOver!.sessionId !== lessonMsg?.sessionId)
        .flatMap((h) => {
          const ho = h.handedOver!;
          const meta = readSession(ho.course, ho.sessionId)?.meta;
          const got = meta ? Date.parse(meta.updated) : NaN;
          const want = Date.parse(ho.updated);
          // continued somewhere since the hand-over: no longer offered
          if (Number.isFinite(got) && Number.isFinite(want) && got > want + 5000) return [];
          return [{ from: h.name, course: ho.course, topic: ho.topic, sessionId: ho.sessionId, at: h.seen, ready: Number.isFinite(got) && got >= want }];
        });
      return void json(res, 200, { here: presence.name, others: presence.others(now), handOvers });
    }
    if (u.pathname === "/api/place" && req.method === "GET") {
      const place = readPlace();
      return void json(res, 200, {
        library: currentLibrary(),
        fixed: !!process.env.RIVENDELL_HOME,
        materials: materialsRoot(),
        materialsChosen: place.materials ?? null,
        computer: presence.name,
      });
    }
    if (u.pathname === "/api/place" && req.method === "POST") {
      if (access !== "local") return void json(res, 403, { error: "Change folders on the computer itself" });
      let body: { library?: unknown; materials?: unknown };
      try {
        body = (await readJson(req)) as typeof body;
      } catch {
        return void json(res, 400, { error: "bad json" });
      }
      if (typeof body.materials === "string") {
        const m = body.materials.trim();
        if (!path.isAbsolute(m) || !existsSync(m)) return void json(res, 400, { error: "That materials folder doesn't exist." });
        writePlace({ materials: m });
      }
      if (typeof body.library === "string") {
        if (process.env.RIVENDELL_HOME) return void json(res, 409, { error: "The library is set by RIVENDELL_HOME." });
        if (lessonMsg) return void json(res, 409, { error: "Finish or hand over the lesson first." });
        presence.leave();
        const r = useLibrary(body.library.trim());
        beat();
        if (!r.ok) return void json(res, 400, { error: r.error });
        return void json(res, 200, { library: currentLibrary(), copied: r.copied });
      }
      return void json(res, 200, { library: currentLibrary() });
    }
    // ---- first start: a short setup in the browser (on the PC itself)
    if (u.pathname === "/api/setup" && req.method === "GET") {
      const place = readPlace();
      const drives = findDriveFolders();
      const shared = findSharedLibrary(drives);
      // someone who set up a library or materials before this setup existed has nothing to set up
      const fresh = !process.env.RIVENDELL_HOME && !place.library && !place.materials && listLibrary().length === 0;
      // RIVENDELL_SHOW_SETUP=1: live checks show the setup on their temporary library
      const needed = access === "local" && !place.setupDone && (fresh || process.env.RIVENDELL_SHOW_SETUP === "1");
      return void json(res, 200, {
        needed,
        signedIn: listClaudeAccounts().some((a) => a.signedIn),
        library: currentLibrary(),
        drives,
        sharedLibrary: shared && shared !== currentLibrary() ? shared : null,
        materials: place.materials ?? null,
        canPick: process.platform === "win32",
        computer: presence.name,
      });
    }
    if (u.pathname.startsWith("/api/setup/") && req.method === "POST") {
      if (access !== "local") return void json(res, 403, { error: "Set up Rivendell on the computer itself." });
      let body: { purpose?: unknown; path?: unknown; another?: unknown };
      try {
        body = (await readJson(req)) as typeof body;
      } catch {
        body = {};
      }
      if (u.pathname === "/api/setup/done") {
        writePlace({ setupDone: true });
        return void json(res, 200, { ok: true });
      }
      if (u.pathname === "/api/setup/pick") {
        const materials = body.purpose === "materials";
        const start = typeof body.path === "string" && path.isAbsolute(body.path) ? body.path : undefined;
        const asked = pickFolder(materials ? "Choose the folder that holds a folder for each course" : "Choose where Rivendell keeps your courses", start);
        if (!asked) return void json(res, 501, { error: "Type the folder's path instead." });
        const chosen = await asked;
        if (!chosen) return void json(res, 200, { path: null });
        return void json(res, 200, materials ? lookAtMaterials(chosen) : { path: chosen });
      }
      if (u.pathname === "/api/setup/look") {
        if (typeof body.path !== "string" || !path.isAbsolute(body.path.trim())) return void json(res, 400, { error: "Give the folder's full path, e.g. G:\\My Drive\\Study" });
        return void json(res, 200, lookAtMaterials(body.path.trim()));
      }
      if (u.pathname === "/api/setup/claude-sign-in") {
        const dir = body.another === true ? nextAccountDir(homedir()) : undefined;
        return void json(res, 200, openClaudeSignIn(dir));
      }
      return void json(res, 404, { error: "not found" });
    }
    if (u.pathname === "/api/claude" && req.method === "GET") {
      // which Claude logins this computer has, and the one the tutor runs on (never a token: only whether one is there)
      const accounts = listClaudeAccounts().map(({ dir: _dir, ...a }) => a);
      return void json(res, 200, { accounts, current: currentAccountId() });
    }
    if (u.pathname === "/api/claude" && req.method === "POST") {
      let body: { id?: unknown };
      try {
        body = (await readJson(req)) as typeof body;
      } catch {
        return void json(res, 400, { error: "bad json" });
      }
      const acc = isAccountId(body.id) ? listClaudeAccounts().find((x) => x.id === body.id) : undefined;
      if (!acc) return void json(res, 400, { error: "no such Claude account on this computer" });
      if (!acc.signedIn) return void json(res, 409, { error: "That account isn't signed in." });
      return void json(res, 200, { current: acc.id, applied: switchAccount(acc.id) });
    }
    if (u.pathname === "/api/tutor" && req.method === "GET") {
      const t = readTutorSettings(libraryRoot());
      return void json(res, 200, { model: t.model, available: t.knownModels ?? FALLBACK_MODELS });
    }
    if (u.pathname === "/api/tutor" && req.method === "POST") {
      let body: { model?: unknown };
      try {
        body = (await readJson(req)) as typeof body;
      } catch {
        return void json(res, 400, { error: "bad json" });
      }
      if (!isModelId(body.model)) return void json(res, 400, { error: "bad model" });
      writeTutorSettings(libraryRoot(), { model: body.model });
      // the running lesson switches now; its context is kept
      const applied = agent ? await agent.setModel(body.model) : false;
      return void json(res, 200, { model: body.model, applied });
    }
    if (u.pathname === "/api/remote" && req.method === "GET") {
      let serving = false;
      if (remoteHost) {
        try {
          const r = await fetch(`https://${remoteHost}/api/ping`, { signal: AbortSignal.timeout(3000) });
          serving = (await r.text()) === "rivendell";
        } catch {
          serving = false;
        }
      }
      return void json(res, 200, { host: remoteHost, serving, here: access === "local" ? LOCAL_DEVICE : device?.name });
    }
    if (u.pathname === "/help/remote-access") {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      createReadStream(path.join(ROOT, "docs", "remote-access.md")).pipe(res);
      return;
    }
    if (u.pathname === "/api/ping") {
      res.writeHead(200, { "content-type": "text/plain" }).end("rivendell");
      return;
    }
    if (u.pathname === "/mcp")
      return void handleMcp(req, res, hub, (srv) => {
        registerPlanTools(srv, planStore);
        registerLessonTools(
          srv,
          () => (recorder ? { slug: recorder.slug, id: recorder.meta.id } : null),
          (slug) => {
            // the course moved on: its Ent may have grown
            const c = readCourseProgress(slug);
            if (c && entMsg) {
              entMsg = { ...entMsg, stage: stageFor(courseProgress(c)) };
              send(entMsg);
            }
          },
          () => lessonClass,
        );
      });
    if (u.pathname.startsWith("/mcp-course/")) {
      const tools = curator.toolsFor(u.pathname.slice("/mcp-course/".length));
      if (!tools) {
        res.writeHead(404, { "content-type": "text/plain" }).end("No check is running");
        return;
      }
      return void handleMcp(req, res, null, tools);
    }
    if (u.pathname.startsWith("/mcp-prep/")) {
      const prepHub = prefetcher.hubFor(u.pathname.slice("/mcp-prep/".length));
      if (!prepHub) {
        res.writeHead(404, { "content-type": "text/plain" }).end("No step is being prepared");
        return;
      }
      return void handleMcp(req, res, prepHub, (s) => registerPrepTools(s, prepHub));
    }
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
    const access = accessOf(req);
    const device = access === "remote" ? devices.verify(tokenOf(req), Date.now()) : null;
    if (access === "forbidden" || (access === "remote" && !device)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }
    const who = device ? { id: device.id, name: device.name } : { id: null, name: LOCAL_DEVICE };
    const asBoard = u.searchParams.get("role") === "board";
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, who, asBoard));
  });
  wss.on("connection", (ws: WebSocket, who: { id: string | null; name: string }, asBoard: boolean) => {
    deviceOf.set(ws, who);
    ws.send(JSON.stringify({ t: "status", ...status, topic } satisfies ServerMsg));
    if (entMsg) ws.send(JSON.stringify(entMsg));
    if (planStore.plan) ws.send(JSON.stringify({ t: "plan", plan: planStore.plan } satisfies ServerMsg));
    if (lessonMsg) ws.send(JSON.stringify(lessonMsg));
    if (taskMsg) ws.send(JSON.stringify(taskMsg));
    if (hub.card) ws.send(JSON.stringify({ t: "task_card", card: hub.card } satisfies ServerMsg));
    for (const e of chatLog) ws.send(JSON.stringify({ t: "chat", event: e } satisfies ServerMsg));
    screens.join(ws, asBoard, who.name);
    settleScreens();
    ws.on("message", (data) => {
      let m: ClientMsg;
      try {
        m = JSON.parse(data.toString());
      } catch {
        return;
      }
      try {
        if (m.t === "sync") {
          if (ws !== holder) return; // only the screen that edits the board
          hub.sync(m);
          wsSend(desk, { t: "mirror", elements: m.elements, files: m.files });
          // writing near the bottom of a task grows it (and moves what is below), so the student never runs out of room
          if (hub.studentWork()) hub.apply(withLayout(hub, [])).catch(() => {});
          return;
        }
        if ((m.t === "board_ack" || m.t === "snapshot") && ws !== holder) return;
        onClient(m);
      } catch (e) {
        pushChat({ kind: "error", text: `Server error: ${(e as Error).message}` });
      }
    });
    ws.on("close", () => {
      deviceOf.delete(ws);
      screens.leave(ws);
      settleScreens();
    });
  });

  if (opts.dev) {
    const { createServer } = await import("vite");
    const envHost = process.env.RIVENDELL_REMOTE_HOST?.trim().toLowerCase();
    const allowedHosts = remoteHost ? [remoteHost] : envHost ? [envHost] : [];
    vite = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: { server }, allowedHosts }, appType: "spa" });
  }

  await new Promise<void>((resolve) => server.listen(opts.port ?? 4646, "127.0.0.1", resolve));
  beat();
  const addr = server.address();
  url = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : opts.port}`;

  return {
    url,
    prefetchNow: maybePrefetch,
    async close() {
      clearInterval(beatTimer);
      presence.leave(true);
      agent?.stop();
      prefetcher.stop();
      wss.clients.forEach((c) => c.terminate());
      await vite?.close();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}
