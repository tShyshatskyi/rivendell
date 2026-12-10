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
course, all laid out top to bottom like a notebook, each frame as big as what it holds. Every graph is checked
before it is drawn: points sit where the curves really cross, and a shifted curve is really shifted.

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
Pick topics and how deep to go (no time limit); the tutor makes a plan, ticks items off, re-plans when needed, and
writes the lesson's summary for you at the end.
Multi-part tasks show their parts on a task card, with the current one marked.

</td>
</tr>
<tr>
<td valign="top">

**Knows your course**<br>
Point it at a course folder (lecture slides, seminars, recordings of the lectures, homework, quizzes, answer keys,
syllabus). A course agent turns the syllabus into the course's classes, week by week, and its topics, and keeps them
up to date when new material appears. A lesson on a class teaches it the way it was taught, in the lecturer's
symbols, and practises every kind of problem from its seminars, homework, quizzes and past tests. Answer keys are
used to check you, never shown.

</td>
<td valign="top">

**Remembers**<br>
Every lesson is saved with its board, conversation and the tutor's summary. Look back at any practice, or
**Continue** it later from where you stopped. Each course shows how much of it is done, topic by topic, and its Ent
grows with it.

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
and you'll find it asleep. Each course has its own Ent, and it grows as you learn the course's topics.

<table align="center">
<tr>
<td align="center"><img src="docs/images/ent-idle.png" width="120" alt="Listening" /><br><sub>listening</sub></td>
<td align="center"><img src="docs/images/ent-think.png" width="120" alt="Thinking" /><br><sub>thinking</sub></td>
<td align="center"><img src="docs/images/ent-joy.png" width="120" alt="Cheering" /><br><sub>cheering</sub></td>
<td align="center"><img src="docs/images/ent-sleep.png" width="120" alt="Asleep" /><br><sub>asleep</sub></td>
</tr>
</table>

## Install

You need a Claude plan (Pro or Max): the tutor runs on it.

**On Windows**

1. **Code → Download ZIP** at the top of this page, and unzip it (into *Documents*, say).
2. Double-click **`Rivendell.cmd`** in that folder.

That's all. If Node.js is missing, it offers to install it (say yes, then double-click again). It installs the rest
by itself, opens Rivendell in the browser and puts a **Rivendell** shortcut on your desktop and in the Start menu
for next time. The first time, a short setup in the browser signs you in to Claude and asks where to keep your
courses; you don't need to install Claude Code separately. Keep the black window open while you study; close it to
stop. (Deleted the shortcut? Run `scripts\make-shortcuts.ps1` to get it back.)

**On macOS or Linux**

1. Install **Node.js 20 or newer** (<https://nodejs.org>) and get the code (Download ZIP, or
   `git clone https://github.com/tShyshatskyi/rivendell.git`).
2. In the project folder run `npm install`, `npm run build` and `npm start`, then open <http://127.0.0.1:4646>.
3. The setup shows the command that signs you in to Claude; run it in a terminal.

