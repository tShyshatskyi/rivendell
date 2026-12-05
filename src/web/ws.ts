// Typed WebSocket client with automatic reconnect.
import type { ClientMsg, ServerMsg } from "../shared/protocol";

export type Connection = { send(m: ClientMsg): void; close(): void };

export function connect(onMessage: (m: ServerMsg) => void, onOpenChange: (open: boolean) => void): Connection {
  let ws: WebSocket | null = null;
  let closed = false;
  let retry = 500;

  const open = () => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.onopen = () => {
      retry = 500;
      onOpenChange(true);
    };
    ws.onmessage = (e) => {
      try {
        onMessage(JSON.parse(e.data as string) as ServerMsg);
      } catch (err) {
        console.error("bad message", err);
      }
    };
    ws.onclose = () => {
      onOpenChange(false);
      if (!closed) setTimeout(open, (retry = Math.min(retry * 2, 5000)));
    };
  };
  open();

  return {
    send(m) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
    },
    close() {
      closed = true;
      ws?.close();
    },
  };
}
