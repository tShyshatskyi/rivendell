import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-libapi-"));
const { startServer } = await import("../src/server/index");
const srv = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: null });
afterAll(() => srv.close());

const api = (p: string, init?: RequestInit) => fetch(`${srv.url}${p}`, init);
const post = (p: string, body: unknown, method = "POST") => api(p, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** A browser tab: connects and collects server messages. */
async function tab() {
  const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
  const msgs: { t: string; [k: string]: unknown }[] = [];
  ws.on("message", (d) => msgs.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.once("open", r));
  const waitFor = async (t: string, topic?: string) => {
    for (let i = 0; i < 100; i++) {
      const m = msgs.find((x) => x.t === t && (!topic || x.topic === topic));
      if (m) return m;
      await new Promise((r) => setTimeout(r, 30));
    }
    throw new Error(`no ${t} message`);
  };
  return { ws, msgs, waitFor };
}

describe("library API", () => {
  it("starts empty with zero stats", async () => {
    const lib = await (await api("/api/library")).json();
    expect(lib.courses).toEqual([]);
    expect(lib.stats).toMatchObject({ streak: 0, lessonsThisWeek: 0, correctShare: null });
    expect(lib.active).toBeNull();
  });

  it("creates a course, adds and removes topics", async () => {
    const { slug } = await (await post("/api/library/courses", { title: "Macroeconomics I" })).json();
    expect(slug).toBe("macroeconomics-i");
    const topic = await (await post(`/api/library/courses/${slug}/topics`, { title: "IS-LM" })).json();
    expect((await (await api(`/api/library/courses/${slug}`)).json()).topics.map((t: { title: string }) => t.title)).toEqual(["IS-LM"]);
    expect((await api(`/api/library/courses/${slug}/topics/${topic.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await post("/api/library/courses", { title: "  " })).status).toBe(400);
  });

  it("records a lesson started from a course, saves its board, and shows it as a practice", async () => {
    const t = await tab();
    t.ws.send(JSON.stringify({ t: "start", topic: "Phillips curve", courseSlug: "macroeconomics-i" }));
    const lesson = (await t.waitFor("lesson", "Phillips curve")) as unknown as { course: string; sessionId: string; courseTitle: string };
    expect(lesson).toMatchObject({ course: "macroeconomics-i", courseTitle: "Macroeconomics I" });

    const scene = JSON.stringify({ elements: [{ id: "a", type: "freedraw" }], files: {} });
    expect((await api(`/api/lesson/board?session=${lesson.sessionId}`, { method: "PUT", body: scene })).status).toBe(200);
    expect((await api(`/api/lesson/board?session=old-one`, { method: "PUT", body: scene })).status).toBe(409);
    t.ws.send(JSON.stringify({ t: "user", text: "hello" }));
    await new Promise((r) => setTimeout(r, 1300)); // the recorder writes within a second

    const course = await (await api("/api/library/courses/macroeconomics-i")).json();
    expect(course.topics.map((x: { title: string }) => x.title)).toContain("Phillips curve");
    expect(course.sessions[0]).toMatchObject({ id: lesson.sessionId, topic: "Phillips curve", hasBoard: true });
    const practice = await (await api(`/api/library/courses/macroeconomics-i/sessions/${lesson.sessionId}`)).json();
    expect(practice.board.elements[0].id).toBe("a");
    expect(practice.chat.some((e: { text?: string }) => e.text === "hello")).toBe(true);

    const lib = await (await api("/api/library")).json();
    expect(lib.active).toEqual({ course: "macroeconomics-i", topic: "Phillips curve" });
    expect(lib.stats.lessonsThisWeek).toBe(1);
    t.ws.close();
  });

  it("puts a lesson typed at the top into Quick lessons", async () => {
    const t = await tab();
    t.ws.send(JSON.stringify({ t: "start", topic: "Elasticity" }));
    expect(await t.waitFor("lesson", "Elasticity")).toMatchObject({ course: "quick-lessons", courseTitle: "Quick lessons" });
    t.ws.close();
  });

  it("refuses a board from a tab that isn't in control", async () => {
    const a = await tab();
    a.ws.send(JSON.stringify({ t: "start", topic: "Inflation", courseSlug: "macroeconomics-i" }));
    const lesson = (await a.waitFor("lesson", "Inflation")) as unknown as { sessionId: string };
    a.ws.close();
    await new Promise((r) => setTimeout(r, 100));
    const res = await api(`/api/lesson/board?session=${lesson.sessionId}`, { method: "PUT", body: "{}" });
    expect(res.status).toBe(409);
  });

  it("answers 404 for unknown or tricky course and practice paths", async () => {
    expect((await api("/api/library/courses/nope")).status).toBe(404);
    expect((await api("/api/library/courses/macroeconomics-i/sessions/..%2F..%2Fx")).status).toBe(404);
  });
});

describe("the board of the previous lesson", () => {
  it("can still be saved just after the next lesson starts", async () => {
    const t = await tab();
    t.ws.send(JSON.stringify({ t: "start", topic: "Money supply", courseSlug: "macroeconomics-i" }));
    const first = (await t.waitFor("lesson", "Money supply")) as unknown as { sessionId: string };
    t.ws.send(JSON.stringify({ t: "start", topic: "Interest rates", courseSlug: "macroeconomics-i" }));
    await t.waitFor("lesson", "Interest rates");
    const res = await api(`/api/lesson/board?session=${first.sessionId}`, { method: "PUT", body: JSON.stringify({ elements: [], files: {} }) });
    expect(res.status).toBe(200);
    t.ws.close();
  });
});

describe("managing courses over HTTP", () => {
  it("renames, reorders and deletes courses; won't delete the running lesson's course", async () => {
    const { slug } = await (await post("/api/library/courses", { title: "Stats" })).json();
    expect((await post(`/api/library/courses/${slug}`, { title: "Statistics II" }, "PATCH")).status).toBe(200);
    expect((await (await api(`/api/library/courses/${slug}`)).json()).title).toBe("Statistics II");
    const t = await (await post(`/api/library/courses/${slug}/topics`, { title: "t-test" })).json();
    expect((await post(`/api/library/courses/${slug}/topics/${t.id}`, { title: "Two-sample t-test" }, "PATCH")).status).toBe(200);

    expect((await post("/api/library/order", { slugs: ["macroeconomics-i", slug] }, "PUT")).status).toBe(204);
    const order = (await (await api("/api/library")).json()).courses.map((c: { slug: string }) => c.slug);
    expect(order.indexOf("macroeconomics-i")).toBeLessThan(order.indexOf(slug));

    // the last lesson started in these tests belongs to macroeconomics-i
    expect((await api("/api/library/courses/macroeconomics-i", { method: "DELETE" })).status).toBe(409);
    expect((await api(`/api/library/courses/${slug}`, { method: "DELETE" })).status).toBe(204);
    expect((await api(`/api/library/courses/${slug}`)).status).toBe(404);
  });
});

describe("restoring a deleted course", () => {
  it("shows it in the trash and brings it back", async () => {
    const { slug } = await (await post("/api/library/courses", { title: "Ethics" })).json();
    await api(`/api/library/courses/${slug}`, { method: "DELETE" });
    const lib = await (await api("/api/library")).json();
    const item = lib.trash.find((x: { slug: string }) => x.slug === slug);
    expect(item.title).toBe("Ethics");
    const back = await (await post(`/api/library/trash/${item.id}/restore`, {})).json();
    expect(back.slug).toBe(slug);
    expect((await api(`/api/library/courses/${slug}`)).status).toBe(200);
    expect((await post(`/api/library/trash/${item.id}/restore`, {})).status).toBe(404);
  });
});

describe("the session plan over the tutor's MCP", () => {
  it("reaches the browser, is saved with the lesson and is cleared by the next lesson", async () => {
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
    const t = await tab();
    t.ws.send(JSON.stringify({ t: "start", topic: "IS-LM, AD-AS", courseSlug: "macroeconomics-i", session: { topics: ["IS-LM", "AD-AS"], depth: "standard" } }));
    const lesson = (await t.waitFor("lesson", "IS-LM, AD-AS")) as unknown as { sessionId: string };

    const client = new Client({ name: "t", version: "0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${srv.url}/mcp`)));
    const set = (await client.callTool({
      name: "plan_set",
      arguments: { items: [{ title: "Warm-up", minutes: 5, kind: "warmup" }, { title: "IS-LM", minutes: 40, kind: "explain" }] },
    })) as { content: { text: string }[] };
    expect(set.content[0].text).toContain("Plan (45 min");
    await client.callTool({ name: "plan_done", arguments: { item: 1 } });
    await client.close();

    const plans = () => t.msgs.filter((m) => m.t === "plan").map((m) => m.plan as { items: { done: boolean }[] } | null);
    await new Promise((r) => setTimeout(r, 100));
    expect(plans().at(-1)!.items.map((i) => i.done)).toEqual([true, false]);
    const practice = await (await api(`/api/library/courses/macroeconomics-i/sessions/${lesson.sessionId}`)).json();
    expect(practice.plan.items).toHaveLength(2);

    t.ws.send(JSON.stringify({ t: "start", topic: "Inflation", courseSlug: "macroeconomics-i" }));
    await t.waitFor("lesson", "Inflation");
    await new Promise((r) => setTimeout(r, 50));
    expect(plans().at(-1)).toBeNull();
    t.ws.close();
  });

  it("lists a course's sample tests, and a test lesson does not become a topic", async () => {
    // no materials linked: no Tests section
    expect(await (await api("/api/library/courses/macroeconomics-i/tests")).json()).toEqual({ linked: false, items: [] });

    const root = mkdtempSync(path.join(tmpdir(), "rv-tests-"));
    const dir = path.join(root, "ECON202 Macro", "Exams");
    mkdirSync(dir, { recursive: true });
    for (const f of ["Midterm 2024.pdf", "Midterm 2024 solutions.pdf", "Lecture 3.pdf", "Quiz 2.pdf"]) writeFileSync(path.join(dir, f), "%PDF");
    process.env.RIVENDELL_MATERIALS = root;
    try {
      expect((await post("/api/library/courses/macroeconomics-i", { kseCourse: "ECON202 Macro" }, "PATCH")).status).toBe(200);
      const tests = await (await api("/api/library/courses/macroeconomics-i/tests")).json();
      expect(tests.linked).toBe(true);
      // the answer key and the lecture are not tests
      expect(tests.items.map((x: { path: string; kind: string }) => `${x.path} ${x.kind}`).sort()).toEqual([
        "Exams/Midterm 2024.pdf test",
        "Exams/Quiz 2.pdf practice",
      ]);

      const t = await tab();
      t.ws.send(JSON.stringify({ t: "start", topic: "Test: Midterm 2024", courseSlug: "macroeconomics-i", test: "Exams/Midterm 2024.pdf" }));
      await t.waitFor("lesson", "Test: Midterm 2024");
      const course = await (await api("/api/library/courses/macroeconomics-i")).json();
      expect(course.topics.map((x: { title: string }) => x.title)).not.toContain("Test: Midterm 2024");
      t.ws.close();
    } finally {
      delete process.env.RIVENDELL_MATERIALS;
    }
  });
});
