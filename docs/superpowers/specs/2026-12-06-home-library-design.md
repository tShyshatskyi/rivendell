# Home, library and saved practice — design (phase 3, first part)

Status: decided by the builder on the user's instruction ("decide yourself, tell me the contested points after").
Date: 2026-12-06.

## Why
The user wants (in their words): a library page with a folder per subject and topics inside as items; to save practice
and look at it later to review; the "Rivendell" logo to lead back to a main window with a little statistics about them
and their courses with the Ents' levels.

## Goals
- A **Home** screen: a few stats, then the courses as cards with their Ent.
- **Courses** are subject folders; **topics** are items inside; a lesson always belongs to a course and a topic.
- Every lesson is **saved** (board + chat + a few numbers) and can be **reviewed** read-only later.
- The logo opens Home from anywhere; Home can return to the running lesson.

## Non-goals (this part)
- Syllabus → topic tree by the agent, Moodle import, the timed session plan (rest of phase 3).
- Mastery/spaced repetition model (phase 4); the Ent's growth still has art for stage 5 only.
- Deleting/renaming/merging courses in the UI (files on disk can be edited).
- "Redo the tasks" mode for a saved practice.

## Anti-goals
- Home must not slow down starting a lesson: a topic can still be typed in the top bar and started at once.
- Saving must never lose or break a running lesson (failures are logged, the lesson goes on).

## Decisions
- **On disk** (`<library>/courses/<slug>/`): `course.json` `{ title, kseCourse?, topics: [{ id, title, created }] }`;
  `sessions/<YYYY-MM-DD-HHmm>-<4 hex>/` with `meta.json`, `chat.json`, `board.json`.
  Old folders (one per typed topic, made before this) are shown as courses as they are; their title comes from the
  `AGENTS.md` header comment, else the slug.
- **Which course a lesson goes into:** the KSE course chosen in the top bar (as before, slug of its name); else the course
  open on Home; else a course "Quick lessons". A lesson's topic is added to the course's topics if new (same title,
  case-insensitive, is reused).
- **Saving:** the server writes `meta.json` and `chat.json` as the lesson runs; the browser sends the board scene,
  debounced (3 s) and when the lesson changes; boards over 25 MB are refused. Only the screen in control saves.
- **Numbers per session:** started/updated time, messages, checks, correct checks (a check counts as correct when the
  tutor's reply to it starts with "✓ Correct", as the Ent's joy already does).
- **Stats on Home:** day streak, lessons this week, minutes this week (from session start → last update, capped at 3 h
  per session), correct checks % over the last 30 days, flashcards to repeat (cards whose last grade is not "good").
- **Course card:** Ent sprite (sleeping if away ≥ 2 days), title, topics, practices, last studied.
- **Course page:** topics (start a lesson on one; add a topic), practices newest first (open to review).
- **Review:** the saved board, read-only, with the chat transcript beside it.
- **App opens on Home** when no lesson is running.

## Approaches considered
1. Server keeps everything (board ops log replayed for review) — exact, but the board also holds the student's own pen
   strokes, which only the browser knows. Rejected.
2. **Browser saves the scene, server saves chat/meta (chosen)** — simple, complete, one JSON per board.
3. A database (SQLite) — not needed; the design keeps plain files so Drive sync and agents can read them.

## Left to the builder
Exact layout and wording; the read-only review uses Excalidraw's view mode.
