# Two screens: the PC is the desk, a tablet is the board

## Why

The student wants to read and talk to the tutor on the PC or laptop (chat, task text, plan, materials) and to write
by hand on a second device used only as the board. The main second device is a Lenovo Yoga 7 2-in-1 folded as a
tablet with its pen, but it must work with any tablet and stylus (Windows, Android, iPad) in a browser.

## Decisions (the user's)

- Two devices at once: the PC shows text first (chat, task), the tablet is the board you write on.
- Any tablet and stylus; the Yoga 7 2-in-1 (Windows, Chrome or Edge, pen) is the reference device.
- The final answer is written on the tablet (no typed answer box needed in two-screen mode).
- Mirror of the board on the PC: left to me. **My call: yes**, read-only, in the PC's board area, following the
  tutor's current frame. Two editors at once would only produce conflicts; the PC is for reading.

## Roles

Each browser connection has a role:

| Role | When | Shows | Edits the board |
|------|------|-------|-----------------|
| full | the only screen (as today) | everything | yes |
| desk | a board device is connected | chat, plan, task, read-only mirror | no |
| board | the device chose "Board only" | the board, a slim rail of buttons, the tutor's last message | yes |

- A device becomes a board by choice, remembered on that device (Settings → "This device: Whole app / Board only",
  or opening the page with `?board`).
- A board joining turns the current full screen into the desk; a second board replaces the first.
- A non-board screen joining replaces the previous desk/full screen (as today), and is the desk if a board is there.
- The board leaving gives the board back to the desk (it becomes full) with nothing lost.

## Board state lives on the server

- The device that edits the board (full or board) sends its changed elements to the server (`sync`), right after
  each tutor batch is applied and a moment after the student's strokes.
- The server keeps the merged scene (newest version of each element wins) and knows which tutor batch it includes.
- A device that takes the board gets the saved scene plus the tutor batches after it (`load` + tail), instead of
  only the tutor's history. This also fixes the old gap: a reconnect no longer loses the student's strokes.
- The desk gets every sync as a `mirror` update, and `follow` when the tutor focuses a frame.
- The tutor's snapshot always comes from the device that edits the board.

## The board device

- The board fills the screen. A rail on the side of the free hand (the side chosen for the chat in Settings) holds
  Check (with the confidence picker), Hint, ✎ My space and Next.
- The tutor's latest message shows as a short banner (two lines, tap to expand), so the student rarely has to look
  up at the PC for short things; long text stays on the PC.
- Pen first: Excalidraw's pen mode (pen draws, fingers pan and zoom, palm ignored) turns on with the first pen
  touch on any device.

## Later stages (not in the first build)

2. Desk task card: the task statement large on the PC, multi-part tasks with the current part, a short verdict on
   the board after each check, the tutor told it has two screens (long text in chat, drawings on the board).
3. Task kinds: calculation, graph (tutor draws empty axes), "explain why" (typed or in My space), choice questions
   on the PC only.
4. Materials: a lecture slide on the PC, "To the board" to write on it on the tablet.

## Left to the builder

The sync throttle, message shapes, the rail's look.
