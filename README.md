<div align="center">

<img src="docs/images/lorekeeper.gif" width="168" alt="The Lorekeeper, an old pixel-art tree spirit with glowing lanterns in its branches" />

# Rivendell

**A visual AI tutor that teaches on a whiteboard, and reads your handwriting.**

Your own Claude Code explains with graphs, diagrams and formulas, gives you tasks to solve by hand with a pen,
and marks your work line by line, in short loops, with an old tree spirit keeping you company.

</div>

<p align="center">
  <img src="docs/images/lesson.png" alt="A lesson: the plan and the task card in the chat on the left; on the board, the student's handwritten working and the tutor's colour-coded feedback next to it" />
</p>

## What it is

Rivendell is a small app that runs on your own computer. It opens a chat and an infinite whiteboard in the browser
and starts **your own Claude Code** as the tutor (through the Agent Client Protocol). The tutor can't just talk: it
draws on the board through tools made for teaching, and it looks at the board to see what you wrote.

A lesson goes in short loops:

1. **Explain.** The tutor builds the idea on the board: exact graphs, formulas, diagrams, the lecturer's own slides.
2. **Practise.** It opens a task frame. You solve it by hand, with a pen or a mouse, the way you would on paper.
3. **Check.** You press **Check** and say how sure you are. The tutor reads your handwriting, gives a verdict
   (✓ correct, ◐ partly, ✗ not yet) and puts green / red / orange notes next to your work.
4. **Hint, not answer.** Stuck? **Hint** climbs a ladder of hints, from a nudge to a worked step. It never just hands
   you the answer.

It was built for university courses (macroeconomics, statistics, maths) where seeing the graph and doing the working
yourself is the point.

## What it can do

<table>
<tr>
<td width="50%" valign="top">

**Teaches visually**<br>
Exact plots (curves, shifts, shaded areas, equilibrium points), typeset formulas, diagrams, and slides from your
course, all laid out top to bottom like a notebook, each frame as big as what it holds.

</td>
<td width="50%" valign="top">

<img src="docs/images/explain.png" alt="An explanation frame: the Keynesian cross graph with the 45-degree line and the AE line meeting at Y* = 500, and the multiplier formula" />

</td>
</tr>
<tr>
<td valign="top">

**Checks your handwriting**<br>
Check works on a task, on anything you wrote on the board since the last check, or on a typed answer.
**✎ My space** opens an empty frame to explain your own reasoning and have it judged. Quick concept questions are
answered with a click.

</td>
<td valign="top">

**Plans the session**<br>
Pick topics and a length (20–90 min); the tutor makes a plan, ticks items off, and re-plans when you fall behind.
Multi-part tasks show their parts on a task card, with the current one marked.

</td>
</tr>
<tr>
<td valign="top">

**Knows your course**<br>
Point it at a course folder (lecture slides, seminars, answer keys, syllabus). A course agent turns the syllabus into a
topic list and keeps it up to date when new material appears. Answer keys are used to check you, never shown.

</td>
<td valign="top">

**Remembers**<br>
Every lesson is saved with its board and conversation. Look back at any practice, or **Continue** it later from
where you stopped. Home shows your streak, minutes this week and how your checks are going.

</td>
</tr>
</table>

### Two screens: read on the PC, write on a tablet

Open Rivendell on a tablet with a pen (any tablet or 2-in-1 laptop, in the browser) as **Board only**. The tablet becomes
the board you write on, with the lesson buttons under your free hand and the tutor's latest words at the bottom. The
PC keeps the chat, the plan, the task card and a live copy of the board. Close the tablet and the board comes back to
the PC with everything you wrote.

<table>
<tr>
<td width="58%"><img src="docs/images/desk.png" alt="The PC as the desk: chat, plan and task card on the left, a live read-only copy of the board on the right" /></td>
<td width="42%"><img src="docs/images/tablet.png" alt="The tablet as the board: the student's working, the feedback frame, lesson buttons on the right and the tutor's verdict at the bottom" /></td>
</tr>
<tr>
<td align="center"><sub>The PC: chat, plan, task card, live copy</sub></td>
<td align="center"><sub>The tablet: just the board and a pen</sub></td>
</tr>
</table>

## Meet the Lorekeeper

The tutor has a face: the **Lorekeeper**, an old Ent who lives above the chat. It listens while you work, strokes its
beard while the tutor thinks, cheers when you get it right, and dozes off when you go quiet. Leave for a couple of days
and you'll find it asleep. Each course has its own Ent, and it is meant to grow with your mastery of the course.

<table align="center">
<tr>
<td align="center"><img src="docs/images/ent-idle.png" width="120" alt="Listening" /><br><sub>listening</sub></td>
<td align="center"><img src="docs/images/ent-think.png" width="120" alt="Thinking" /><br><sub>thinking</sub></td>
<td align="center"><img src="docs/images/ent-joy.png" width="120" alt="Cheering" /><br><sub>cheering</sub></td>
<td align="center"><img src="docs/images/ent-sleep.png" width="120" alt="Asleep" /><br><sub>asleep</sub></td>
</tr>
</table>

