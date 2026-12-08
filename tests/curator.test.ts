import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { curatorPrompt } from "../src/server/curator";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-cur-"));
const root = mkdtempSync(path.join(tmpdir(), "rv-kse-"));
process.env.RIVENDELL_MATERIALS = root;
const kse = path.join(root, "Macroeconomics KSE");
const put = (rel: string) => {
  mkdirSync(path.dirname(path.join(kse, rel)), { recursive: true });
  writeFileSync(path.join(kse, rel), `# ${rel}\n`);
};
put("Syllabus.md");
put("03 Week 1/Lecture 1 aggregate demand.md");

/** What the fake agent does on its turn; each test sets it. */
let behaviour: (c: Client, prompt: string) => Promise<void> = async () => {};
const prompts: string[] = [];

const { startServer } = await import("../src/server/index");
const srv = await startServer({
  port: 0,
  startAgent: false,
  remoteHost: null,
  curatorAgent: (mcpUrl) => ({
    async run(prompt) {
      prompts.push(prompt);
      const c = new Client({ name: "fake-curator", version: "0" });
      await c.connect(new StreamableHTTPClientTransport(new URL(mcpUrl)));
      try {
        await behaviour(c, prompt);
      } finally {
        await c.close();
      }
    },
    stop() {},
  }),
});
afterAll(() => srv.close());

