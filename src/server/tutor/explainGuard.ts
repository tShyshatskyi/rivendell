// Catches a tutor turn that drew a picture (a graph, a table, a slide, a formula) but wrote almost nothing about it
// in chat, and words the one nudge that asks for the explanation. A turn that opened a task frame is left alone: a
// task's short intro ("solve it in Your work, then press Check") is all it needs. It also catches a check of the
// student's work whose reply gave no verdict (the tutor once ticked a right answer green on the board and went straight
// on to the next topic, so the student never read that it was right).
import type { ChatEvent } from "../../shared/protocol";

/** The tools whose result needs words in chat to be an explanation. */
const VISUALS = new Set(["board_plot", "board_table", "board_shapes", "board_slide", "board_mermaid", "board_math"]);
/** Fewer characters than this under a new picture is not an explanation (about two sentences). */
export const MIN_EXPLAIN_CHARS = 200;

export class ExplainGuard {
  private turn = -1;
  private chars = 0;
  private drew: string[] = [];
  private nudgedTurn = -1;
  private text = "";
  private verdictTurn = -1;

  /** This turn is a check of the student's work: its reply must open with a verdict. */
  expectVerdict(turn: number): void {
    this.verdictTurn = turn;
  }

  /** Count what the tutor did in this turn (the hub's turn number, which each student message moves on). */
  see(e: ChatEvent, turn: number): void {
    if (turn !== this.turn) {
      this.turn = turn;
      this.chars = 0;
      this.drew = [];
      this.text = "";
    }
    if (e.kind === "agent_text") {
      this.chars += e.text.trim().length;
      if (this.text.length < 40) this.text += e.text;
    }
    else if (e.kind === "tool" && VISUALS.has(e.title) && !this.drew.includes(e.title)) this.drew.push(e.title);
  }

  /** The nudge to send when the turn just finished drew without explaining; null when it is fine. */
  nudge(turn: number, taskTurn: number): string | null {
    // one nudge per student message: the nudge's own turn is never nudged again
    if (this.nudgedTurn === turn || this.nudgedTurn === turn - 1) return null;
    if (this.verdictTurn === turn && !/^\s*(✓|◐|✗)/.test(turn === this.turn ? this.text : "")) {
      return (
        `[VERDICT] You checked the student's work, but your reply didn't open with the verdict, so the student can't tell how ` +
        `they did. Reply now: start with exactly one of ✓ Correct, ◐ Partly correct or ✗ Not yet, then 1-3 sentences on their ` +
        `work (what is right, which step is wrong and why). Don't apologise or mention this note. If you already began the ` +
        `next step on the board, end with one sentence that it is there; otherwise end with "Press Next" and what comes next.`
      );
    }
    if (turn !== this.turn || !this.drew.length || this.chars >= MIN_EXPLAIN_CHARS) return null;
    if (taskTurn === turn) return null;
    return (
      `[EXPLAIN] Your last reply put a picture on the board (${this.drew.join(", ")}) but said almost nothing about it in chat, ` +
      `so the student sees it with no explanation. Explain it now in chat, in 3-6 plain sentences: what each curve, row or symbol ` +
      `stands for, what it shows (what causes what), and one concrete example with numbers read off it. Don't apologise or ` +
      `mention this note, don't draw anything new, and end as you meant to (the next step, or the question you asked).`
    );
  }

  nudged(turn: number): void {
    this.nudgedTurn = turn;
  }
}
