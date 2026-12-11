// A plan item's kind once went into the page as a bare class: kind "review" picked up the review screen's
// `.review { position:absolute; inset:0 }`, so its label covered the whole app and every tap hit that plan item.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PlanPanel } from "../src/web/plan/PlanPanel";
import { PLAN_KINDS } from "../src/server/plan";

describe("plan kinds on the page", () => {
  it("every kind's class is prefixed, so none matches a class the rest of the app styles", () => {
    const plan = { minutes: 50, items: PLAN_KINDS.map((kind) => ({ title: `A ${kind} part`, minutes: 10, kind, done: false })) };
    const html = renderToStaticMarkup(createElement(PlanPanel, { plan, collapsed: false, onToggle() {}, onSkip() {} } as never));
    const css = readFileSync("src/web/styles.css", "utf8");
    const styled = new Set([...css.matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]));
    const classes = [...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/));
    for (const kind of PLAN_KINDS) {
      expect(classes).toContain(`plan-kind-${kind}`);
      expect(classes).not.toContain(kind);
    }
    // the classes PlanPanel uses either belong to the plan or are shared on purpose (none is a whole screen)
    const foreign = classes.filter((c) => styled.has(c) && !/^plan|^on$|^off$|^done$|^skip/.test(c));
    expect(foreign.filter((c) => /^(review|screen|home|board|chat)$/.test(c))).toEqual([]);
  });
});