const api = (p: string, init?: RequestInit) => fetch(`${srv.url}${p}`, init);
const post = (p: string, body: unknown) => api(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const call = (c: Client, name: string, args: Record<string, unknown> = {}) => c.callTool({ name, arguments: args }) as Promise<{ isError?: boolean; content: { text: string }[] }>;

async function waitDone(slug: string) {
  for (let i = 0; i < 100; i++) {
    const s = await (await api(`/api/library/courses/${slug}/materials`)).json();
    if (s.check && s.check.state !== "running") return s;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error("check never finished");
}

describe("checking a course's materials", () => {
  it("first check: the agent reads the files, sets topics with sources and leaves a summary", async () => {
    const { slug } = await (await post("/api/library/courses", { title: "Macro", kseCourse: "Macroeconomics KSE" })).json();
    await post(`/api/library/courses/${slug}/topics`, { title: "My question about money" });
    const before = await (await api(`/api/library/courses/${slug}/materials`)).json();
    expect(before).toMatchObject({ linked: true, found: true, lastChecked: null, pending: { added: 2, firstCheck: true } });

    behaviour = async (c) => {
      expect((await call(c, "materials_list")).content[0].text).toContain("03 Week 1/Lecture 1 aggregate demand.md [lecture]");
      expect((await call(c, "materials_read", { file: "Syllabus.md" })).content[0].text).toContain("# Syllabus.md");
      expect((await call(c, "materials_read", { file: "../../secret" })).isError).toBe(true);
      expect((await call(c, "board_text", { text: "x" })).isError).toBe(true); // no board tools here
      await call(c, "course_set_topics", {
        topics: [{ title: "Aggregate demand", note: "Week 1", sources: ["03 Week 1/Lecture 1 aggregate demand.md", "made/up.pdf"] }],
      });
      const set = await call(c, "course_set_classes", {
        classes: [
          { title: "Week 1: Aggregate demand", when: "Week 1", summary: "AD and its parts", topics: ["aggregate demand", "Not a topic"], sources: ["03 Week 1/Lecture 1 aggregate demand.md", "made/up.pdf"], brief: "Covered: slides 1-9, AD = C + I + G." },
          { title: "Week 2: IS curve", summary: "goods market", topics: [], sources: [] },
        ],
      });
      expect(set.content[0].text).toContain("No known topic in: Week 2: IS curve");
      expect(set.content[0].text).toContain("Without a brief: Week 2: IS curve");
      // sent again without a brief, a class keeps the one it had
      await call(c, "course_set_classes", { classes: [{ title: "Week 1: Aggregate demand", summary: "AD and its parts", topics: ["Aggregate demand"], sources: [] }] });
      expect((await call(c, "course_classes")).content[0].text).toContain("brief: 36 chars");
      await call(c, "course_finish", { summary: "New: syllabus and lecture 1 on aggregate demand. Added the topic Aggregate demand." });
    };
    expect((await post(`/api/library/courses/${slug}/materials`, {})).status).toBe(202);
    const after = await waitDone(slug);
    expect(prompts.at(-1)).toContain("first check");
    expect(after.check).toMatchObject({ state: "done", added: ["Aggregate demand"] });
    expect(after.check.summary).toContain("lecture 1");
    expect(after.pending).toMatchObject({ added: 0, changed: 0, removed: 0, firstCheck: false });
    const course = await (await api(`/api/library/courses/${slug}`)).json();
    expect(course.topics.map((t: { title: string }) => t.title)).toEqual(["Aggregate demand", "My question about money"]);
    expect(course.topics[0].sources).toEqual(["03 Week 1/Lecture 1 aggregate demand.md"]); // invented paths are dropped
    expect(course.classes).toEqual([
      { id: expect.any(String), title: "Week 1: Aggregate demand", summary: "AD and its parts", topics: ["Aggregate demand"], sources: [], brief: "Covered: slides 1-9, AD = C + I + G." },
    ]);
  });

  it("later checks send only what is new; nothing new needs no agent", async () => {
    const slug = "macro";
    const n = prompts.length;
    behaviour = async () => {
      throw new Error("should not run");
    };
    await post(`/api/library/courses/${slug}/materials`, {});
    expect((await waitDone(slug)).check.summary).toContain("Nothing new");
    expect(prompts.length).toBe(n);

    put("04 Week 2/Seminar 2 IS curve.md");
    behaviour = async (c) => {
      await call(c, "course_finish", { summary: "New: seminar 2 on the IS curve." });
    };
    await post(`/api/library/courses/${slug}/materials`, {});
    await waitDone(slug);
    expect(prompts.at(-1)).toContain("New files since the last check:\n- 04 Week 2/Seminar 2 IS curve.md [seminar]");
    expect(prompts.at(-1)).not.toContain("Syllabus.md");
  });

  it("an agent that stops without finishing is an error, and the files come up again next time", async () => {
    put("05 Week 3/Lecture 3.md");
    behaviour = async () => {};
    await post("/api/library/courses/macro/materials", {});
    const s = await waitDone("macro");
    expect(s.check).toMatchObject({ state: "error" });
    expect(s.pending.added).toBe(1);
  });

  it("refuses courses without linked materials", async () => {
    const { slug } = await (await post("/api/library/courses", { title: "Ethics" })).json();
    expect((await post(`/api/library/courses/${slug}/materials`, {})).status).toBe(409);
  });
});

describe("the instruction for a check", () => {
  it("lists changes and caps long lists", () => {
    const many = Array.from({ length: 70 }, (_, i) => ({ path: `f${i}.pdf`, kind: "lecture" }));
    const p = curatorPrompt("Macro", { added: many, changed: [], removed: [] }, true);
    expect(p).toContain("first check");
    expect(p).toContain("…and 10 more");
  });
});

describe("a course with topics but no classes", () => {
  it("offers to build them, and the check asks the agent for them even with no new files", async () => {
    const { slug } = await (await post("/api/library/courses", { title: "Macro 3", kseCourse: "Macroeconomics KSE" })).json();
    behaviour = async (c) => {
      await call(c, "course_set_topics", { topics: [{ title: "IS curve" }] });
      await call(c, "course_finish", { summary: "Topics only." });
    };
    await post(`/api/library/courses/${slug}/materials`, {});
    const s = await waitDone(slug);
    expect(s.pending).toMatchObject({ added: 0, noClasses: true });
    behaviour = async (c) => {
      await call(c, "course_set_classes", { classes: [{ title: "Week 2: IS curve", summary: "goods market", topics: ["IS curve"], sources: [] }] });
      await call(c, "course_finish", { summary: "Built the classes." });
    };
    await post(`/api/library/courses/${slug}/materials`, {});
    expect((await waitDone(slug)).pending.noClasses).toBe(false);
    expect(prompts.at(-1)).toContain("no classes yet");
  });
});

describe("linking materials later", () => {
  it("links a KSE folder to a course that had none", async () => {
    const { slug } = await (await post("/api/library/courses", { title: "Macro 2" })).json();
    const patch = (body: unknown) => api(`/api/library/courses/${slug}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await patch({ kseCourse: "Nope" })).status).toBe(400);
    expect((await patch({ kseCourse: "Macroeconomics KSE" })).status).toBe(200);
    expect((await (await api(`/api/library/courses/${slug}/materials`)).json()).found).toBe(true);
  });
});
