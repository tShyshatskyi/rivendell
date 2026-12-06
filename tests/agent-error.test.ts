import { describe, expect, it } from "vitest";
import { agentErrorText } from "../src/server/agent/errors";

describe("agent errors in plain words", () => {
  it("explains too many requests instead of showing an internal error", () => {
    const t = agentErrorText(new Error("Internal error: API Error: Rate limit reached"));
    expect(t).toMatch(/too many requests/i);
    expect(t).not.toMatch(/Internal error/);
  });
  it("explains an overloaded service", () => {
    expect(agentErrorText(new Error("API Error: 529 Overloaded"))).toMatch(/busy/i);
  });
  it("keeps other errors as they are", () => {
    expect(agentErrorText(new Error("spawn claude ENOENT"))).toBe("Agent error: spawn claude ENOENT");
    expect(agentErrorText("boom")).toBe("Agent error: boom");
  });
});

import { retryOnRateLimit } from "../src/server/agent/errors";

describe("retry when Claude says too many requests", () => {
  const limited = () => new Error("Internal error: API Error: Rate limit reached");
  const noWait = async () => {};

  it("tries again after a pause and succeeds", async () => {
    let calls = 0;
    const notes: number[] = [];
    await retryOnRateLimit(
      async (progressed) => {
        if (++calls < 3) throw limited();
        progressed();
      },
      { delaysMs: [15_000, 45_000], wait: noWait, onRetry: (ms) => notes.push(ms) },
    );
    expect(calls).toBe(3);
    expect(notes).toEqual([15_000, 45_000]);
  });

  it("gives up after the last pause and passes the error on", async () => {
    let calls = 0;
    await expect(
      retryOnRateLimit(async () => {
        calls++;
        throw limited();
      }, { delaysMs: [1, 1], wait: noWait, onRetry: () => {} }),
    ).rejects.toThrow(/Rate limit/);
    expect(calls).toBe(3);
  });

  it("never repeats a turn that already did something (no doubled drawings)", async () => {
    let calls = 0;
    await expect(
      retryOnRateLimit(async (progressed) => {
        calls++;
        progressed();
        throw limited();
      }, { delaysMs: [1], wait: noWait, onRetry: () => {} }),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  });

  it("does not retry other errors", async () => {
    let calls = 0;
    await expect(
      retryOnRateLimit(async () => {
        calls++;
        throw new Error("spawn claude ENOENT");
      }, { delaysMs: [1], wait: noWait, onRetry: () => {} }),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  });
});
