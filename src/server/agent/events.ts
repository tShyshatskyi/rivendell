// Maps ACP session updates to the chat events the browser shows.
import type { SessionUpdate } from "@agentclientprotocol/sdk";
import type { ChatEvent } from "../../shared/protocol";

const MCP_PREFIX = "mcp__rivendell__";

export function toChatEvents(u: SessionUpdate, turnId: string): ChatEvent[] {
  switch (u.sessionUpdate) {
    case "agent_message_chunk":
      return u.content.type === "text" && u.content.text ? [{ kind: "agent_text", id: turnId, text: u.content.text }] : [];
    case "tool_call":
    case "tool_call_update":
      return [
        {
          kind: "tool",
          id: u.toolCallId,
          title: (u.title ?? "").replace(MCP_PREFIX, ""),
          status: u.status ?? "",
        },
      ];
    default:
      return [];
  }
}
