# Rivendell Phase 1 — Board + Agent + First Lesson Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One local window (chat + Excalidraw board) where Claude Code, driven over ACP, teaches a topic in short loops: it draws explanations (shapes, Mermaid, function plots, math) on the board, the student solves in a task frame with a stylus, presses Check, and the agent sees a snapshot and annotates feedback.

**Architecture:** Node server (`src/server`) spawns the agent through `@zed-industries/claude-agent-acp` using `@agentclientprotocol/sdk`, and hosts a stateless Streamable-HTTP MCP endpoint (`/mcp`) whose tools turn into board operations broadcast over WebSocket to the React app (`src/web`). The browser owns the Excalidraw scene; snapshots are requested over WS and returned as PNG. This phase doubles as the spec's spike (stage 0): it is evaluated on a real Macro topic before phase 2.

**Tech Stack:** TypeScript, Node 24, Vite + React 19, `@excalidraw/excalidraw` 0.18, `@excalidraw/mermaid-to-excalidraw`, `@modelcontextprotocol/sdk` 1.32, `@agentclientprotocol/sdk` 2.12 (v1 entrypoint), `@zed-industries/claude-agent-acp` 0.23, `ws`, `mathjs`, `mathjax-full`, `zod`, vitest, tsx.

**Spec:** `docs/superpowers/specs/2026-12-05-rivendell-design.md`

## Global Constraints

- UI copy in English. Tutor understands Ukrainian and English; language mistakes never lower a grade.
- Tutor never gives a full solution first: hint ladder nudge → specific hint → one worked step.
- Tutor messages short: ≤ ~5 sentences; one new concept per loop.
- Agent never draws freehand coordinates for diagrams: plots/math/mermaid go through tools.
- Everything local: server binds `127.0.0.1` only.
- Only these agent tools are auto-allowed: `mcp__rivendell__*`, `Read`, `Glob`, `Grep`. Everything else is denied in phase 1.
- Library root default: `~/Rivendell` (overridable by `RIVENDELL_HOME`); a course workspace is `<root>/courses/<slug>/` and is the agent `cwd`.

## Verified facts (probe 2026-12-05)

- `claude-agent-acp` initialize → `promptCapabilities.image: true`, `mcpCapabilities.http: true`.
- An MCP tool returning `{type:"image"}` content is seen by Claude (described colors correctly).
- `session/new` `_meta.systemPrompt` accepts a string (replaces preset) or `{append}`; `_meta.claudeCode.options` passes SDK options (`disallowedTools`, etc.). Model is a session config option `model`.
- Cold start to first session ≈ 6 s; a short tool turn ≈ 8 s. Claude defers MCP tools behind `ToolSearch`; set env `ENABLE_TOOL_SEARCH=false` for the agent process and verify the extra step disappears.

## File Structure

```
package.json, tsconfig.json, vite.config.ts, vitest.config.ts, README.md
src/shared/protocol.ts        WS message types (server⇄browser) and board op types
src/server/index.ts           http server: static/Vite, /ws, /mcp; wiring
src/server/hub.ts             BoardHub: broadcast ops, request snapshots (with timeout)
src/server/mcp/tools.ts       registerBoardTools(server, hub) — MCP tool definitions
src/server/mcp/http.ts        handleMcp(req,res,hub) stateless streamable HTTP
src/server/render/plot.ts     plotToSvg(spec): string
src/server/render/math.ts     texToSvg(latex): string
src/server/layout.ts          FrameLayout: frame positions + content cursor
src/server/agent/session.ts   AgentSession: spawn adapter, ACP init/session/prompt, events
src/server/agent/permissions.ts decidePermission(toolName): "allow"|"deny"
src/server/agent/events.ts    toChatEvents(update): ChatEvent[]
src/server/tutor/system-prompt.md  tutor instructions
src/server/tutor/messages.ts  buildCheckPrompt / buildHintPrompt / ... (button → prompt text)
src/server/library.ts         ensureCourse(slug, title): path
src/web/main.tsx, App.tsx, styles.css
src/web/board/Board.tsx       Excalidraw host; applies ops; exports snapshots
src/web/board/applyOp.ts      applyOp(api, op) pure-ish op → scene mutation
src/web/chat/Chat.tsx         message list + input + lesson buttons
src/web/ws.ts                 typed WS client
tests/**                      vitest
```

## Review Focus

