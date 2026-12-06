# Session plan, materials check, course management — design notes

Date: 2026-12-06. Follows the home/library design. Built on branch `phase3-library`.

## Intent (the student's words, summarised)
- Courses on Home can be moved, renamed and deleted; a deleted course must stay recoverable, with a warning first.
- A button that makes the agent look at what changed in the course files and adapt: the syllabus rarely changes, but new practice materials and lectures appear during the term.
- The session plan is a must (spec 5.4 of the main design).

## Decisions
- **Delete = move to `<library>/trash/<slug>-<UTC stamp>`.** Home lists it under "Recently deleted" with Restore. A course with a running lesson can't be deleted. Restoring onto a taken slug restores as `<slug>-2`.
- **Order** lives in `<library>/course-order.json`; courses not in it (new or restored) come first. Reordering is by dragging the ⠿ handle (pointer events: mouse, pen and touch).
- **Rename** changes the title only; the folder (slug) stays, so links and history keep working. Topics can be renamed too.
- **Materials check** ("Check for new materials", first time "Build topics from the materials"):
  - The server compares the KSE folder with `materials-seen.json` (path, size, mtime) and sends the agent only what is new, changed or removed. Nothing new: no agent runs.
  - A short-lived course agent (same model as the tutor, its own prompt `tutor/curator-prompt.md`, its own MCP endpoint `/mcp-course/<token>`, local only) reads the files, calls `course_set_topics` with the full ordered list and `course_finish` with a summary for the student.
  - Topics the agent leaves out are never deleted; existing titles keep their ids. Each topic gets `sources` (material paths, checked against the folder) and a `note`.
  - The snapshot is saved only when the check finishes, so a failed check brings the same files up again. One check at a time; 10-minute limit.
  - Lessons on a topic tell the tutor where the topic is in the materials (its `sources`).
- **Session plan**:
  - Course page → "Plan a session": tick topics, choose 20/30/45/60/90 min → "Start session".
  - The tutor asks its 1-2 opening questions, then calls `plan_set` (3-8 items: warmup / explain / practice / review / wrapup, minutes adding up to the length), ticks items with `plan_done`, and rebuilds the plan when the lesson runs slower or faster.
  - Each message from the app's buttons carries `[TIME] x of y min used; on plan item n`.
  - Lessons typed in the top bar get a ~30 min plan.
  - The plan shows above the chat (collapsible, time bar turns orange when behind), is saved as `plan.json` with the lesson and shown in Review.

## Not done (left for later)
- Warm-up driven by spaced repetition (needs the mastery model, phase 4): the warm-up item is the tutor's own retrieval questions for now.
- Automatic checks (on a timer or when the Moodle sync runs): the check is by button only, as asked.
- A mini-test to untick topics the student says they know.
