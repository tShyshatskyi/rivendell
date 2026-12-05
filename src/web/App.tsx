import { useEffect, useRef, useState } from "react";
import type { AgentStatus, ServerMsg } from "../shared/protocol";
import { connect, type Connection } from "./ws";
import { Board, type BoardHandle } from "./board/Board";
import { Chat, reduceChat, type ChatItem } from "./chat/Chat";

const STATUS_TEXT: Record<AgentStatus, string> = {
  idle: "No lesson yet",
  starting: "Waking the tutor…",
  ready: "Ready",
  busy: "Working",
  error: "Agent error",
};

export function App() {
  const board = useRef<BoardHandle>(null);
  const conn = useRef<Connection | null>(null);
  const [online, setOnline] = useState(false);
  const [status, setStatus] = useState<AgentStatus>("idle");
  const [detail, setDetail] = useState<string | undefined>();
  const [topic, setTopic] = useState("");
  const [activeTopic, setActiveTopic] = useState<string | undefined>();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [taskFrame, setTaskFrame] = useState<string | null>(null);
  const [answerLabel, setAnswerLabel] = useState<string | undefined>();
  const [courses, setCourses] = useState<{ name: string }[]>([]);
  const [course, setCourse] = useState("");

  useEffect(() => {
    fetch("/api/courses")
      .then((r) => r.json())
      .then((list: { name: string }[]) => setCourses(list))
      .catch(() => setCourses([]));
  }, []);

  useEffect(() => {
    const handle = (m: ServerMsg) => {
      switch (m.t) {
        case "status":
          setStatus(m.agent);
          setDetail(m.detail);
          setActiveTopic(m.topic);
          break;
        case "chat":
          setItems((it) => reduceChat(it, m.event));
          break;
        case "task":
          setTaskFrame(m.frameId);
          setAnswerLabel(m.answerLabel);
          break;
        case "reset":
          setItems([]);
          setTaskFrame(null);
          board.current?.reset();
          break;
        case "board":
          board.current
            ?.apply(m.ops)
            .then(() => conn.current?.send({ t: "board_ack", reqId: m.reqId }))
            .catch((e: Error) => conn.current?.send({ t: "board_ack", reqId: m.reqId, error: e.message }));
          break;
        case "snapshot_req":
          board.current
            ?.snapshot(m.frameId)
            .then((png) => conn.current?.send({ t: "snapshot", reqId: m.reqId, pngBase64: png }))
            .catch((e: Error) => conn.current?.send({ t: "snapshot", reqId: m.reqId, error: e.message }));
          break;
      }
    };
    const c = connect(handle, (open) => {
      setOnline(open);
      if (open) {
        // the server replays chat and board on connect
        setItems([]);
        board.current?.reset();
      }
    });
    conn.current = c;
    return () => c.close();
  }, []);

  const start = () => {
    if (!topic.trim()) return;
    conn.current?.send({ t: "start", topic: topic.trim(), course: course || undefined });
    setTopic("");
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>
            🌿
          </span>
          Rivendell
        </div>
        <form
          className="topic"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          {courses.length > 0 && (
            <select value={course} onChange={(e) => setCourse(e.target.value)} title="Link a course to use its slides and seminar answers">
              <option value="">No course materials</option>
              {courses.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={activeTopic ? `Now: ${activeTopic}` : "What do you want to learn?"} />
          <button className="primary" type="submit" disabled={!topic.trim()}>
            Start lesson
          </button>
        </form>
        <div className={`status ${online ? status : "offline"}`} title={detail}>
          <span className="dot" />
          {online ? STATUS_TEXT[status] : "Reconnecting…"}
          {status === "error" && activeTopic && (
            <button className="ghost" onClick={() => conn.current?.send({ t: "restart" })}>
              Restart
            </button>
          )}
        </div>
      </header>
      <main className="main">
        <Chat
          items={items}
          status={status}
          hasTask={taskFrame !== null}
          answerLabel={answerLabel}
          onSend={(text) => conn.current?.send({ t: "user", text })}
          onAction={(action, confidence, answer) => conn.current?.send({ t: "action", action, frameId: taskFrame ?? undefined, confidence, answer })}
          onStop={() => conn.current?.send({ t: "cancel" })}
        />
        <Board ref={board} onTaskFrame={setTaskFrame} />
      </main>
    </div>
  );
}
