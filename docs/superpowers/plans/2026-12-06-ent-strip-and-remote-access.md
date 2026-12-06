# Ent Strip, Side Switch and Remote Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Ent becomes the tutor's face in a slim strip above the chat, the chat can sit left or right, and the app
can be used from the student's own tablet/laptop over Tailscale with per-device pairing.

**Architecture:** Ent mood is a pure function of agent status, recent replies and student activity (web); the Ent's
stage and last visit live in the course workspace's `ent.json` (server). Remote access keeps the server on 127.0.0.1;
Tailscale Serve proxies to it; every request is classified local/remote/forbidden by headers, remote requests need a
device token issued through a one-time QR pairing code. One browser is active at a time, with an explicit hand-over.

**Tech Stack:** Node ≥20 + TypeScript, ws, React 19 + Vite, vitest; new dependency `qrcode` (+ `@types/qrcode`).

**Spec:** `docs/superpowers/specs/2026-12-06-ent-tutor-strip-design.md`,
`docs/superpowers/specs/2026-12-06-remote-access-design.md` (main spec: `docs/superpowers/specs/2026-12-05-rivendell-design.md`)

**Branch:** `ent-remote`, cut from `phase2-latency` HEAD (phase 2 is not merged yet).

## Global Constraints
- UI copy in English. No voice/persona changes to the tutor prompt.
- Ent sprite shown at 1× (96×96), `image-rendering: pixelated`; strip ≈100 px; collapsed head 32 px.
- Stage shown is always 5 until other stages' art exists; missing art for a stage falls back to stage 5.
- Sleep after 5 minutes without student input. Away ≥ 2 days → Ent starts asleep until the first input. Never wilt.
- Server stays bound to 127.0.0.1. `/mcp` and `/mcp-prep/*` are local-only, always.
- Pairing code: random, valid 5 minutes, single use; 5 wrong codes in a row lock claiming for 5 minutes.
- Device token 256-bit random, stored only as SHA-256 hex in `<libraryRoot>/devices.json`; cookie `rv_device`,
  `HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=31536000`.
- Preferences in localStorage: `rivendell.chatSide` (`"left"|"right"`, default left), `rivendell.entCollapsed`.
- Tests never shell out to Tailscale and never touch the real `~/Rivendell` (set `RIVENDELL_HOME` to a tmp dir).

## Review Focus
1. Tailscale Serve may rewrite `Host` to `127.0.0.1:4646`: a proxied request carrying `X-Forwarded-*`,
   `Forwarded` or `Tailscale-User-*` headers must be treated as **remote**, never local (Task 4 test).
2. Two open screens must not steal the connection back and forth forever: the replaced one stays disconnected until
   "Use here" (Task 7 test).
3. Removing a device must cut its open WebSocket at once, not at its next reload (Task 6 test).
4. Reconnect replays the whole chat: an old "✓ Correct" must not make the Ent celebrate again (Task 2 test).
5. A used or expired pairing code, or a code after lockout, must never yield a token (Task 5 tests).

---

### Task 1: Ent state on the server

**Files:**
- Create: `src/server/ent.ts`
- Modify: `src/shared/protocol.ts` (ServerMsg), `src/server/index.ts` (send on lesson start and on connect)
- Test: `tests/ent.test.ts`, `tests/server.test.ts`

**Interfaces:**
- Produces: `type EntState = { stage: number; lastSeen?: string }`;
  `readEnt(dir: string): EntState` (missing/corrupt file → `{ stage: 5 }`);
  `touchEnt(dir: string, now: Date): { state: EntState; awayDays: number }` — writes `lastSeen = now.toISOString()`,
  returns whole days since the previous `lastSeen` (0 when none);
  ServerMsg `{ t: "ent"; stage: number; awayDays: number }`.

- [ ] **Step 1: Write failing tests** in `tests/ent.test.ts`: `readEnt` of an empty tmp dir → `{stage:5}`; corrupt
  JSON → `{stage:5}`; `touchEnt` first time → `awayDays 0` and file has `lastSeen`; second call 3 days later →
  `awayDays 3`, stage preserved (write `{stage:4}` first and expect 4 back).
