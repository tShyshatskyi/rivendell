// The on-disk library: <root>/courses/<slug>/ is a course workspace and the agent's cwd.
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { loadSystemPrompt } from "./tutor/messages";

export function libraryRoot(): string {
  return process.env.RIVENDELL_HOME ?? path.join(homedir(), "Rivendell");
}

export function slugify(s: string): string {
  const slug = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "topic-" + createHash("sha1").update(s).digest("hex").slice(0, 8);
}

export function ensureCourse(slug: string, title: string): string {
  const dir = path.join(libraryRoot(), "courses", slug);
  mkdirSync(path.join(dir, "materials"), { recursive: true });
  const instructions = `<!-- Rivendell course: ${title}. Generated; edits are overwritten on start. -->\n\n${loadSystemPrompt()}`;
  for (const f of ["AGENTS.md", "GEMINI.md"]) writeFileSync(path.join(dir, f), instructions, "utf8");
  return dir;
}
