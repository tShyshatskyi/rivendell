// The tutor's tools for the session plan (main tutor only; the helper that prepares steps doesn't plan).
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { PLAN_KINDS, planText, type PlanStore } from "../plan";

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (text: string): Result => ({ content: [{ type: "text", text }] });
const fail = (text: string): Result => ({ isError: true, content: [{ type: "text", text }] });

export function registerPlanTools(server: McpServer, store: PlanStore): void {
  server.registerTool(
    "plan_set",
    {
      description:
        "Set the session plan the student sees above the chat, in teaching order: one item per idea to explain and a separate item for its practice (never one item that both explains and practises), up to 20 items. Minutes are rough estimates. Call it once you know where the student stands (after your 1-2 opening questions), and again to rebuild it when the lesson runs slower or faster (finished items stay ticked when you keep their titles).",
      inputSchema: {
        items: z
          .array(
            z.object({
              title: z.string().describe("Short, without the kind (it is shown separately), e.g. 'IS curve: where it comes from'"),
              minutes: z.number().describe("Planned minutes for this item"),
              kind: z.enum(PLAN_KINDS as [string, ...string[]]).describe("warmup | explain | practice | review | wrapup"),
            }),
          )
          .min(1)
          .max(20),
      },
    },
    ({ items }) => {
      try {
        return ok(planText(store.set(items as Parameters<PlanStore["set"]>[0])));
      } catch (e) {
        return fail((e as Error).message);
      }
    },
  );

  server.registerTool(
    "plan_done",
    {
      description: "Tick off a finished plan item (its number, from 1), as soon as the student has finished it.",
      inputSchema: { item: z.number().int().min(1) },
    },
    ({ item }) => (store.done(item) && store.plan ? ok(planText(store.plan)) : fail(`There is no item ${item} in the plan.`)),
  );

  server.registerTool(
    "plan_get",
    { description: "Read the session plan with the time used so far.", inputSchema: {} },
    () => ok(store.plan ? planText(store.plan) : "No plan yet. Make one with plan_set."),
  );
}
