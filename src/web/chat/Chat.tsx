// Chat with the tutor plus the lesson controls.
import { TextSizeControl } from "../textSize";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AgentStatus, ChatEvent, LessonAction } from "../../shared/protocol";

export type ChatItem =
  | { kind: "agent"; id: string; text: string }
  | { kind: "user"; text: string }
  | { kind: "tool"; id: string; title: string; status: string }
  | { kind: "error"; text: string; switchTo?: { id: string; label: string }; info?: boolean }
  | { kind: "quick"; verdict: "correct" | "incorrect"; text: string };

/** Fold a stream of chat events into display items (text chunks append, tool updates replace). */
export function reduceChat(items: ChatItem[], e: ChatEvent): ChatItem[] {
  switch (e.kind) {
    case "agent_text": {
      const last = items[items.length - 1];
      if (last?.kind === "agent" && last.id === e.id) return [...items.slice(0, -1), { ...last, text: last.text + e.text }];
      return [...items, { kind: "agent", id: e.id, text: e.text }];
    }
    case "tool": {
      const i = items.findIndex((it) => it.kind === "tool" && it.id === e.id);
      if (i >= 0) {
        const old = items[i] as Extract<ChatItem, { kind: "tool" }>;
        const next = [...items];
        next[i] = { ...old, title: e.title || old.title, status: e.status || old.status };
        return next;
      }
      return [...items, { kind: "tool", id: e.id, title: e.title, status: e.status }];
    }
    case "user":
      return [...items, { kind: "user", text: e.text }];
    case "error":
      return [...items, { kind: "error", text: e.text, ...(e.switchTo ? { switchTo: e.switchTo } : {}), ...(e.info ? { info: true } : {}) }];
    case "quick":
      return [...items, { kind: "quick", verdict: e.verdict, text: e.text }];
  }
}

const TOOL_LABEL: Record<string, string> = {
  task_part_done: "ticking off a part",
  ask_choice: "asking a quick question",
  board_new_frame: "opening a frame",
  board_text: "writing",
  board_plot: "drawing a graph",
  board_math: "writing a formula",
  board_shapes: "drawing a diagram",
  board_mermaid: "drawing a diagram",
  board_snapshot: "looking at your work",
  board_annotate: "marking your work",
  board_mark: "marking your work",
  board_table: "drawing a table",
  board_clear: "clearing",
  board_slide: "showing a slide",
  materials_list: "looking through course materials",
  materials_read: "reading the slides",
  plan_set: "planning the session",
  plan_done: "ticking off the plan",
  plan_get: "checking the plan",
  cards_add: "making flashcards",
  Read: "reading course materials",
};

function toolLabel(title: string): string {
  const key = title.split(" ")[0];
  return TOOL_LABEL[key] ?? (title || "working");
}

/** Minimal formatting: **bold**, `code`, line breaks. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

/** "Switch to … and continue": once pressed, it says so instead of offering it again. */
export function SwitchAccount(props: { to: { id: string; label: string }; onSwitch(id: string): void }) {
  const [done, setDone] = useState(false);
  return done ? (
    <div className="switch-account done">Switching to {props.to.label}…</div>
  ) : (
    <button
      type="button"
      className="primary switch-account"
      onClick={() => {
        setDone(true);
        props.onSwitch(props.to.id);
      }}
    >
      Switch to {props.to.label} and continue
    </button>
  );
}

const CONFIDENCE = [
  { n: 1, label: "Guessing" },
  { n: 2, label: "Unsure" },
  { n: 3, label: "Fairly sure" },
  { n: 4, label: "Certain" },
] as const;

