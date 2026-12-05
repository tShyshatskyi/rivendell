import { describe, it, expect } from "vitest";
import type { BoardOp } from "../src/shared/protocol";

describe("smoke", () => {
  it("protocol types load", () => {
    const op: BoardOp = { op: "focus", frameId: "f1" };
    expect(op.op).toBe("focus");
  });
});