1. Snapshot when the browser tab is closed/not connected → tool returns a clear error text within 10 s, agent doesn't hang (hub test).
2. Agent process dies or isn't logged in → chat shows an error event and a "Restart agent" works (session test with a fake command).
3. Invalid math expression or LaTeX from the agent → tool returns error text, board unchanged (plot/math tests).
4. Mermaid parse failure in browser → op ack carries error back to the tool result (applyOp ack path).
5. Student draws outside the task frame → snapshot still includes strokes overlapping the frame bounds (applyOp/export bounds test).

---

### Task 1: Project scaffold

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `src/shared/protocol.ts`, `tests/smoke.test.ts`

**Interfaces — Produces (`src/shared/protocol.ts`):**
```ts
export type FrameKind = "explain" | "task" | "feedback";
export type BoardOp =
  | { op: "frame"; id: string; kind: FrameKind; title: string; x: number; y: number; w: number; h: number }
  | { op: "elements"; frameId: string; skeleton: unknown[] }            // Excalidraw skeleton, absolute coords
  | { op: "image"; frameId: string; id: string; svg: string; x: number; y: number; w: number; h: number }
  | { op: "mermaid"; frameId: string; code: string; x: number; y: number }
  | { op: "focus"; frameId: string }
  | { op: "clear"; frameId: string };
export type ServerMsg =
  | { t: "board"; reqId: string; ops: BoardOp[] }
  | { t: "snapshot_req"; reqId: string; frameId: string }
  | { t: "chat"; event: ChatEvent }
  | { t: "status"; agent: "starting" | "ready" | "busy" | "error"; detail?: string };
export type ClientMsg =
  | { t: "board_ack"; reqId: string; error?: string }
  | { t: "snapshot"; reqId: string; pngBase64?: string; error?: string }
  | { t: "user"; text: string }
  | { t: "action"; action: LessonAction; frameId?: string; confidence?: 1|2|3|4 }
  | { t: "start"; topic: string };
export type LessonAction = "check" | "hint" | "rephrase" | "disagree" | "next";
export type ChatEvent =
  | { kind: "agent_text"; id: string; text: string }        // chunk, append by id
  | { kind: "tool"; id: string; title: string; status: string }
  | { kind: "user"; text: string }
  | { kind: "error"; text: string };
```

- [ ] Step 1: `npm init`; install deps listed in Tech Stack + `react react-dom @vitejs/plugin-react typescript tsx vitest @types/node @types/react @types/react-dom @types/ws`. Scripts: `dev` (tsx watch server, which mounts Vite in middleware mode), `build` (vite build), `start` (`tsx src/server/index.ts`), `test` (vitest run).
- [ ] Step 2: `tests/smoke.test.ts` imports `protocol.ts` types and asserts `true`; `npm test` → PASS; `npx tsc --noEmit` → no errors.
- [ ] Step 3: Commit `chore: scaffold rivendell`.

### Task 2: Renderers — plot and math

**Files:** Create `src/server/render/plot.ts`, `src/server/render/math.ts`; Test `tests/render.test.ts`

**Interfaces — Produces:**
```ts
export type PlotSpec = {
  xRange: [number, number]; yRange: [number, number];
  xLabel?: string; yLabel?: string; title?: string;
  curves?: { expr: string; label?: string; color?: string; dashed?: boolean; domain?: [number, number] }[];   // expr in x, mathjs syntax
  points?: { x: number; y: number; label?: string; guides?: boolean }[];  // guides = dashed lines to axes
  segments?: { from: [number, number]; to: [number, number]; label?: string; dashed?: boolean }[];
  shade?: { between: [string, string]; from: number; to: number; color?: string; label?: string }[];       // area between two exprs
  width?: number; height?: number;   // default 640x420
};
export function plotToSvg(spec: PlotSpec): { svg: string; width: number; height: number };   // throws PlotError on bad expr
export function texToSvg(latex: string, display?: boolean): { svg: string; width: number; height: number }; // throws MathError
```