- [ ] **Step 2: Run** `npx vitest run tests/ent.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `src/server/ent.ts` (file `ent.json` in the given dir, JSON pretty-printed).
- [ ] **Step 4: Run** the same — Expected: PASS.
- [ ] **Step 5: Server test** in `tests/server.test.ts`: after `start`, the browser receives `{t:"ent", stage:5,
  awayDays:0}`; a newly connected browser receives the last `ent` message. Implement: in `startLesson` call
  `touchEnt(workspace, new Date())`, keep `entMsg`, send it; on connection send `entMsg` if set.
- [ ] **Step 6: Run** `npm test` — Expected: all pass. **Commit** `feat: Ent stage and last visit per course`.

### Task 2: Ent strip in the chat column

**Files:**
- Create: `src/web/ent/mood.ts`, `src/web/ent/EntSprite.tsx`, `src/web/ent/EntStrip.tsx`
- Modify: `src/web/App.tsx`, `src/web/styles.css`, `src/web/env.d.ts` (png/json module types if needed)
- Test: `tests/ent-mood.test.ts`

**Interfaces:**
- Consumes: ServerMsg `ent` (Task 1); `ChatItem` from `src/web/chat/Chat.tsx`.
- Produces:
  - `type Mood = "idle" | "think" | "joy" | "sleep"`
  - `entMood(s: { status: AgentStatus; joyUntil: number; lastInputAt: number; asleepFromAway: boolean; now: number }): Mood`
    — priority: joy (`now < joyUntil`) > think (`busy`|`starting`) > sleep (`asleepFromAway` or
    `now - lastInputAt >= 300_000`) > idle.
  - `lastReplyIsCorrect(items: ChatItem[]): boolean` — the last `agent` item after the last `user` item starts with
    `✓ Correct` (trimmed).
  - `shouldCelebrate(prev: AgentStatus, next: AgentStatus, items: ChatItem[]): boolean` — `prev === "busy" &&
    next === "ready" && lastReplyIsCorrect(items)`. Joy lasts one play of the joy animation (sum of its durations).
  - `MOOD_TEXT: Record<Mood, string>` = idle "listening", think "thinking…", joy "well done!", sleep "asleep".
- Sprites: import `assets/ent/v5/lk-s5-{idle,think,joy,sleep}.png` and `assets/ent/v5/lorekeeper.json` through Vite
  (no copy). `spriteFor(stage)` returns the stage-5 set for every stage for now.

- [ ] **Step 1: Write failing tests** in `tests/ent-mood.test.ts`: each priority case of `entMood` (busy + joy → joy;
  busy + inactive 6 min → think; ready + inactive 5 min exactly → sleep; ready + 4 min → idle; asleepFromAway → sleep);
  `lastReplyIsCorrect` true for `["user", "agent ✓ Correct…"]`, false when a `user` item follows the reply, false for
  `◐ Partly correct`; `shouldCelebrate` false for `ready→ready` with a correct last reply (**replay case**), true for
  `busy→ready`.
- [ ] **Step 2: Run** `npx vitest run tests/ent-mood.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** `mood.ts`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: UI.** `EntSprite({ mood, scale })` plays the mood's horizontal sheet (frame width 96) with per-frame
  durations via `setTimeout`, `background-position` steps, pixelated. `EntStrip({ mood, stage, awayDays, collapsed,
  onToggle })`: sprite, name "Lorekeeper", status `MOOD_TEXT[mood]` (sleep from away: "asleep — you were away N days").
  Click toggles collapsed (32 px head = sprite at `scale` 1/3 cropped to the head region via CSS). App: track
  `lastInputAt` (window `pointerdown`/`keydown`, capture phase), `joyUntil` from `shouldCelebrate` on status change,
  `asleepFromAway` from the `ent` message (`awayDays >= 2`) cleared on first input, a 15 s tick to re-evaluate sleep.
  Strip goes above the chat list inside `.chat`.
