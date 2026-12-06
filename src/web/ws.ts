// Typed WebSocket client with automatic reconnect.
import type { ClientMsg, ServerMsg } from "../shared/protocol";

export type Connection = { send(m: ClientMsg): void; close(): void; reconnect(): void };
export type Stopped = { kind: "replaced"; by: string } | { kind: "removed" };

/** 4001: another screen took over; 4003: this device was removed. Reconnecting would fight over the lesson. */
export function shouldRetry(code: number): boolean {
  return code !== 4001 && code !== 4003;
}

export function connect(
  onMessage: (m: ServerMsg) => void,
  onOpenChange: (open: boolean) => void,
  onStopped: (why: Stopped) => void = () => {},
  asBoard = false,
): Connection {
  let ws: WebSocket | null = null;
  let closed = false;
  let retry = 500;
  let replacedBy = "another screen";

  const open = () => {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/ws${asBoard ? "?role=board" : ""}`);
    ws.onopen = () => {
      retry = 500;
      onOpenChange(true);
    };
    ws.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data as string) as ServerMsg;
        if (m.t === "replaced") replacedBy = m.by;
        else onMessage(m);
      } catch (err) {
        console.error("bad message", err);
      }
    };
    ws.onclose = (e) => {
      onOpenChange(false);
      if (closed) return;
      if (!shouldRetry(e.code)) {
        onStopped(e.code === 4001 ? { kind: "replaced", by: replacedBy } : { kind: "removed" });
        return;
      }
      setTimeout(open, (retry = Math.min(retry * 2, 5000)));
    };
  };
  open();
  // for the live checks: drop the connection as a Wi-Fi blip would (it comes back by itself)
  (window as unknown as { __rivendellDrop?: () => void }).__rivendellDrop = () => ws?.close();

  return {
    send(m) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
    },
    close() {
      closed = true;
      ws?.close();
    },
    reconnect() {
      if (ws && ws.readyState !== WebSocket.CLOSED) return;
      retry = 500;
      open();
    },
  };
}
