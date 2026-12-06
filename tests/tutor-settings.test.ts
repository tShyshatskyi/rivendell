import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_MODEL, isModelId, readTutorSettings, writeTutorSettings } from "../src/server/tutorSettings";

const dir = () => mkdtempSync(path.join(tmpdir(), "rv-tutor-"));

describe("tutor settings", () => {
  it("defaults to Sonnet", () => {
    expect(DEFAULT_MODEL).toBe("sonnet");
    expect(readTutorSettings(dir()).model).toBe("sonnet");
  });

  it("remembers the chosen model and the models Claude Code offered", () => {
    const d = dir();
    writeTutorSettings(d, { model: "opus", knownModels: [{ id: "opus", name: "Opus 5.5" }] });
    expect(readTutorSettings(d)).toEqual({ model: "opus", knownModels: [{ id: "opus", name: "Opus 5.5" }] });
  });

  it("keeps other keys in the file", () => {
    const d = dir();
    writeFileSync(path.join(d, "settings.json"), JSON.stringify({ other: 1 }));
    writeTutorSettings(d, { model: "haiku" });
    expect(JSON.parse(readFileSync(path.join(d, "settings.json"), "utf8"))).toMatchObject({ other: 1, model: "haiku" });
  });

  it("ignores a broken or odd file", () => {
    const d = dir();
    writeFileSync(path.join(d, "settings.json"), "{nope");
    expect(readTutorSettings(d).model).toBe("sonnet");
    writeFileSync(path.join(d, "settings.json"), JSON.stringify({ model: "rm -rf /" }));
    expect(readTutorSettings(d).model).toBe("sonnet");
  });

  it("accepts model ids and aliases only", () => {
    for (const ok of ["sonnet", "opus", "default", "claude-sonnet-5-5", "claude-opus-5-5[1m]", "claude-haiku-4-5-20251001"]) expect(isModelId(ok), ok).toBe(true);
    for (const bad of ["", "a b", "x".repeat(80), "../etc", "sonnet;rm"]) expect(isModelId(bad), bad).toBe(false);
  });
});

describe("tutor model over HTTP", async () => {
  process.env.RIVENDELL_HOME = dir();
  const { startServer } = await import("../src/server/index");
  const srv = await startServer({ port: 0, dev: false, startAgent: false, remoteHost: null });
  afterAll(() => srv.close());

  it("shows the current model and a list to choose from", async () => {
    const r = await (await fetch(`${srv.url}/api/tutor`)).json();
    expect(r.model).toBe("sonnet");
    expect(r.available.map((m: { id: string }) => m.id)).toEqual(expect.arrayContaining(["sonnet", "opus", "haiku"]));
  });

  it("saves a new choice and refuses junk", async () => {
    const post = (model: unknown) => fetch(`${srv.url}/api/tutor`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model }) });
    expect((await post("opus")).status).toBe(200);
    expect((await (await fetch(`${srv.url}/api/tutor`)).json()).model).toBe("opus");
    expect((await post("sonnet; rm")).status).toBe(400);
    expect((await post(42)).status).toBe(400);
  });
});

import { orderModels } from "../src/web/settings/TutorModel";

describe("model list order", () => {
  it("puts Sonnet first and Claude Code's default last", () => {
    const ids = orderModels([
      { id: "default", name: "Default" },
      { id: "claude-opus-5", name: "Opus 5" },
      { id: "opus", name: "Opus 5.5" },
      { id: "sonnet", name: "Sonnet 5.5" },
    ]).map((m) => m.id);
    expect(ids).toEqual(["sonnet", "opus", "claude-opus-5", "default"]);
  });
});
