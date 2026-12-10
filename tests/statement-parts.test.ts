import { describe, it, expect } from "vitest";
import { partsWithStatement, statementWithoutParts } from "../src/server/mcp/tools";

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
  it("keeps the data written in the statement's parts when the parts are only labels", () => {
    const s =
      "(a) Two firms sell an identical good. Market demand: P = 50 − Q, MC1 = MC2 = 10. Find the Nash prices. (b) Now the products are differentiated. Demands: Q1 = 18 − 2P1 + P2 and Q2 = 18 − 2P2 + P1. Find the reaction curves. (c) Why do the firms earn profit in (b) but not in (a)?";
    const shown = partsWithStatement(s, ["Homogeneous Bertrand", "Differentiated Bertrand", "Why profit in (b) but not in (a)"])!;
    expect(shown[0]).toContain("P = 50 − Q");
    expect(shown[0].startsWith("Homogeneous Bertrand: ")).toBe(true);
    expect(shown[1]).toContain("Q1 = 18 − 2P1 + P2");
    expect(shown).toHaveLength(3);
    // parts that already say it all stay as they are
    expect(partsWithStatement("Demand is Q = 10 − P. a) Find P at Q = 4. b) Find the elasticity.", ["Find P at Q = 4.", "Find the elasticity."])).toEqual([
      "Find P at Q = 4.",
      "Find the elasticity.",
    ]);
    // "Part (a)" becomes the question it stands for
    const t = "Fill in the columns, then answer: (a) At which L does diminishing returns begin? (b) At which L is AP_L maximised?";
    expect(partsWithStatement(t, ["Fill in MP_L and AP_L", "Part (a)", "Part (b)"])).toEqual([
      "Fill in MP_L and AP_L",
      "At which L does diminishing returns begin?",
      "At which L is AP_L maximised?",
    ]);
    expect(partsWithStatement("No letters here.", ["x"])).toEqual(["x"]);
  });

  it("a) style too", () => {
    expect(statementWithoutParts("Demand is Q = 10 − P. a) Find P at Q = 4. b) Find the elasticity.", ["P at Q = 4", "elasticity"])).toBe("Demand is Q = 10 − P.");
  });
});
