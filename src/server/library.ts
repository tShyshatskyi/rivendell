// The on-disk library: <root>/courses/<slug>/ is a course workspace and the agent's cwd.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { writeFileAtomic } from "./fsjson";
import path from "node:path";
import { createHash } from "node:crypto";
import { loadSystemPrompt } from "./tutor/messages";
import { currentLibrary, deviceDir } from "./place";

/** The library: RIVENDELL_HOME, else the folder chosen on this computer (Settings), else ~/Rivendell. */
export const libraryRoot = currentLibrary;
export { deviceDir };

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
  // rewritten only when it changed, so two computers starting lessons don't keep re-uploading it to Drive
  for (const f of ["AGENTS.md", "GEMINI.md"]) {
    const file = path.join(dir, f);
    if (!existsSync(file) || readFileSync(file, "utf8") !== instructions) writeFileAtomic(file, instructions);
  }
  return dir;
}