- [ ] **Step 6: Verify** `npm run typecheck && npm test && npm run build` — Expected: clean. **Commit**
  `feat: the Ent as the tutor's face above the chat`.

### Task 3: Chat side switch and touch layout

**Files:**
- Create: `src/web/prefs.ts`
- Modify: `src/web/App.tsx`, `src/web/styles.css`
- Test: `tests/prefs.test.ts`

**Interfaces:**
- Produces: `readPref<T extends string>(store: Pick<Storage,"getItem">, key: string, allowed: readonly T[], fallback: T): T`;
  `writePref(store: Pick<Storage,"setItem">, key: string, value: string): void` (both swallow storage errors).

- [ ] **Step 1: Failing test:** unknown value → fallback; allowed value returned; throwing store → fallback.
- [ ] **Step 2: Run** `npx vitest run tests/prefs.test.ts` — FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: UI.** Topbar button "⇄" (title "Move chat to the other side") toggles `rivendell.chatSide`; `.main`
  gets class `chat-right` → `flex-direction: row-reverse`, the chat's border moves to the left side. Entcollapsed uses
  `rivendell.entCollapsed` (`"0"|"1"`). Media query `max-width: 900px`: chat width 300 px, topbar wraps, course
  select shrinks. Check `index.html` viewport meta stays `width=device-width, initial-scale=1.0`.
- [ ] **Step 6: Verify** typecheck/test/build clean. **Commit** `feat: chat on either side; narrower screens`.

### Task 4: Request access classification and Tailscale host

**Files:**
- Create: `src/server/access.ts`
- Modify: `src/server/index.ts` (replace `isLocalHost`/`isAllowedOrigin` use; keep them exported from `access.ts`
  re-exported by `index.ts` so existing tests still import them)
- Test: `tests/access.test.ts`

**Interfaces:**
- Produces:
  - `type Access = "local" | "remote" | "forbidden"`
  - `classifyRequest(h: { host?: string; origin?: string; forwarded: boolean }, remoteHost: string | null): Access`
    — local: Host hostname local AND origin absent/local AND `!forwarded`; remote: `remoteHost` set, Host hostname
    equals it (case-insensitive, port ignored) AND origin absent or `https://<remoteHost>`; a forwarded request whose
    Host is local counts as remote when `remoteHost` is set, else forbidden; everything else forbidden.
  - `isForwarded(headers: IncomingHttpHeaders): boolean` — any of `x-forwarded-for`, `x-forwarded-host`,
    `x-forwarded-proto`, `forwarded`, `tailscale-user-login`, `tailscale-user-name`.
  - `parseTailscaleStatus(json: string): string | null` — `Self.DNSName`, trailing dot stripped, lower-case.
  - `detectRemoteHost(run?: (file: string, args: string[]) => Promise<string>): Promise<string | null>` —
    `RIVENDELL_REMOTE_HOST` wins; else runs `tailscale status --json` (then
    `C:\Program Files\Tailscale\tailscale.exe` on win32), 3 s timeout, null on any failure.
- `ServerOptions.remoteHost?: string | null` — given → used as is (tests pass `null` or a fake name); omitted →
  `detectRemoteHost()` in the background (listening never waits for it).

- [ ] **Step 1: Failing tests:** local Host + no origin + not forwarded → local; **local Host + forwarded → remote
  when remoteHost set, forbidden when null** (Review Focus 1); `PC.Tail1.ts.net:443` vs `pc.tail1.ts.net` → remote;
  remote Host with origin `https://evil.com` → forbidden; `http://pc.tail1.ts.net` origin → forbidden; other Host →
  forbidden; `parseTailscaleStatus` strips the dot and handles bad JSON → null; `detectRemoteHost` with a failing
  runner → null, with env set → env value without running.