## Install

You need:

- **Node.js 20 or newer**: <https://nodejs.org>
- **Claude Code**, installed and signed in: `npm install -g @anthropic-ai/claude-code`, then run `claude` once in a
  terminal and log in. Lessons use your own Claude plan.
- **Chrome or Edge** (other modern browsers work too).

Then:

1. Get the code: **Code → Download ZIP** at the top of this page (and unzip it), or
   `git clone https://github.com/tShyshatskyi/rivendell.git`.
2. In the project folder, run:

   ```
   npm install
   npm run build
   npm start
   ```

3. Open <http://127.0.0.1:4646>. Create a course on Home, add a topic, press **Start lesson**.

**On Windows** you can skip the terminal after the first `npm install`: double-click **`Rivendell.cmd`** (or a desktop
shortcut to it). It builds, starts Rivendell and opens the browser, or just opens it if Rivendell is already running.
Close its window to stop.

### Optional: your course materials

Rivendell reads a folder per course: put each course's slides, seminars and answer keys in
`<materials root>/<Course name>/`. Set the root with the `RIVENDELL_MATERIALS` environment variable (KSE students:
the `kse-moodle-sync` skill fills and remembers it for you). Then link a course on its page and press
**Check for new materials**: the course agent builds the topic list from the syllabus.

### Optional: a tablet or a second laptop

Rivendell stays on your PC; other devices connect to it through [Tailscale](https://tailscale.com) (a free private
network between your own devices) and are paired once with a code from ⚙ Settings. To use a tablet as the board, open
your Rivendell address with `?board` at the end, or choose **Use it as the board only** in its Settings.
Step by step: [docs/remote-access.md](docs/remote-access.md).

### Optional: two computers, one library

Study at home on the PC and elsewhere on a laptop, with the same courses, practices and Ent. Install Rivendell on
both, keep the library in **Google Drive** (or any synced folder), and on each computer choose it in
**⚙ Settings → Library**: on the first computer, pick an empty folder such as `G:\My Drive\Rivendell` and your library
is copied there; on the second, pick the same folder and it is used as it is. Set the course materials folder there too.

- Home shows what is open on the other computer. With remote access set up, **Open it here** opens that lesson live.
- **⇢** in the top bar hands the lesson over: it is saved and shows up on the other computer's Home with
  **Continue here** as soon as Google Drive has synced it (usually seconds), board and chat included.
- One practice is never open on both computers at once; paired tablets stay with their own computer.

## How it works

```mermaid
flowchart LR
  subgraph Browser
    PC["PC: chat, plan, task card"]
    TAB["Tablet: the board"]
  end
  subgraph Rivendell["Rivendell server (your PC, 127.0.0.1:4646)"]
    WS["Lesson hub<br/>board state, screens, plan"]
    MCP["Teaching tools (MCP)<br/>frames, plots, math, slides,<br/>snapshots, feedback, plan"]
    LIB[("~/Rivendell<br/>courses, practices, boards")]
  end
  CC["Claude Code<br/>(your account)"]
  PC <-- WebSocket --> WS
  TAB <-- WebSocket --> WS
  WS <-- "ACP: messages, status" --> CC
  CC -- "tool calls" --> MCP
  MCP --> WS
  WS --> LIB
```

- The **server** (Node, TypeScript) starts Claude Code through the **Agent Client Protocol** with a tutor system
  prompt, and gives it an **MCP server** of teaching tools. The tutor never thinks in coordinates: a layout engine
  places frames top to bottom and sizes them to their content.
- The **board** is [Excalidraw](https://excalidraw.com) in the browser (React). Tutor drawings are marked as the
  tutor's: undo and the eraser leave them alone, but you can still select and move them on purpose.
- **Checking** means the tutor asks the browser for a picture of your frame (or of what you wrote since the last
  check) and reads it. A numeric final answer is also compared instantly before the full review arrives.
- **Everything stays on your computer**: lessons, boards and courses live in `~/Rivendell` (or the folder chosen in
  Settings → Library; `RIVENDELL_HOME` overrides it). What leaves it is what Claude Code sends to Claude, as with any Claude Code session, and your library if you put it in Google Drive.
- While you work on a task, a helper session can prepare the next explanation so **Next** shows it at once. It uses
  extra Claude usage; turn it off with `RIVENDELL_PREFETCH=0`.

## For developers

```
npm run dev        # server with hot reload
npm test           # vitest
npm run typecheck
```

Live checks in a real browser (they use a temporary `RIVENDELL_HOME` and never touch your library):
`scripts/board-flow-check.ts`, `scripts/two-screens-check.ts`, `scripts/plan-check.ts`, and more in `scripts/`.
`scripts/e2e-lesson.ts` runs a whole lesson with the real tutor. Design notes live in
[docs/superpowers/specs](docs/superpowers/specs), measurements in [docs/findings.md](docs/findings.md). The README
screenshots come from `scripts/readme-shots.ts` (real app and tools, scripted tutor lines).
