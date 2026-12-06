// The border between chat and board: drag (mouse, pen or finger) to resize the chat, double-click to reset.
import { useRef } from "react";
import { CHAT_DEFAULT, clampChatWidth } from "./chatWidth";

export function ChatResizer({ side, width, onChange, onDone }: { side: "left" | "right"; width: number; onChange(w: number): void; onDone(w: number): void }) {
  const drag = useRef<{ x: number; w: number; last: number } | null>(null);
  const set = (w: number) => {
    const c = clampChatWidth(w, window.innerWidth);
    onChange(c);
    return c;
  };

  return (
    <div
      className="chat-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="Chat width: drag, or use the arrow keys"
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize the chat · double-click to reset"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: width, last: width };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        d.last = set(side === "left" ? d.w + dx : d.w - dx);
      }}
      onPointerUp={() => {
        if (drag.current) onDone(drag.current.last);
        drag.current = null;
      }}
      onPointerCancel={() => {
        if (drag.current) onDone(drag.current.last);
        drag.current = null;
      }}
      onDoubleClick={() => onDone(set(CHAT_DEFAULT))}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 60 : 20;
        const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
        const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
        if (e.key === grow) onDone(set(width + step));
        else if (e.key === shrink) onDone(set(width - step));
        else return;
        e.preventDefault();
      }}
    />
  );
}
