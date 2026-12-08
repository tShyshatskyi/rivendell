// "Check for new materials": a short-lived agent reads what changed in a course's materials,
// updates the topic list and leaves a summary for the student. One check runs at a time.
import { readFile } from "node:fs/promises";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { coursesDir, readCourse, setClasses } from "./courses";
import { listMaterials, resolveMaterial } from "./materials";
import { diffMaterials, mergeTopics, readSeen, snapshotMaterials, writeSeen, type MaterialsDiff, type ProposedTopic, type Snapshot } from "./materialsWatch";
import { pdfText } from "./pdftext";

/** The agent as the job needs it: run one instruction to the end of its turn. */
export type CuratorAgent = { run(prompt: string): Promise<void>; stop(): void };

export type CheckResult = {
  state: "running" | "done" | "error";
  started: string;
  finished?: string;
  summary?: string;
  added?: string[];
  error?: string;
};

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (text: string): Result => ({ content: [{ type: "text", text }] });
const fail = (e: unknown): Result => ({ isError: true, content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }] });

let cachedPrompt: string | null = null;
export function loadCuratorPrompt(): string {
  cachedPrompt ??= readFileSync(fileURLToPath(new URL("./tutor/curator-prompt.md", import.meta.url)), "utf8");
  return cachedPrompt;
}

const LIST_LIMIT = 60;
const fmt = (items: { path: string; kind: string }[]) =>
  items
    .slice(0, LIST_LIMIT)
    .map((m) => `- ${m.path} [${m.kind}]`)
    .join("\n") + (items.length > LIST_LIMIT ? `\n- …and ${items.length - LIST_LIMIT} more (see materials_list)` : "");

/** The instruction for one check. */
export function curatorPrompt(courseTitle: string, diff: MaterialsDiff, first: boolean, noClasses = false): string {
  const parts = [`Course: "${courseTitle}".`];
  if (first) parts.push(`This is the first check of this course: build the topic list and the classes from the syllabus and the lectures. The course has ${diff.added.length} files:\n${fmt(diff.added)}`);
  else {
    if (noClasses) parts.push("This course has topics but no classes yet: build the classes from the syllabus and every week's materials (materials_list shows them all), with a brief for each class that has already taken place.");
    if (diff.added.length) parts.push(`New files since the last check:\n${fmt(diff.added)}`);
    if (diff.changed.length) parts.push(`Changed files:\n${fmt(diff.changed)}`);
    if (diff.removed.length) parts.push(`Removed files:\n${diff.removed.slice(0, LIST_LIMIT).map((p) => `- ${p}`).join("\n")}`);
  }
  parts.push("Update the topics and the classes (with the briefs of new or changed classes), then call course_finish.");
  return parts.join("\n\n");
}

