import { describe, expect, it } from "vitest";
import { needsPairing } from "../src/web/settings/needsPairing";

describe("unpaired device opening the app", () => {
  it("goes to pairing when the server says it isn't paired", () => {
    expect(needsPairing(401)).toBe(true);
  });
  it("stays in the app otherwise", () => {
    expect(needsPairing(200)).toBe(false);
    expect(needsPairing(500)).toBe(false);
    expect(needsPairing(403)).toBe(false);
  });
});
