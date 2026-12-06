# Measurements from the build phases

Notes kept from live runs while building Rivendell (moved here from the README).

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
