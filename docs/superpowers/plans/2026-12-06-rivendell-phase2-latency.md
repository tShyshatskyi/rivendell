# Rivendell Phase 2 — Less Waiting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The student is never left staring at a spinner: instant final-answer checks, useful 10–20 s micro-activities during waits, and the next lesson step prepared in the background so Next is near-instant.

**Architecture:** (1) Tasks may carry an expected final answer that the server checks with mathjs the moment Check is pressed. (2) The tutor writes flashcards with a `cards_add` tool; the browser shows a wait card (flashcard or "where is my mistake?") whenever the agent has been busy > 3 s. (3) A second "prep" ACP session, fed the lesson transcript, records the next step's board ops into a recording hub; Next plays the packet instantly and tells the main session what was shown.

**Tech Stack:** as phase 1; mathjs for answer equivalence.

**Spec:** `docs/superpowers/specs/2026-12-05-rivendell-design.md` §5.11

## Global Constraints
- Targets: next explanation ≤ 2 s when a packet is ready; first reaction to Check ≤ 3 s.
- Wait activities are learning, not games; they never block the result (result appears beside them).
- Prefetch costs subscription usage: switchable with `RIVENDELL_PREFETCH=0`.
- UI copy in English.

## Review Focus
1. Student presses Next before the packet is ready → falls back to the main tutor, no double step.
2. Student answer in a different but equal form (`0.5` vs `1/2`, `2x+2` vs `2(x+1)`) → ✓.
3. Unparseable answer or expected value → no quick verdict, normal check continues.
4. Prep agent fails or times out → silently disabled for that step, lesson continues.
5. Wait card appears only while busy, disappears (or lets you finish) when the reply arrives.

---

### Task 1: Quick answer check
**Files:** Create `src/server/answer.ts`, test `tests/answer.test.ts`; modify `src/shared/protocol.ts`, `src/server/mcp/tools.ts`, `src/server/hub.ts`, `src/server/index.ts`, `src/server/tutor/messages.ts`, `src/server/tutor/system-prompt.md`, `src/web/App.tsx`, `src/web/chat/Chat.tsx`.
**Interfaces:**
- `compareAnswers(student: string, expected: string): { verdict: "correct" | "incorrect" | "unknown"; detail?: string }` — numbers within 0.5% relative (or 1e-9 abs); expressions equal at 5 random points of their free variables; strips units/`%`/commas sensibly (`"12%"` = `0.12`? no: compare as written numbers, `%` stripped on both).
- `board_new_frame` gains optional `answer: string` (expected final answer) and `answerLabel: string` (e.g. "Y* ="); stored as `hub.answers.get(frameId)`.
- `ServerMsg` + `{ t: "task"; frameId: string; answerLabel?: string }`; `ClientMsg` action gets `answer?: string`; `ChatEvent` + `{ kind: "quick"; verdict: "correct"|"incorrect"; text: string }`.
- `buildActionPrompt("check", {frameId, confidence, answer, quick})` appends ` answer="<a>" quick=<✓|✗>` inside the tag when present.
- [ ] tests (answer equivalence table incl. Review Focus 2/3; prompt string) → FAIL → implement → PASS → commit.

### Task 2: Flashcards + wait card
**Files:** Create `src/server/cards.ts`, `src/web/wait/WaitCard.tsx`, test `tests/cards.test.ts`; modify tools, protocol, index, App, styles, system prompt.
**Interfaces:**
- `CardDeck` (per lesson, persisted to `<course>/cards.json`): `add(cards: {front: string; back: string}[]): Card[]`, `next(): Card | undefined` (least-recently-shown first, never the same card twice in a row), `grade(id: string, g: "again" | "hard" | "good"): void`.
- MCP `cards_add({ cards })`. `ServerMsg` + `{ t: "cards"; cards: Card[] }` (full deck on change); `ClientMsg` + `{ t: "card_grade"; id; grade }`, `{ t: "guess"; text }`.
- WaitCard: shown when status is busy for > 3 s. After Check the first card is "Where do you think your mistake is most likely?" (text, optional); otherwise a flashcard (front → "Show answer" → Again/Hard/Good). Guess is prefixed to the next user prompt as `(My guess before your feedback: …)`.
- [ ] deck tests (rotation, grading, persistence) → FAIL → implement → PASS; UI built → commit.

### Task 3: Prepared next step (prefetch)
**Files:** Create `src/server/prefetch.ts`, `src/server/recording.ts`, test `tests/prefetch.test.ts`; modify hub/layout (`FrameLayout.importFrame`, `nextX` getter), index, tools (registerBoardTools accepts any hub-like), system prompt (`[SHOWN]` tag).
**Interfaces:**
- `RecordingHub` (same surface as BoardHub used by tools: `layout`, `apply`, `snapshot`→error, `course`, `sentFrameHeights`, `connected=true`) collecting ops.
- `Packet = { ops: BoardOp[]; frames: Frame[]; chat: string; taskFrameId?: string; reference?: string; answer?: string; answerLabel?: string }`.
- `shiftPacket(p: Packet, dx: number, idPrefix: string): Packet` — moves every op/frame by dx and renames frame ids `f3` → `<prefix>f3` (frame refs in ops too).
- `Prefetcher`: `start(transcript: string)`, `take(): Packet | null`, `cancel()`; uses a second AgentSession whose MCP URL is `/mcp-prep` (tools bound to the RecordingHub) plus `packet_finish({ chat, reference, answer?, answerLabel? })`.
- Server: after a main turn ends with a task frame open and prefetch enabled → `prefetcher.start(lastTranscript)`. On `next`: packet ready → apply shifted ops, push chat text, emit `task`, send main session `[SHOWN] …` (hidden: not echoed); else fallback `[NEXT]`.
- [ ] shiftPacket + RecordingHub tests (Review Focus 1, 4) → FAIL → implement → PASS → live e2e (Next latency) → commit.