- [ ] Step 1: tests: `plotToSvg({xRange:[0,10],yRange:[0,10],curves:[{expr:"10-x",label:"D"},{expr:"x",label:"S"}],points:[{x:5,y:5,label:"E",guides:true}]})` → svg contains 2 `<path`, text `D`, `S`, `E`, starts with `<svg`; `expr:"10-"` throws `PlotError`; curve values outside yRange are clipped (no NaN in path). `texToSvg("\\frac{a}{b}")` → contains `<svg` and width>0; `texToSvg("\\frac{a")` throws `MathError`.
- [ ] Step 2: run → FAIL.
- [ ] Step 3: implement. Plot: sample 200 points via `mathjs.compile`, break path on non-finite/out-of-range, axes with ~5 nice ticks, labels at curve right end, hand-drawn-friendly font `Virgil, sans-serif`, white background. Math: `mathjax-full` liteAdaptor + TeX→SVG with `fontCache:'none'`, detect `merror` → throw; width/height from `ex` units × 8px.
- [ ] Step 4: run → PASS. Commit `feat: plot and math svg renderers`.

### Task 3: Frame layout

**Files:** Create `src/server/layout.ts`; Test `tests/layout.test.ts`

**Interfaces — Produces:**
```ts
export class FrameLayout {
  newFrame(kind: FrameKind, title: string): { id: string; x: number; y: number; w: number; h: number }; // w=1400,h=900; frames left→right with 200 gap; feedback frame placed directly below its task frame
  place(frameId: string, w: number, h: number): { x: number; y: number };  // flowing cursor: rows inside frame with 40 padding/gap; wraps to next row; grows frame height if needed
  get(frameId: string): Frame | undefined;
  latest(kind?: FrameKind): Frame | undefined;
}
```
- [ ] Step 1: tests: two frames → second.x = first.x+1600; `place` twice with 600-wide items → same row; third 600-wide → next row; feedback frame for task T has `x===T.x` and `y===T.y+T.h+200`; `place` on unknown frame throws.
- [ ] Step 2: FAIL → implement → PASS. Commit `feat: frame layout`.

### Task 4: BoardHub + MCP tools over HTTP

**Files:** Create `src/server/hub.ts`, `src/server/mcp/tools.ts`, `src/server/mcp/http.ts`; Test `tests/mcp.test.ts`

**Interfaces — Produces:**
```ts
export class BoardHub {
  constructor(opts?: { timeoutMs?: number });            // default 10000
  attach(send: (m: ServerMsg) => void): () => void;      // browser connection; returns detach
  apply(ops: BoardOp[]): Promise<void>;                  // resolves on board_ack; rejects Error(ack.error) or "Board not open" / timeout
  snapshot(frameId: string): Promise<string>;            // base64 png
  receive(m: ClientMsg): void;                           // routes acks/snapshots
  layout: FrameLayout;
}
export function registerBoardTools(server: McpServer, hub: BoardHub): void;
export async function handleMcp(req: IncomingMessage, res: ServerResponse, hub: BoardHub): Promise<void>;
```
Tools (names exact; every failure returns `{isError:true, content:[{type:"text", text}]}`):
- `board_new_frame({kind, title})` → text `frame <id>`; also emits `focus`.
- `board_text({frameId?, text, size?: "s"|"m"|"l"})` (frameId defaults to latest frame).
- `board_shapes({frameId?, nodes:[{id,label,shape?:"rect"|"ellipse"|"diamond",color?}], edges:[{from,to,label?}], direction?:"LR"|"TB"})` → server converts to mermaid flowchart code and emits `mermaid` op (one layout engine, no freehand coords).
- `board_mermaid({frameId?, code})`.
- `board_plot({frameId?, spec: PlotSpec})` → `image` op.
- `board_math({frameId?, latex, display?})` → `image` op.
- `board_snapshot({frameId?})` → `[{type:"image", data, mimeType:"image/png"}]` (default: latest task frame).
- `board_annotate({frameId, notes:[{text, near?: "top"|"bottom"|"left"|"right", color?: "red"|"green"|"orange"}]})` → text elements in the matching feedback frame (create it if missing).
- `board_clear({frameId})`.

- [ ] Step 1: tests (MCP `Client` + `InMemoryTransport` against `registerBoardTools`; fake browser attached to hub that auto-acks and records ops): `board_new_frame` → ops contain `frame` and `focus`; `board_plot` with valid spec → one `image` op with svg; `board_plot` bad expr → `isError` and no op; `board_snapshot` → image content equals fake png; hub with no browser → `board_snapshot` isError text includes "Board not open"; hub timeout 50ms with silent browser → isError "timed out"; ack with error → isError with that message; `board_shapes` → `mermaid` op whose code contains `A -->|label| B`.
- [ ] Step 2: FAIL → implement → PASS. `handleMcp`: new `McpServer` + `StreamableHTTPServerTransport({sessionIdGenerator: undefined})` per POST; GET/DELETE → 405.
- [ ] Step 3: Commit `feat: board hub and MCP tools`.

