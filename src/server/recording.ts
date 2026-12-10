// A board hub with no browser: the prep helper draws the next lesson step into it in advance.
import type { BoardOp } from "../shared/protocol";
import { BoardHub } from "./hub";

export type Finish = { chat: string; reference?: string };

export class RecordingHub extends BoardHub {
  readonly ops: BoardOp[] = [];
  taskFrameId: string | undefined;
  finished: Finish | null = null;
  onFinish: (() => void) | null = null;

  constructor(idPrefix: string) {
    super({ idPrefix });
    this.paced = false;
    this.onTask = (id) => {
      this.taskFrameId = id;
    };
  }

  override get connected(): boolean {
    return true;
  }

  override async apply(ops: BoardOp[]): Promise<void> {
    this.ops.push(...ops);
  }

  override async snapshot(): Promise<string> {
    throw new Error("No snapshots while preparing: the student has not seen this step yet.");
  }

  finish(f: Finish): void {
    this.finished = f;
    this.onFinish?.();
  }
}
