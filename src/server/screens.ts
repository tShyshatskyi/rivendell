// Which connected screen does what: one screen is the whole app; with a board device (a tablet with a pen) the PC
// becomes the desk (chat, task, a read-only mirror) and the tablet edits the board.
export type ScreenRole = "full" | "desk" | "board";

export class Screens<C> {
  /** The PC-side screen: full on its own, the desk when a board is there. */
  private main: C | null = null;
  /** The board device. */
  private pad: C | null = null;

  constructor(private on: { role(c: C, r: ScreenRole): void; kick(c: C, by: string): void }) {}

  join(c: C, asBoard: boolean, by: string): void {
    if (asBoard) {
      const hadBoard = this.pad !== null;
      if (this.pad !== null) this.on.kick(this.pad, by);
      this.pad = c;
      if (this.main !== null && !hadBoard) this.on.role(this.main, "desk");
      this.on.role(c, "board");
    } else {
      if (this.main !== null) this.on.kick(this.main, by);
      this.main = c;
      this.on.role(c, this.pad !== null ? "desk" : "full");
    }
  }

  leave(c: C): void {
    if (c === this.pad) {
      this.pad = null;
      if (this.main !== null) this.on.role(this.main, "full");
    } else if (c === this.main) {
      this.main = null;
    }
  }

  /** The screen that edits the board: the tutor's drawings go there, snapshots come from there. */
  holder(): C | null {
    return this.pad ?? this.main;
  }

  /** The screen that only mirrors the board. */
  desk(): C | null {
    return this.pad !== null ? this.main : null;
  }

  all(): C[] {
    return [this.main, this.pad].filter((c): c is C => c !== null);
  }
}