### Task 5: Agent session over ACP

**Files:** Create `src/server/agent/session.ts`, `src/server/agent/permissions.ts`, `src/server/agent/events.ts`, `src/server/tutor/system-prompt.md`, `src/server/tutor/messages.ts`, `src/server/library.ts`; Test `tests/agent.test.ts`

**Interfaces — Produces:**
```ts
export function decidePermission(toolName: string): "allow" | "deny";   // allow mcp__rivendell__*, Read, Glob, Grep
export function toChatEvents(u: SessionUpdate): ChatEvent[];          // agent_message_chunk→agent_text (id = messageId ?? turn id), tool_call/_update→tool (title strip "mcp__rivendell__"), others → []
export type AgentConfig = { id: "claude"; command: string; args: string[]; env?: Record<string,string> };
export function claudeAgentConfig(): AgentConfig;                     // node + resolved path of @zed-industries/claude-agent-acp bin, env ENABLE_TOOL_SEARCH=false
export class AgentSession extends EventEmitter {                      // events: "chat"(ChatEvent), "status"(status, detail?)
  constructor(cfg: AgentConfig, opts: { cwd: string; mcpUrl: string; systemPrompt: string });
  start(): Promise<void>;     // spawn, initialize, session/new with mcpServers [{type:"http",name:"rivendell",url,headers:[]}], _meta.systemPrompt, _meta.claudeCode.options.disallowedTools: ["Bash","Edit","Write","NotebookEdit","Task","WebFetch"]
  send(text: string): Promise<void>;   // queues if busy (one turn at a time)
  stop(): void;
}
export function buildActionPrompt(a: LessonAction, ctx: { frameId?: string; confidence?: number }): string;
export function ensureCourse(slug: string, title: string): string;    // creates <root>/courses/<slug>, writes AGENTS.md/CLAUDE.md copies of system prompt; returns absolute path
```
`buildActionPrompt` exact texts (agent-facing, tagged so the prompt can define them):
- check → `[CHECK frame=<id> confidence=<n>/4] I finished. Take a board_snapshot of my task frame and check it.`
- hint → `[HINT] Give me the next hint (one rung up the hint ladder).`
- rephrase → `[REPHRASE] I didn't get it. Explain the same idea differently, more visually.`
- disagree → `[DISAGREE] I think your grading is wrong. Re-check carefully against the reference solution.`
- next → `[NEXT] Move on to the next step of the lesson.`

System prompt content (`system-prompt.md`) must encode: role (visual tutor, short loops), loop shape (explain ≤5 sentences + visual via tools → task in a new `task` frame → wait), tool rules (plots/math/mermaid only via tools; never coordinates), tag semantics above, check procedure (solve a hidden reference first, compare step by step, annotate on board with board_annotate, verdict line `✓/✗` first, then ≤3 sentences, then one similar task if wrong), hint ladder, never full solution first, confidence mismatch note, bilingual + no penalty for English mistakes, respond in the student's language unless materials are English.

- [ ] Step 1: tests: `decidePermission` table (`mcp__rivendell__board_plot` allow, `Read` allow, `Bash` deny, `mcp__other__x` deny); `toChatEvents` on sample updates; `buildActionPrompt("check",{frameId:"f2",confidence:3})` exact string; `ensureCourse` with `RIVENDELL_HOME` = temp dir creates `AGENTS.md`; `AgentSession` with `cfg` pointing at a nonexistent command emits status `error` within 5 s.
- [ ] Step 2: FAIL → implement → PASS. Permission handler: pick option kind `allow_once` for allow, `reject_once` for deny.
- [ ] Step 3: Commit `feat: ACP agent session and tutor prompt`.

### Task 6: Server wiring

**Files:** Create `src/server/index.ts`; Test `tests/server.test.ts`

**Interfaces — Consumes:** BoardHub, handleMcp, AgentSession, ensureCourse. **Produces:** `startServer({port?:number, dev?:boolean}): Promise<{url:string, close():Promise<void>}>` (default port 4646, host 127.0.0.1).

