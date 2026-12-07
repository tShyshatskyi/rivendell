import { describe, it, expect } from "vitest";
import { statementWithoutParts } from "../src/server/mcp/tools";

describe("a task's parts are shown once", () => {
  it("cuts the parts listed again in the statement", () => {
    const s = "A firm has fixed capital K. The table shows TP. Fill in the MP_L and AP_L columns (round to 1 decimal place), then answer: (a) At which L does diminishing marginal returns begin? (b) At which L is AP_L maximised?";
    expect(statementWithoutParts(s, ["Fill in MP_L and AP_L", "Part (a)", "Part (b)"])).toBe(
      "A firm has fixed capital K. The table shows TP. Fill in the MP_L and AP_L columns (round to 1 decimal place).",
    );
  });
  it("leaves a statement alone when there are no parts, or none listed in it", () => {
    expect(statementWithoutParts("Find (a) and b.", undefined)).toBe("Find (a) and b.");
    expect(statementWithoutParts("Qd = 30 − P, Qs = 2P − 6.", ["Find Pb"])).toBe("Qd = 30 − P, Qs = 2P − 6.");
  });
  it("a) style too", () => {
    expect(statementWithoutParts("Demand is Q = 10 − P. a) Find P at Q = 4. b) Find the elasticity.", ["P at Q = 4", "elasticity"])).toBe("Demand is Q = 10 − P.");
  });
});
