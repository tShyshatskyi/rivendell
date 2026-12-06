// Writing library files safely: through a temp file and a rename, so neither a crash nor Google Drive (which uploads
// files as they change) ever sees half a file.
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

export function writeFileAtomic(file: string, text: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, file);
}

export const writeJsonAtomic = (file: string, data: unknown) => writeFileAtomic(file, typeof data === "string" ? data : JSON.stringify(data, null, 2));