Behavior: `/mcp` → handleMcp; `/ws` → one active browser: hub.attach; `{t:"start",topic}` → slug from topic, ensureCourse, (re)start AgentSession with cwd, then send `Start a lesson on: <topic>. First ask me 1-2 quick questions about what I already know, then begin.`; `{t:"user"}` → session.send + echo chat user event; `{t:"action"}` → session.send(buildActionPrompt); session chat/status events → broadcast. Static: Vite middleware in dev, `dist/` in prod.

- [ ] Step 1: test: `startServer({port:0})`, POST an MCP `initialize` + `tools/list` to `/mcp` → list contains `board_plot`; WS connect, send `{t:"board_ack"...}` doesn't crash.
- [ ] Step 2: FAIL → implement → PASS. Commit `feat: server wiring`.

### Task 7: Web app — board, chat, lesson controls

**Files:** Create `index.html`, `src/web/main.tsx`, `src/web/App.tsx`, `src/web/styles.css`, `src/web/ws.ts`, `src/web/board/Board.tsx`, `src/web/board/applyOp.ts`, `src/web/chat/Chat.tsx`; Test `tests/applyOp.test.ts`

**Interfaces — Produces:** `applyOps(scene: SceneLike, ops: BoardOp[], deps): Promise<SceneLike>` where `SceneLike = { elements: readonly any[]; files: Record<string, any> }` and `deps = { convert(skeleton): any[]; mermaid(code): Promise<{elements:any[];files?:any}> }` (pure, testable without DOM). `elementsInFrame(elements, frame)`: elements with `frameId===frame.id` or bbox overlapping frame bounds.

UI layout: left column chat (380px) with messages (agent text rendered as markdown-lite, tool events as small grey pills), input, lesson buttons row (Check — opens confidence 1–4 chooser, Hint, Explain differently, Disagree, Next); right: Excalidraw full height, pen mode toggle (Excalidraw `penMode`), top bar: topic input + Start, agent status dot. English copy. Snapshot: `exportToBlob({elements: elementsInFrame(...), files, appState:{exportBackground:true, viewBackgroundColor:"#fff"}, mimeType:"image/png", maxWidthOrHeight:1600})`. Image op → add file `{id, dataURL: "data:image/svg+xml;base64,…", mimeType:"image/svg+xml"}` and an image element; mermaid op → `parseMermaidToExcalidraw` + `convertToExcalidrawElements`, offset to x,y, set `frameId`. Focus → `scrollToContent(frame, {fitToContent:true, animate:true})`. Each ops batch → `board_ack` (with error message if any op threw).

- [ ] Step 1: tests for `applyOps` with fake deps: frame op adds one `frame` element; image op adds file + image element with frameId; mermaid failure → throws with message; `elementsInFrame` includes freedraw stroke partially overlapping frame and excludes one fully outside.
- [ ] Step 2: FAIL → implement → PASS.
- [ ] Step 3: `npm run build` → succeeds. Commit `feat: web board and chat`.

### Task 8: End-to-end lesson check (the spike evaluation)

**Files:** Create `README.md`; Modify as needed.

- [ ] Step 1: `npm start`, open `http://127.0.0.1:4646`, topic "Macro: aggregate demand and aggregate supply (AD-AS), shifts and equilibrium". Verify in browser: agent asks questions, draws an explanation frame with a plot (AD/AS curves, equilibrium point with guides) and math, opens a task frame.
- [ ] Step 2: Draw an answer with freehand in the task frame, press Check (confidence 3) → agent calls `board_snapshot`, reply starts with ✓/✗, annotation appears in feedback frame. Hint / Next work.
- [ ] Step 3: Measure: time from Next to first board op, time from Check to first chat text. Record in README "Phase 1 findings" + whether `ENABLE_TOOL_SEARCH=false` removed the ToolSearch step.
- [ ] Step 4: README: requirements (Node 20+, Claude Code logged in), `npm i`, `npm start`. Commit `docs: readme and phase 1 findings`.

## Later phases (separate plans)
2 Latency (prep session + queue, CAS quick check, wait-time micro-activities) · 3 Courses/syllabus/Moodle import/plan · 4 Memory: profile, mastery, misconceptions, FSRS, course map · 5 Timed tests · 6 Ent pixel art (Aseprite MCP) · 7 Codex/Gemini + packaging.
