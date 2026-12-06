import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { startServer } from "../src/server/index";

process.env.RIVENDELL_HOME = mkdtempSync(path.join(tmpdir(), "rv-refresh-"));

describe("open screens learn that the library changed", () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  afterAll(async () => srv?.close());

  it("after a change to the folders or the courses, not after a read or a failed change", async () => {
    srv = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: null });
    const ws = new WebSocket(`${srv.url.replace("http", "ws")}/ws`);
    const got: string[] = [];
    ws.on("message", (d) => got.push(JSON.parse(d.toString()).t));
    await new Promise((r) => ws.once("open", r));
    const changes = () => got.filter((t) => t === "library_changed").length;
    const settle = () => new Promise((r) => setTimeout(r, 150));

    const mat = mkdtempSync(path.join(tmpdir(), "rv-refresh-mat-"));
    mkdirSync(path.join(mat, "Macro"));
    expect((await fetch(`${srv.url}/api/place`, { method: "POST", body: JSON.stringify({ materials: mat }) })).status).toBe(200);
    await settle();
    expect(changes()).toBe(1);

    await fetch(`${srv.url}/api/library`);
    await fetch(`${srv.url}/api/place`, { method: "POST", body: JSON.stringify({ materials: "relative" }) });
    await settle();
    expect(changes()).toBe(1);

    await fetch(`${srv.url}/api/library/courses`, { method: "POST", body: JSON.stringify({ title: "Macro I" }) });
    await settle();
    expect(changes()).toBe(2);
    ws.close();
  });

  it("a course linked to one KSE folder can be linked to another", async () => {
    const mat = mkdtempSync(path.join(tmpdir(), "rv-relink-"));
    mkdirSync(path.join(mat, "Macro"));
    mkdirSync(path.join(mat, "Micro"));
    await fetch(`${srv.url}/api/place`, { method: "POST", body: JSON.stringify({ materials: mat }) });
    const { slug } = (await (await fetch(`${srv.url}/api/library/courses`, { method: "POST", body: JSON.stringify({ title: "Econ", kseCourse: "Macro" }) })).json()) as { slug: string };
    expect((await fetch(`${srv.url}/api/library/courses/${slug}`, { method: "PATCH", body: JSON.stringify({ kseCourse: "Micro" }) })).status).toBeLessThan(400);
    const c = (await (await fetch(`${srv.url}/api/library/courses/${slug}`)).json()) as { kseCourse?: string };
    expect(c.kseCourse).toBe("Micro");
    expect((await fetch(`${srv.url}/api/library/courses/${slug}`, { method: "PATCH", body: JSON.stringify({ kseCourse: "Nope" }) })).status).toBe(400);
  });
});