- [ ] **Step 2: Run** `npx vitest run tests/access.test.ts` — FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: Wire** into `index.ts`: compute access per HTTP request and upgrade; `forbidden` → 403 as today;
  `/mcp` and `/mcp-prep/*` → 403 unless `local`. Remote requests are let through to Task 6's auth (until then: 403 for
  remote except static files — Task 6 replaces this). Dev mode: pass `allowedHosts: [remoteHost]` to Vite when known.
- [ ] **Step 6: Run** `npm test` — all pass. **Commit** `feat: classify local and remote requests`.

### Task 5: Device pairing store

**Files:**
- Create: `src/server/devices.ts`
- Test: `tests/devices.test.ts`

**Interfaces:**
- Produces `class DeviceStore` (`constructor(file: string)`; loads if present):
  - `startPairing(now: number): { code: string; expiresAt: number }` — 8 chars from an unambiguous alphabet
    (`ABCDEFGHJKMNPQRSTUVWXYZ23456789`), replaces any earlier open code, valid 300 000 ms.
  - `claim(code: string, name: string, now: number): { ok: true; token: string; device: Device } | { ok: false; reason: "invalid" | "expired" | "locked" }`
    — single use; 5 consecutive failures → `locked` for 300 000 ms (even for the right code); success resets the count;
    name trimmed to 40 chars, empty → "Device".
  - `verify(token: string, now: number): Device | null` — compares SHA-256 hex; updates `lastSeen`.
  - `list(): Device[]`; `remove(id: string): boolean`; every change saved to the file.
  - `type Device = { id: string; name: string; created: string; lastSeen: string }` (hash never leaves the store).

- [ ] **Step 1: Failing tests:** start → claim ok → verify(token) returns the device; the same code again → invalid;
  claim after 5 min → expired; 5 wrong codes → the right code is `locked`, and works after the lock passes;
  file contains no raw token (search the JSON for it); a new store on the same file verifies the old token;
  remove → verify null.
- [ ] **Step 2: Run** `npx vitest run tests/devices.test.ts` — FAIL. **Step 3:** implement (`crypto.randomBytes(32)`
  base64url token, `randomInt` for code chars). **Step 4:** PASS. **Commit** `feat: device pairing store`.

### Task 6: Pairing and device auth in the server

**Files:**
- Modify: `src/server/index.ts`
- Test: `tests/server.test.ts`

**Interfaces:**
- Consumes: `classifyRequest`, `DeviceStore` (file `<libraryRoot>/devices.json`).
- HTTP:
  - `POST /api/pair/start` — local only → `{ code, expiresAt, url: "https://<remoteHost>/pair#<code>" }`; 409
    `{ error: "no-remote-host" }` when no remote host.
  - `POST /api/pair/claim` `{ code, name }` — local or remote, no token needed → 200 + `Set-Cookie: rv_device=…`
    (attributes from Global Constraints) + `{ device }`; failure → 403 `{ reason }`.
  - `GET /api/devices` → `Device[]`; `DELETE /api/devices/<id>` → 204, and closes the browser socket of that device.
  - `GET /api/remote` → `{ host: string | null, serving: boolean }` — `serving` = a 3 s GET of
    `https://<host>/api/ping` returned `rivendell`.
  - `GET /api/ping` → `rivendell` (no auth).
- Remote requests: without a valid `rv_device` cookie only `/api/ping`, `/api/pair/claim`, `/pair` and static UI
  files are served; everything else (including `/ws`, `/api/*`, `/materials/*`) → 401. Local requests ignore cookies.
- POST bodies limited to 4 KB, JSON only.

- [ ] **Step 1: Failing tests** (start the server with `remoteHost: "pc.tail1.ts.net"`, send `Host` header
  explicitly): remote `/api/courses` without cookie → 401; pair/start from remote → 403; local pair/start → url with
  the host; claim → cookie; remote `/api/courses` with cookie → 200; remote WebSocket without cookie rejected, with
  cookie accepted; **DELETE the device → its open WebSocket closes** (Review Focus 3); remote `/mcp` with a valid
  cookie → 403.