Then follow the [step-by-step guide](#step-by-step-guide).

## Step-by-step guide

<table>
<tr><td>

**Start**<br>
[1. First start](#1-first-start) ·
[2. Courses and topics](#2-courses-and-topics) ·
[3. Course materials](#3-course-materials)

**Learn**<br>
[4. A lesson](#4-a-lesson) ·
[5. Checking your work](#5-checking-your-work) ·
[6. Hints and other buttons](#6-hints-and-other-buttons) ·
[7. How deep, planned sessions and the wrap-up](#7-how-deep-planned-sessions-and-the-wrap-up) ·
[8. Slides on the board](#8-slides-on-the-board)

**Later**<br>
[9. Looking back and continuing](#9-looking-back-and-continuing) ·
[10. Home: progress and the Ent](#10-home-progress-and-the-ent) ·
[11. Settings](#11-settings)

**More devices**<br>
[12. A tablet as the board](#12-a-tablet-as-the-board) ·
[13. Two computers, one library](#13-two-computers-one-library)

</td></tr>
</table>

### 1. First start

1. Install Rivendell (see [Install](#install)) and start it: `Rivendell.cmd` on Windows, or `npm start`.
2. The browser opens <http://127.0.0.1:4646> with a three-step setup:
   - **Claude**: *Open the sign-in* opens a window where you sign in with your Claude account; the page notices
     when you're done.
   - **Your library**: where your courses are kept. *Only on this computer* is simplest. Pick *In Google Drive* if
     you'll also study on another computer; it finds your Google Drive by itself. On your second computer the setup
     finds the library the first one made and offers to use it.
   - **Course slides** (optional): the folder that holds one folder per course. *Choose…* opens the usual folder
     picker, and the setup says how many courses it found, or that you picked one course's folder instead.
   You can run it again from **⚙ Settings → Library**.
3. The quickest lesson: on **Home**, under *A quick lesson on anything*, type a topic and press **Start lesson**.
   It goes into the course **Quick lessons**.

### 2. Courses and topics

1. On Home press **+ New course** and give it a name, e.g. *Macroeconomics I*. If you have course materials (step 3),
   pick the course's folder in the list next to the name. Press **Create**: the course page opens.
2. Add topics at the bottom of the course page (*Add a topic, e.g. IS-LM model*). With materials linked, the course
   agent can build the whole topic list for you (step 3).
3. Next to a topic, **Start lesson** starts a lesson on it. With materials linked, the course page also lists the
   course's **Classes** (one per week of the syllabus): **Go over this class** starts a lesson on that class (step 4).
4. Tidy up whenever you like:
   - rename a course or topic with ✎;
   - remove a topic with ✕ (its practices stay);
   - on Home, **⋯** on a course card renames or deletes it. A deleted course goes to **Recently deleted** at the
     bottom of Home and can be restored there;
   - drag a course card by **⠿** to change the order.

### 3. Course materials

The tutor teaches best from your own lecture slides and seminars.

1. Keep a folder with one subfolder per course, and the course's PDFs inside:

   ```
   Study\KSE\
     ECON202 Macroeconomics I\
       Lectures\Lecture 5 IS-LM.pdf
       Seminars\Seminar 3.pdf
       Seminars\Seminar 3 answers.pdf
   ```

   KSE students: the `kse-moodle-sync` skill fills this folder from Moodle, recordings of the lectures included
   (as `.transcript.md` files).
2. In **⚙ Settings → Library → Course materials folder**, enter that folder (e.g. `G:\My Drive\Study\KSE`) and press
   **Save**. The course folders show up at once.
3. On a course page, in **Materials**, choose the course's folder and press **Link**. To pick another folder later,
   press **change** next to it.
4. Press **Build topics from the materials**. The course agent skims the syllabus and the week folders and makes the
   list of classes and topics, with each class's files (1–3 minutes; you can keep studying meanwhile).
5. When new files appear in the folder, the button turns into **Check for new materials** and says what changed.
   Press it, and new topics are marked **new**.

Answer keys (*answers*, *solutions*) are only used to check you. The tutor never shows them.

The first lesson on a class reads it properly: the slides, the recordings of its lectures and seminars, and the
course's homework, quizzes and past tests. The tutor then saves a short brief of the class: what it covered, the
lecturer's notation and examples, and the list of **task types** you can meet on it (with the textbook's
end-of-chapter problems when the class has no seminar sheet). Later lessons on the class start from that brief, and
every lesson practises each task type on it at least once.

### 4. A lesson

<img src="docs/images/lesson.png" alt="A lesson in Rivendell" />

- **Left (or right):** the Lorekeeper, the lesson plan, the chat and the buttons. Drag the edge between the chat and
  the board to make the chat wider.
- **The board:** the tutor builds frames on it, top to bottom: *explain* frames (graphs, formulas, diagrams) and
  *task* frames for you to solve.
- **The board goes in rows, one idea per row.** The explanation is on the left and its tasks on the right. Each
  task's statement has a **Your work** frame right under it: that is where you write. The tutor's feedback on your
  work goes to the right of it. The next idea starts below all of it, so scrolling down goes idea by idea, and the
  tutor adding to its frames never runs into your writing.
- **The task** stands at the top of its frame on the board, with its parts listed once under it. The task card above
  the chat shows its title and parts, with ▶ on the one you're on and ✓ on the ones done.
- **Explanations come in steps,** like a teacher at the board: the tutor draws one part, explains it in the chat
  (what each curve stands for, what causes what, with a number off the picture) and waits. Press **Next** to go on, or
  ask. A worked example goes one or two steps at a time, and a task only comes after its explanation, once you press
  **Next**. The board keeps every step, so you can look back.
- **The board stays where you put it.** The tutor scrolls to what it adds but never changes your zoom. New frames go
  below everything, your own writing included, and your work frame grows when you write near its bottom.
- **Write on the board** with Excalidraw's tools: the pen (✏, or just start writing with a stylus), text, shapes,
  the eraser. Write your working in the task's **Your work** frame.
- **Pen and fingers** on a touch screen: the stylus always writes (even with the ✋ tool picked), one finger moves the
  board, two fingers zoom.
- **Pen styles:** tap the pencil in the toolbar again to open its menu under it: colours, three widths and **🖍 Marker**
  (a wide, see-through highlighter). Your choice is remembered.
- **The tutor's drawings are safe.** Undo and the eraser never touch them. To move or delete one on purpose, click it
  with the selection tool.
- **Ask anything** in the chat, in English or Ukrainian. **A− / A+** above the chat makes the tutor's text smaller or
  bigger.
- **Quick questions are rare and are choices:** at most one per idea, and only one that makes you think (predict a
  shift, say why, spot a mistake). It waits behind **Quick question – open when ready** until you've read the
  explanation. Tap an option: the app shows at once whether it was right (✓ or ✗, the right option in green) and why,
  then **Next** closes it.

### 5. Checking your work

1. Solve the task in its frame, then press **Check**.
2. Pick how sure you are (*Guessing*, *Unsure*, *Fairly sure* or *Certain*): it helps the tutor and your statistics.
3. The tutor reads your handwriting and answers in the chat with a verdict first: **✓ correct**, **◐ partly correct**
   or **✗ not yet**, then which step went wrong and why. It never draws on your writing: beside your work it puts
   numbered notes, green for what is right, red for each mistake, orange for a hint, and **Revise: …**, what to go over
   again. It also ticks the part off on the task card. Then it waits: press **Next** for what comes after.
4. When the task has a numeric answer, a box for it appears above the buttons (*final answer (optional)*). Type the
   number there: it is compared at once, before the full review arrives.

You can check more than tasks:

- **Check with no task open**, or after writing somewhere else (say, answers under the tutor's questions), checks
  whatever you wrote on the board since the last check.
- **✎ My space** opens an empty frame of your own, left of the frame you're on (on a task, it is its work frame). Explain your reasoning or try your own example, then press **Check**. Pressed again, it takes you back to
  the same space.
- **Answer** next to Send marks a chat message as your answer. The tutor checks it like work on the board.

### 6. Hints and other buttons

| Button | What it does |
|---|---|
| **Hint** | The next step on a ladder of hints: first a nudge, later a worked step. Never the whole answer at once. |
| **Explain differently** | The same idea again, another way (another graph, an example, simpler words). |
| **I disagree** | You think the tutor is wrong. It looks again and says who is right, and why. |
| **Next** | On to the next step of the plan. If it was prepared while you worked, it appears at once. |

**Check**, **Hint** and **Next** are the big buttons; **My space**, **Explain differently** and **I disagree** sit
quietly under them.

The top bar shows where you are (*course › topic*); away from the lesson, it takes you back to it. Its buttons:

| Button | What it does |
|---|---|
| **⌃** (right end) | Hide the bar for more room, as in Google Docs. A small **⌄** in the top right corner brings it back; **Ctrl+Shift+F** does both. |
| **⛶** | Full screen. |
| **⇢** | Continue this lesson on your other computer (step 13). |
| **⚙** | Settings (step 11). |

### 7. How deep, planned sessions and the wrap-up

Every **Start lesson** opens one window:

1. **How deep?** Pick a depth (below) and press **Continue**.
2. The tutor makes the lesson's plan, and only the plan: under a minute, or a few minutes for the first lesson on a
   class, while it reads the class's slides and recordings. The window shows **What you'll go through**: warm-up, then
   for each idea an explanation, a worked example and its practice as separate items, and the wrap-up, each named by
   what it covers, with a rough time (**~10 min**).
3. **Untick what you don't need**: the tutor leaves it out. Press **Start**, and only then does the tutor begin, with
   one or two questions about what you already know.

There is **no time limit**. The depths:

| Depth | What the tutor does |
|---|---|
| **Overview** | the main ideas and how they connect, one short practice each; it says what an overview leaves out |
| **Standard** | everything the course expects on the topic, from a worked example to a problem you solve alone |
| **Deep** | every detail in the materials, harder problems and edge cases, until it's solid |

The tutor takes as long as that depth needs and never quietly skips a part: if something is left out, it says so.

1. **Several topics in one lesson:** on a course page press **Plan a session**, tick the topics and press **Start
   session**; the same window opens.
2. **During the lesson** the plan stays above the chat; items are ticked off as you go, and the tutor rebuilds the plan
   if it turns out wrong for you. You can still untick a part there with its box (or tick it again to put it back).
3. **The wrap-up** is short for you. The tutor first makes sure every task type of the lesson was solved, then asks
   1–2 quick questions with options. It writes the lesson's summary itself: the ideas, the formulas, the graph to
   remember, a worked example, how far each topic got, your weak spots and any task type not practised. You find it on
   the lesson's page (step 9).

### 8. Slides on the board

In a lesson of a course with materials:

1. Press **📄 Slides** at the bottom of the board.
2. Pick a lecture or seminar and turn pages with ◀ ▶.
3. **To the board** puts the page on the board in its own frame, so you can write on it. With a tablet as the board,
   it goes to the tablet.

### 9. Looking back and continuing

Every lesson is saved by itself: the board, the conversation and the plan.

1. Open a course: under **Practice** you find all its lessons, with the date and how your checks went.
2. **Review** shows the board, and beside it the lesson's **Summary** (the tutor's notes, how far each topic got, weak
   spots, what wasn't covered) and the **Conversation**.
3. **Continue** (or **Continue this practice** in Review) picks up where you stopped: the same board,
   conversation and plan.
4. **Start over** (in Review) begins a new lesson on the same topic, on a clean board.
5. **Flashcards:** the tutor makes a few after each idea. Practise them apart from the lessons: **Cards · N** next to a
   class or topic on the course page, or **All cards · N** above the topics. One card at a time, missed ones
   first: **Show answer**, then **Didn't know**, **Hard** or **Knew it**; some cards are choices you tap.

### 10. Home: progress and the Ent

<p><img src="docs/images/home.png" alt="Home: streak, minutes this week, checks and flashcards" /></p>

- **At the top:** days in a row, lessons and minutes this week, how many checks were correct in the last 30 days, and
  flashcards due.
- **Course cards:** each shows its Ent, the number of topics and practices, when you last studied it, and a bar with
  how much of the course is done. **● lesson running** marks the course of the open lesson.
- **A course page** opens with a big Ent next to how far you are: the course's progress, topics started and mastered,
  practices and checks. Each topic shows its level (**Not started**, **Introduced**, **Practised**, **Mastered**) and
  its weak spots. The tutor sets the level at the end of each lesson; it only goes up.
- **The Lorekeeper:** listens while you work, thinks while the tutor thinks, cheers when you get it right, and falls
  asleep if you're away for a few days. Click it to make it smaller or show it again.
- **Each course's Ent grows** with the course's progress, through seven stages: a new course starts as an acorn, a
  mastered one is an ancient blossoming tree spirit:

  <p><img src="docs/images/ent-stages.png" alt="The seven stages of the Ent, from an acorn to an ancient tree spirit" /></p>

### 11. Settings

**⚙** in the top bar:

- **Tutor → Model:** which Claude model teaches. Sonnet is quick and plenty for lessons; Opus is slower and uses your
  limits faster, but can help with hard topics. A change applies to the running lesson at once.
- **Claude account:** which Claude login the tutor runs on, with its plan (Pro, Max…). Every login on this computer
  is listed: `~/.claude`, and any other you made with `CLAUDE_CONFIG_DIR` (say `~/.claude-acc2`). **Use this one**
  switches; in a lesson, the tutor first finishes its reply, then a fresh tutor on the other account goes on with the
  same board, conversation and plan. Usage limits belong to each account: when the tutor's account reaches its limit,
  the message about it has **Switch to … and continue** (on the tablet too). **+ Sign in with another account** opens
  a sign-in window for a further account (kept in its own folder, `~/.claude-2`…); Rivendell never sees your
  password. The choice is kept for this computer only.
- **Layout:** the chat side. **This device is the whole app / the board only** (step 12).
- **Library:** where this computer keeps your library and your course materials (steps 3 and 13).
- **Other devices:** connect a tablet or laptop, and see or remove the ones you connected (step 12).

### 12. A tablet as the board

Read and talk on the PC, write with a pen on a tablet (any tablet or 2-in-1 with a browser).

1. Set up remote access once, about 15 min:
   - install [Tailscale](https://tailscale.com) on the PC and on the tablet, with the same account;
   - on the PC, run `tailscale serve --bg http://127.0.0.1:4646`.

   Step by step, with troubleshooting: [docs/remote-access.md](docs/remote-access.md).
2. On the PC: **⚙ Settings → Connect a device**. On the tablet, scan the QR code (or open the address with `/pair`
   and type the code) and press **Connect**.
3. On the tablet, open your Rivendell address with `?board` at the end (e.g. `https://your-pc.tail1234.ts.net/?board`),
   or choose **Use it as the board only** in its Settings.
4. Now:
   - **the tablet** is the board. On one side the tutor steps in when it has something to say: a panel with its
     message, the task and the flashcards, with **Check / Hint / My space / Next** at its foot. **‹ ›** go back
     through everything the tutor said, so nothing is skipped before you read it, and **Ask** sends a question from
     the tablet. The panel moves the board aside, goes away when you start writing with the pen, and comes back from
     the **Tutor** tab (lit up when there is something new). So you can do the whole lesson on the tablet. **⛶** next to ⚙ puts the board on
     the whole screen;
   - **the PC** shows the chat, the plan, the task card and a live copy of the board.
5. Close the page on the tablet, and the board comes back to the PC with everything you wrote. If the tablet's
   connection drops for a moment, it picks up again by itself, with nothing lost.
6. To get rid of the browser's address bar and tabs on the tablet: in Chrome, **⋮ → Cast, save and share → Install
   page as app** (or the install icon in the address bar). Rivendell then opens in its own window; with **Use it as
   the board only** set in its Settings, it opens straight as the board.

### 13. Two computers, one library

Study at home on the PC and elsewhere on a laptop, with the same courses, lessons and Ent. Rivendell runs on both; the
library lives in **Google Drive** (or any folder that syncs).

1. Install Rivendell on both computers, in an ordinary folder such as `C:\Users\you\Projects\rivendell`. Not in Google
   Drive: the app has thousands of files that must not sync.
2. On the first computer: **⚙ Settings → Library → Library folder**, enter an empty folder in Google Drive (e.g.
   `G:\My Drive\Rivendell`) and press **Use this folder**. Your library is copied there; the old folder stays as a
   backup.
3. On the second computer, enter **the same folder** and press **Use this folder**. It says *Using the library in that
   folder*. If it says *copied*, the path is wrong.
4. On both, set the **Course materials folder** to the same Google Drive folder.

Switching computers:

- **Hand over** (for example, you're leaving and taking the laptop):
  1. press **⇢** in the top bar of the computer you're on: the lesson is saved and let go;
  2. on the other computer's Home, **↩ … was handed over** appears with **Continue here**, usually within seconds
     (*Syncing from Google Drive…* until then);
  3. press **Continue here**: the board, chat and plan are all there.
- **Open it live** (the other computer stays on): Home shows **📡 … is open on PC**. With remote access set up on
  that computer, **Open it here** opens the same lesson, live.

One lesson is never open on both computers at once: Rivendell tells you where it is open. Tablets you connected stay
with their own computer.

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
- While you work on a task, a helper session can prepare the next explanation so **Next** shows it at once. It is a
  second Claude Code session for every task and about doubles a lesson's Claude usage, so it is off; turn it on with
  `RIVENDELL_PREFETCH=1`.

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

## License

[MIT](LICENSE). Use it, change it for your own courses, share it. Issues and pull requests are welcome.
