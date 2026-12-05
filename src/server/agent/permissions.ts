// Which agent tool calls run without asking. Phase 1: board tools, and reading files inside the
// lesson's own folders (course workspace + linked course materials). Everything else is denied.
import path from "node:path";

const READ_TOOLS = new Set(["Read", "Glob", "Grep"]);

function inside(p: string, roots: string[]): boolean {
  const full = path.resolve(p);
  return roots.some((r) => {
    const root = path.resolve(r);
    const rel = path.relative(root, full);
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
  });
}

export function decidePermission(toolName: string, input?: Record<string, unknown>, roots?: string[]): "allow" | "deny" {
  if (toolName.startsWith("mcp__rivendell__")) return "allow";
  if (!READ_TOOLS.has(toolName)) return "deny";
  if (!roots) return "allow"; // no roots known: the agent's own sandbox decides
  const target = (input?.file_path ?? input?.path) as string | undefined;
  if (toolName === "Read") return typeof target === "string" && inside(target, roots) ? "allow" : "deny";
  // Glob/Grep without a path search the cwd, which is a lesson folder
  return target === undefined || (typeof target === "string" && inside(target, roots)) ? "allow" : "deny";
}