/** The course agent's tools: read this course's materials, see and set its topics, finish with a summary. */
export function registerCuratorTools(
  server: McpServer,
  ctx: { slug: string; materialsDir: string; onTopics(r: { added: string[] }): void; onFinish(summary: string): void },
): void {
  server.registerTool(
    "materials_list",
    { description: "List the course's material files with their kind.", inputSchema: {} },
    () => ok(listMaterials(ctx.materialsDir).map((m) => `${m.path} [${m.kind}]`).join("\n") || "No materials."),
  );
  server.registerTool(
    "materials_read",
    {
      description: "Read the text of a material: PDF pages or a .md file. For topics a few pages are enough; for a class brief read the lecture slides and the seminar sheet through.",
      inputSchema: { file: z.string(), pages: z.string().optional().describe('e.g. "1-3" (max 15)') },
    },
    async ({ file, pages }) => {
      try {
        const full = resolveMaterial(ctx.materialsDir, file);
        if (file.toLowerCase().endsWith(".pdf")) {
          const r = await pdfText(full, pages ?? "1-3");
          return ok(`${file} (${r.numPages} pages)\n\n${r.text}`);
        }
        const text = await readFile(full, "utf8");
        return ok(text.length > 20000 ? text.slice(0, 20000) + "\n…(truncated)" : text);
      } catch (e) {
        return fail(e);
      }
    },
  );
  server.registerTool(
    "course_topics",
    { description: "The course's current topics, in order, with their notes and sources.", inputSchema: {} },
    () => {
      const c = readCourse(ctx.slug);
      if (!c) return fail("The course is gone.");
      if (!c.topics.length) return ok("No topics yet.");
      return ok(c.topics.map((t, i) => `${i + 1}. ${t.title}${t.note ? ` — ${t.note}` : ""}${t.sources?.length ? `\n   sources: ${t.sources.join("; ")}` : ""}`).join("\n"));
    },
  );
  server.registerTool(
    "course_set_topics",
    {
      description:
        "Set the complete ordered topic list. Keep existing titles exactly to keep the student's history; topics you leave out stay at the end.",
      inputSchema: {
        topics: z
          .array(z.object({ title: z.string(), note: z.string().optional(), sources: z.array(z.string()).optional() }))
          .min(1)
          .max(80),
      },
    },
    ({ topics }) => {
      try {
        const known = new Set(listMaterials(ctx.materialsDir).map((m) => m.path));
        const clean: ProposedTopic[] = topics.map((t) => ({ ...t, sources: t.sources?.filter((s) => known.has(s)) }));
        const r = mergeTopics(ctx.slug, clean);
        ctx.onTopics(r);
        return ok(`Saved. New topics: ${r.added.length ? r.added.join("; ") : "none"}. Kept at the end: ${r.kept.length ? r.kept.join("; ") : "none"}.`);
      } catch (e) {
        return fail(e);
      }
    },
  );
  server.registerTool(
    "course_classes",
    { description: "The course's current classes (syllabus order), with their topics, sources and whether they have a brief.", inputSchema: {} },
    () => {
      const c = readCourse(ctx.slug);
      if (!c) return fail("The course is gone.");
      if (!c.classes?.length) return ok("No classes yet.");
      return ok(
        c.classes
          .map((k, i) => `${i + 1}. ${k.title}${k.when ? ` (${k.when})` : ""}: ${k.summary}\n   topics: ${k.topics.join("; ") || "none"}\n   sources: ${k.sources.join("; ")}${k.readings?.length ? `\n   readings: ${k.readings.join("; ")}` : ""}\n   brief: ${k.brief ? `${k.brief.length} chars` : "none"}`)
          .join("\n"),
      );
    },
  );
  server.registerTool(
    "course_set_classes",
    {
      description:
        "Set the complete list of the syllabus classes, in order. Keep a class's exact title to keep it. A class sent without `brief` keeps the brief it had.",
      inputSchema: {
        classes: z
          .array(
            z.object({
              title: z.string().min(1),
              when: z.string().optional(),
              summary: z.string().min(1),
              topics: z.array(z.string()),
              sources: z.array(z.string()),
              readings: z.array(z.string()).optional(),
              brief: z.string().optional(),
            }),
          )
          .min(1)
          .max(40),
      },
    },
    ({ classes }) => {
      try {
        const known = new Set(listMaterials(ctx.materialsDir).map((m) => m.path));
        const old = new Map((readCourse(ctx.slug)?.classes ?? []).map((k) => [k.title.trim().toLowerCase(), k.brief]));
        const saved = setClasses(
          ctx.slug,
          classes.map((k) => ({
            ...k,
            sources: k.sources.filter((s) => known.has(s)),
            readings: k.readings?.filter((s) => known.has(s)),
            brief: k.brief?.trim() || old.get(k.title.trim().toLowerCase()) || undefined,
          })),
        );
        const noBrief = saved.filter((k) => !k.brief).map((k) => k.title);
        const noTopics = saved.filter((k) => !k.topics.length).map((k) => k.title);
        return ok(
          `Saved ${saved.length} classes.` +
            (noTopics.length ? ` No known topic in: ${noTopics.join("; ")} (use the exact topic titles).` : "") +
            (noBrief.length ? ` Without a brief: ${noBrief.join("; ")}.` : ""),
        );
      } catch (e) {
        return fail(e);
      }
    },
  );
  server.registerTool(
    "course_finish",
    { description: "Finish the check with a 2-5 sentence summary for the student.", inputSchema: { summary: z.string().min(1) } },
    ({ summary }) => {
      ctx.onFinish(summary.trim().slice(0, 1500));
      return ok("Done. You can stop now.");
    },
  );
}