- [ ] **Step 2: Run** `npx vitest run tests/server.test.ts` — FAIL. **Step 3:** implement. **Step 4:** PASS; full
  `npm test` green. **Commit** `feat: pair devices and require them for remote use`.

### Task 7: One active screen with hand-over

**Files:**
- Modify: `src/shared/protocol.ts`, `src/server/index.ts`, `src/web/ws.ts`, `src/web/App.tsx`, `src/web/styles.css`
- Test: `tests/server.test.ts`

**Interfaces:**
- ServerMsg `{ t: "replaced"; by: string }` sent to the old socket, then it is closed with code `4001`. `by` = device
  name, or `"this PC"` for local.
- `connect(onMessage, onOpenChange, onReplaced: (by: string) => void): Connection & { reconnect(): void }` — on close
  code 4001 it does not retry; `reconnect()` opens again.
- App shows a full-window overlay: "Rivendell is open on {by}." + button "Use here" → `reconnect()`.

- [ ] **Step 1: Failing test:** connect A, connect B → A receives `replaced` and close code 4001; A does not reconnect
  by itself (Review Focus 2 is the client side: unit-test `ws.ts` retry decision via an exported
  `shouldRetry(code: number): boolean` — 4001 → false, 1006 → true).
- [ ] **Step 2: Run** — FAIL. **Step 3:** implement. **Step 4:** PASS. **Commit** `feat: hand over between screens`.

### Task 8: Settings and pairing screens

**Files:**
- Create: `src/web/settings/Settings.tsx`, `src/web/settings/PairPage.tsx`
- Modify: `src/web/main.tsx` (route `/pair` → `PairPage`), `src/web/App.tsx` (⚙ button), `src/web/styles.css`,
  `package.json` (`qrcode`, `@types/qrcode`)

**Interfaces:**
- Consumes Task 6 endpoints.
- Settings dialog (local and paired devices): "Other devices" section — address from `/api/remote` with a green/grey
  dot ("reachable" / "not reachable — see the guide"), link to the guide; "Connect a device" (only on the PC; on a
  remote device the button is replaced by "Pair new devices from the PC") → QR (`qrcode.toDataURL(url)`) + the code in
  text + countdown; device list with last seen and "Remove". Side switch also listed here.
- PairPage: reads the code from `location.hash`, field "Name this device" (default from the user agent: "Tablet" /
  "Laptop"), button "Connect"; success → `location.replace("/")`; errors: invalid/expired → "This code no longer
  works — make a new one on the PC"; locked → "Too many tries — wait 5 minutes".

- [ ] **Step 1:** `npm i qrcode && npm i -D @types/qrcode`.
- [ ] **Step 2:** implement both screens.
- [ ] **Step 3: Verify** typecheck/test/build clean, then a live check with playwright-core: start the server with
  `RIVENDELL_REMOTE_HOST=localhost.test`-style fake host is not reachable in a browser, so check the PC side only —
  open Settings, press "Connect a device", screenshot shows a QR and a code; open `/pair#<code>` locally and press
  Connect → back at `/`, Settings lists the device. **Commit** `feat: settings and device pairing screens`.

### Task 9: Guide and README

**Files:**
- Create: `docs/remote-access.md`
- Modify: `README.md`

- [ ] **Step 1:** Write the guide exactly as the spec's 7 steps, in plain English with exact menu names and commands:
  Tailscale for Windows install + sign in; admin console → DNS → enable MagicDNS and HTTPS Certificates;
  `tailscale serve --bg 4646` (check: `tailscale serve status`; stop: `tailscale serve --https=443 off`); Windows
  power settings (Settings → System → Power → Screen and sleep → "When plugged in, put my device to sleep: Never");
  tablet install with the same account; pairing via Settings → Connect a device; removing a device; troubleshooting
  (Settings shows "not reachable", certificate warning on first visit, PC asleep, app not running on the PC).
- [ ] **Step 2:** README: "The Ent" section (moods and when they play, collapse, side switch) and "Use it from your
  tablet" linking the guide. **Commit** `docs: remote access guide`.