export function Chat(props: {
  items: ChatItem[];
  status: AgentStatus;
  hasTask: boolean;
  answerLabel?: string;
  /** Shown above the messages (the Ent). */
  header?: ReactNode;
  /** answer: the student marked the text as their answer, to be checked. */
  onSend(text: string, answer?: boolean): void;
  /** Open a frame of the student's own to explain their thinking. */
  onMySpace?(): void;
  /** A lesson is running (Check and My space need one). */
  inLesson?: boolean;
  onAction(a: LessonAction, confidence?: 1 | 2 | 3 | 4, answer?: string): void;
  onStop(): void;
  /** Continue the lesson on another Claude account (offered when the account's limit is reached). */
  onSwitchAccount?(id: string): void;
}) {
  const [text, setText] = useState("");
  const [asAnswer, setAsAnswer] = useState(false);
  const [askConfidence, setAskConfidence] = useState(false);
  const [answer, setAnswer] = useState("");
  useEffect(() => setAnswer(""), [props.answerLabel]);
  const listRef = useRef<HTMLDivElement>(null);
  const busy = props.status === "busy" || props.status === "starting";

  // The chat follows the newest text only while the student is at the end. Scrolled up to read, it stays put and
  // offers "↓ New" instead (it used to jump to the end with every piece of the tutor's text).
  const atEnd = useRef(true);
  const [unseen, setUnseen] = useState(false);
  const toEnd = () => {
    const l = listRef.current;
    if (!l) return;
    l.scrollTop = l.scrollHeight;
    atEnd.current = true;
    setUnseen(false);
  };
  const mine = props.items.filter((it) => it.kind === "user").length;
  const sent = useRef(mine);
  useEffect(() => {
    // the student's own message always brings them to the end
    if (mine > sent.current) atEnd.current = true;
    sent.current = mine;
    if (atEnd.current) toEnd();
    else setUnseen(true);
  }, [props.items]); // eslint-disable-line react-hooks/exhaustive-deps
  const onListScroll = () => {
    const l = listRef.current;
    if (!l) return;
    atEnd.current = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
    if (atEnd.current) setUnseen(false);
  };

  // group consecutive tool calls into one line
  type Row = Exclude<ChatItem, { kind: "tool" }> | { kind: "tools"; tools: Extract<ChatItem, { kind: "tool" }>[] };
  const visible: Row[] = [];
  for (const it of props.items) {
    const last = visible[visible.length - 1];
    if (it.kind === "tool") {
      if (last?.kind === "tools") last.tools.push(it);
      else visible.push({ kind: "tools", tools: [it] });
    } else visible.push(it);
  }

  return (
    <div className="chat">
      {props.header}
      <div className="chat-tools">
        <TextSizeControl />
      </div>
      <div className="chat-list" ref={listRef} onScroll={onListScroll}>
        {props.items.length === 0 && (
          <div className="chat-empty">
            {props.inLesson === false
              ? "Start a lesson from Home: a topic of a course, or a quick lesson on anything. The tutor teaches on the board in short steps; you answer by writing on the board with your pen."
              : "The tutor is getting the lesson ready…"}
          </div>
        )}
        {visible.map((it, i) =>
          it.kind === "agent" ? (
            <div key={i} className="msg agent">
              <Rich text={it.text} />
            </div>
          ) : it.kind === "user" ? (
            <div key={i} className="msg user">
              {it.text}
            </div>
          ) : it.kind === "tools" ? (
            <div key={i} className="tool">
              {it.tools.map((t, j) => (
                <span key={t.id} className={t.status === "failed" ? "failed" : ""}>
                  {j > 0 && " · "}
                  {toolLabel(t.title)}
                  {t.status === "failed" ? " (failed)" : t.status === "completed" ? "" : "…"}
                </span>
              ))}
            </div>
          ) : it.kind === "quick" ? (
            <div key={i} className={`quick ${it.verdict}`}>
              {it.text}
            </div>
          ) : (
            <div key={i} className={it.info ? "msg info" : "msg error"}>
              {it.text}
              {it.switchTo && props.onSwitchAccount && (
                <SwitchAccount to={it.switchTo} onSwitch={props.onSwitchAccount} />
              )}
            </div>
          ),
        )}
        {busy && <div className="thinking">Tutor is thinking…</div>}
      </div>
      {unseen && (
        <button type="button" className="chat-new" onClick={toEnd} title="Go to the newest message">
          ↓ New
        </button>
      )}

      {props.answerLabel && props.hasTask && (
        <div className="answer-box">
          <label>{props.answerLabel}</label>
          <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="final answer (optional)" />
        </div>
      )}
      {askConfidence ? (
        <div className="actions confidence">
          <span>How sure are you?</span>
          {CONFIDENCE.map((c) => (
            <button
              key={c.n}
              onClick={() => {
                setAskConfidence(false);
                props.onAction("check", c.n, answer.trim() || undefined);
              }}
            >
              {c.label}
            </button>
          ))}
          <button className="ghost" onClick={() => setAskConfidence(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="actions">
          <div className="actions-main">
            <button
              className="primary"
              disabled={busy || props.inLesson === false}
              onClick={() => setAskConfidence(true)}
              title={props.hasTask ? "Ask the tutor to check your work on the task" : "Ask the tutor to check what you wrote on the board since the last check (or your last answer in the chat)"}
            >
              Check
            </button>
            <button disabled={busy} onClick={() => props.onAction("hint")}>
              Hint
            </button>
            <button disabled={busy} onClick={() => props.onAction("next")}>
              Next
            </button>
            {busy && (
              <button className="ghost" onClick={props.onStop}>
                Stop
              </button>
            )}
          </div>
          <div className="actions-more">
            {props.onMySpace && (
              <button className="ghost" disabled={props.inLesson === false} onClick={props.onMySpace} title="Open an empty frame of your own to explain your thinking, then press Check">
                My space
              </button>
            )}
            <button className="ghost" disabled={busy} onClick={() => props.onAction("rephrase")}>
              Explain differently
            </button>
            <button className="ghost" disabled={busy} onClick={() => props.onAction("disagree")}>
              I disagree
            </button>
          </div>
        </div>
      )}

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          props.onSend(text, asAnswer);
          setText("");
          setAsAnswer(false);
        }}
      >
        <textarea
          value={text}
          placeholder={asAnswer ? "Your answer — the tutor checks it like work on the board…" : "Ask or answer in English or Ukrainian…"}
          className={asAnswer ? "as-answer" : undefined}
          rows={2}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              (e.currentTarget.form as HTMLFormElement).requestSubmit();
            }
          }}
        />
        <div className="composer-side">
          <button
            type="button"
            className={asAnswer ? "answer-toggle on" : "answer-toggle"}
            aria-pressed={asAnswer}
            onClick={() => setAsAnswer((a) => !a)}
            title="Mark this message as your answer: the tutor checks it and gives a verdict"
          >
            {asAnswer ? "✓ As answer" : "As answer"}
          </button>
          <button type="submit" className="primary">
            {asAnswer ? "Check" : "Send"}
          </button>
        </div>
      </form>
    </div>
  );
}