const resultFile = (slug: string) => path.join(coursesDir(), slug, "materials-check.json");
export function readLastCheck(slug: string): CheckResult | null {
  try {
    return JSON.parse(readFileSync(resultFile(slug), "utf8")) as CheckResult;
  } catch {
    return null;
  }
}
function saveCheck(slug: string, r: CheckResult) {
  try {
    const tmp = `${resultFile(slug)}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(r, null, 2));
    renameSync(tmp, resultFile(slug));
  } catch {
    // the result still shows until the server restarts
  }
}

const TIME_LIMIT_MS = 10 * 60_000;
/** Building every class's brief means reading every lecture through. */
const CLASSES_TIME_LIMIT_MS = 30 * 60_000;

/** Runs checks, one at a time. `makeAgent` gets the token its MCP endpoint is served under. */
export class CuratorJobs {
  private running: { slug: string; token: string; agent: CuratorAgent | null; result: CheckResult; finish?: string; added: string[] } | null = null;
  private results = new Map<string, CheckResult>();

  constructor(private makeAgent: (token: string, slug: string, materialsDir: string) => CuratorAgent) {}

  status(slug: string): CheckResult | null {
    if (this.running?.slug === slug) return this.running.result;
    return this.results.get(slug) ?? readLastCheck(slug);
  }

  busyWith(): string | null {
    return this.running?.slug ?? null;
  }

  /** The tools for the MCP endpoint of the running check (null: the token is not the running one). */
  toolsFor(token: string): ((server: McpServer) => void) | null {
    const r = this.running;
    if (!r || r.token !== token) return null;
    return (server) =>
      registerCuratorTools(server, {
        slug: r.slug,
        materialsDir: this.dirs.get(r.slug)!,
        onTopics: (x) => r.added.push(...x.added),
        onFinish: (summary) => (r.finish = summary),
      });
  }

  private dirs = new Map<string, string>();

  /** Starts a check; resolves when it ends. Throws if another check is running. */
  start(slug: string, materialsDir: string, token: string): Promise<CheckResult> {
    if (this.running) throw new Error("busy");
    const course = readCourse(slug);
    if (!course) throw new Error("no such course");
    const snap: Snapshot = snapshotMaterials(materialsDir);
    const seen = readSeen(slug);
    const diff = diffMaterials(seen?.files ?? null, snap);
    const started = new Date().toISOString();
    const run = { slug, token, agent: null as CuratorAgent | null, result: { state: "running", started } as CheckResult, finish: undefined as string | undefined, added: [] as string[] };
    this.running = run;
    this.dirs.set(slug, materialsDir);

    const end = (r: CheckResult) => {
      run.agent?.stop();
      this.running = null;
      this.results.set(slug, r);
      saveCheck(slug, r);
      return r;
    };

    const noClasses = !course.classes?.length;
    if (seen && !noClasses && !diff.added.length && !diff.changed.length && !diff.removed.length) {
      writeSeen(slug, snap);
      return Promise.resolve(end({ state: "done", started, finished: new Date().toISOString(), summary: "Nothing new in the materials since the last check.", added: [] }));
    }

    return (async () => {
      let timer: NodeJS.Timeout | undefined;
      try {
        run.agent = this.makeAgent(token, slug, materialsDir);
        const limit = noClasses ? CLASSES_TIME_LIMIT_MS : TIME_LIMIT_MS;
        const timeout = new Promise<never>((_, rej) => {
          timer = setTimeout(() => rej(new Error(`The check took longer than ${limit / 60_000} minutes and was stopped.`)), limit);
          timer.unref?.();
        });
        await Promise.race([run.agent.run(curatorPrompt(course.title, diff, !seen, noClasses)), timeout]);
        if (!run.finish) throw new Error("The agent stopped before finishing the check. Try again.");
        writeSeen(slug, snap); // only a finished check counts: otherwise the same files come up next time
        return end({ state: "done", started, finished: new Date().toISOString(), summary: run.finish, added: run.added });
      } catch (e) {
        return end({ state: "error", started, finished: new Date().toISOString(), error: e instanceof Error ? e.message : String(e), added: run.added });
      } finally {
        if (timer) clearTimeout(timer);
      }
    })();
  }
}
