# Rivendell

A visual AI tutor on a whiteboard. Your own coding agent (Claude Code for now) teaches you in short loops: it explains with graphs, diagrams and formulas on the board, you solve tasks by hand with a pen, press **Check**, and it reads your handwriting and marks your work.

## Requirements
- Node.js 20+
- Claude Code installed and logged in (`claude` works in a terminal). Usage counts against your own Claude plan.

## Run
```
npm install
npm run build
npm start          # opens http://127.0.0.1:4646
```
On Windows you can instead double-click **`Rivendell.cmd`** (or a desktop shortcut to it): it builds, starts the server and opens the browser, or just opens it if Rivendell is already running. Close its window to stop.

Dev mode with hot reload: `npm run dev`. Tests: `npm test`.

Lessons are stored in `~/Rivendell` (override with `RIVENDELL_HOME`).

### Course materials (slides)
Pick a course in the dropdown next to the topic to let the tutor use its lecture slides and seminar answer keys.
Courses are the folders of the materials root: `RIVENDELL_MATERIALS`, or by default the root of the
`kse-moodle-sync` skill (`~/.kse-moodle-sync.json`). The tutor reads PDFs itself (no extra tools needed),
shows lecture slides on the board, and uses `*_answers.pdf` only as reference solutions (never shown).

### Less waiting
- **Instant answer check.** When a task has one numeric or algebraic final answer, the chat shows an answer box; pressing Check compares your answer with the tutor's (equal forms count: `0.5` = `1/2`, `2x+2` = `2(x+1)`) before the tutor's step-by-step review arrives.
- **Wait cards.** If the tutor works for more than 3 s, the chat shows a flashcard from this lesson (the tutor writes them as it teaches; saved in the course folder as `cards.json`), or, right after Check, asks where you think your mistake is. Your guess is passed to the tutor.
- **Prepared next step.** While you solve a task, a helper session draws the next explanation and task in advance, so Next shows them at once. It uses extra subscription usage; turn it off with `RIVENDELL_PREFETCH=0`.

### The Ent
The tutor's face is the **Lorekeeper**, an old tree spirit above the chat. It listens while you work, strokes its
beard while the tutor thinks, cheers when your answer is correct, and dozes off after 5 quiet minutes (any touch wakes
it). Come back after two days or more and you'll find it asleep. Click it to shrink it to a small head. Each course has
its own Ent (`ent.json` in the course folder); it will grow with your mastery once the other growth stages are drawn.

**⇄** in the top bar (or ⚙ Settings) moves the chat to the other side of the board, for example if you're left-handed.

### Use it from your tablet
Rivendell stays on your PC; a tablet or second laptop can use it from anywhere through Tailscale, after a one-time
pairing in ⚙ Settings. Step-by-step guide: [docs/remote-access.md](docs/remote-access.md) (also linked in Settings).

## Live check
`npx tsx scripts/e2e-lesson.ts --course "<course folder>"` runs a real lesson in headless Chrome
(set `CHROME_PATH` if Chrome is elsewhere) and saves screenshots and a timing log to `.superpowers/e2e/`.

## Phase 1 findings (2026-12-06, Claude Code via ACP, KSE Macro course linked)
- The whole loop works: the tutor reads the lecture slides, teaches with a diagram and a graph, opens a task,
  reads the student's board from a snapshot, replies with a verdict (◐ Partly correct) and a precise
  per-item diagnosis, and writes colour-coded feedback in a frame under the task.
- Timings: first reply 21–35 s (agent start + reading materials), an explanation turn 34–39 s,
  Check → first feedback text 5–13 s. The explanation turn is the slow part: phase 2 (prepare the next
  step while the student works, fill waits with flashcards) targets it.
- Claude's built-in Read cannot open PDFs on Windows (needs `pdftoppm`), so the tutor uses our
  `materials_read` (pdf.js) instead.
- `ENABLE_TOOL_SEARCH=false` is set for the agent; the board tools are called directly without an extra
  tool-search step in the observed runs.

## Phase 2 findings (2026-12-06, live, KSE Macro course)
- Next with a prepared step: new frames on the board in **0.6 s** (was 55 s through the tutor) once the student has spent ~1.5 min on the task; pressed earlier, it falls back to the tutor.
- The tutor adds flashcards on its own; the "where is your mistake?" card shows while it checks; it uses the answer box for numeric tasks.
- Check → first feedback text: 20–24 s (the wait card covers this gap).
