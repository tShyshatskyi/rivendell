# Ent as the tutor's face + chat side switch — short design

**Intent.** The student talks to the Ent: it is the tutor's face, not a pet in a corner. It must stay small, because
it is decoration next to the real work on the board. Left-handed use needs the chat on either side.

**Approaches considered** (layout of the Ent):
- **A. Strip at the top of the chat column** — chosen. Words come out right under the Ent; never covers the board.
- B. Game-style speech bubble over the board corner — most immersive, but covers the board and long replies don't fit.
- C. Small portrait beside every message — animations too small to read; the Ent becomes an icon.

## Design
- **Ent strip:** ~100 px tall at the top of the chat column: the Ent sprite at 1× (96×96, `image-rendering: pixelated`),
  its name and a status line ("listening" / "thinking…" / "asleep"). Click collapses it to a 32 px head; remembered.
- **Animation state** (from signals the app already has):
  - `think` while the agent is busy (the same signal that starts the wait card);
  - `joy`, played once, on a correct quick check (`quick` ✓) or a tutor reply starting with `✓ Correct`, then back;
  - `sleep` after 5 minutes without student input; any input wakes it (`idle`);
  - `idle` otherwise.
- **Side switch:** a ⇄ button swaps chat and board columns; the choice is remembered (localStorage); the board
  resizes to the new space.
- **Growth (per course):** the stage lives in `<course>/ent.json` (already in the main spec). Missed days make the Ent
  sleep with dimmed lanterns — never wilt. **For now the stage shown is always 5 (adult)**: other stages' art (6
  storyboards) and mastery tracking (later phase) don't exist yet. This change only adds reading/writing the stage
  and choosing the sprite by stage, so growth turns on later without rework.

## Assets
`assets/ent/v5/lk-s5-{idle,think,joy,sleep}.png` (4 frames, 96×96 each) and `lorekeeper.json` (durations), copied into
the web bundle.

## Non-goals
The Ent's voice/persona in the tutor prompt (skipped for now); access from other devices (separate design);
stages other than 5; wilting.

## Left to the builder
Exact strip styling, the status wording, how the sprite player is implemented (CSS steps or canvas).
