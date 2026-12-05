// Which agent tool calls run without asking. Phase 1: board tools and reading course files only.
const ALLOWED_BUILTINS = new Set(["Read", "Glob", "Grep"]);

export function decidePermission(toolName: string): "allow" | "deny" {
  if (toolName.startsWith("mcp__rivendell__")) return "allow";
  if (ALLOWED_BUILTINS.has(toolName)) return "allow";
  return "deny";
}
