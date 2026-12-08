import { mostlyOutside, unionBox } from "./board/applyOp";
import { useEffect, useRef, useState } from "react";
import type { Depth, LessonAction, LessonPlan, SessionRequest, AgentStatus, ScreenRole, ServerMsg, TaskCard as Card, Region } from "../shared/protocol";
import { connect, type Connection, type Stopped } from "./ws";
import { Board, type BoardHandle } from "./board/Board";
import { Chat, reduceChat, SwitchAccount, type ChatItem } from "./chat/Chat";
import { WaitCard, type Flashcard } from "./wait/WaitCard";
import { PANEL_W, TutorPanel } from "./board/TutorPanel";
import { EntStrip } from "./ent/EntStrip";
import { entMood, shouldCelebrate } from "./ent/mood";
import { JOY_MS } from "./ent/sprites";
import { readPref, writePref } from "./prefs";
import { ChatResizer } from "./ChatResizer";
import { fullscreenSupported, isFullscreen, onFullscreenChange, toggleFullscreen } from "./fullscreen";
import { clampChatWidth, readChatWidth, writeChatWidth } from "./chatWidth";
import { Settings } from "./settings/Settings";
import { Setup, type SetupInfo } from "./setup/Setup";
import { StartDialog, type StartFlow } from "./library/StartDialog";
import { needsPairing } from "./settings/needsPairing";
import { Home } from "./library/Home";
import { CoursePage } from "./library/CoursePage";
import { Review } from "./library/Review";
import { PlanPanel } from "./plan/PlanPanel";
import { sceneToSave, sceneVersion } from "./board/save";
import { BoardRail } from "./board/BoardRail";
import { TaskCard } from "./task/TaskCard";
import { SlidesPanel } from "./task/SlidesPanel";
import { readDeviceMode, writeDeviceMode, type DeviceMode } from "./device";

type Side = "left" | "right";

const WAIT_DELAY_MS = 3000;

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
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The first-start setup, when this PC hasn't been set up (or when Settings asks to run it again). */
  const [setup, setSetup] = useState<SetupInfo | null>(null);
  const openSetup = (onlyIfNeeded: boolean) =>
    fetch("/api/setup")
      .then((r) => (r.ok ? (r.json() as Promise<SetupInfo>) : null))
      .then((s) => s && (!onlyIfNeeded || s.needed) && setSetup(s))
      .catch(() => {});
  useEffect(() => {
    if (deviceMode !== "board") void openSetup(true);
  }, []);
  const [status, setStatus] = useState<AgentStatus>("idle");
  const [detail, setDetail] = useState<string | undefined>();
  const [activeTopic, setActiveTopic] = useState<string | undefined>();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [taskFrame, setTaskFrame] = useState<string | null>(null);
  /** The current task's work frame, where the student writes its solution. */
  const [workFrame, setWorkFrame] = useState<string | null>(null);
  const [answerLabel, setAnswerLabel] = useState<string | undefined>();
  const [wait, setWait] = useState<{ mode: "guess" | "card"; card: Flashcard | null } | null>(null);
  const waitRef = useRef(wait);
  waitRef.current = wait;

  // the Ent: its stage, what it is doing, and when the student last did something
  const [ent, setEnt] = useState({ stage: 1, awayDays: 0 });
  const [asleepFromAway, setAsleepFromAway] = useState(false);
  const [lastInputAt, setLastInputAt] = useState(() => Date.now());
  const [joyUntil, setJoyUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [entCollapsed, setEntCollapsed] = useState(() => readPref(localStorage, "rivendell.entCollapsed", ["0", "1"] as const, "0") === "1");
  const [barHidden, setBarHidden] = useState(() => readPref(localStorage, "rivendell.barHidden", ["0", "1"] as const, "0") === "1");
  const toggleBar = () =>
    setBarHidden((h) => {
      writePref(localStorage, "rivendell.barHidden", h ? "0" : "1");
      return !h;
    });
  // Ctrl+Shift+F hides and shows the bar, as in Google Docs
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === "KeyF") {
        e.preventDefault();
        toggleBar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const canFullscreen = fullscreenSupported(document);
  const [fullscreen, setFullscreen] = useState(() => isFullscreen(document));
  useEffect(() => onFullscreenChange(document, () => setFullscreen(isFullscreen(document))), []);
  const [chatWidth, setChatWidth] = useState(() => clampChatWidth(readChatWidth(localStorage), window.innerWidth));
  const [chatSide, setChatSide] = useState<Side>(() => readPref(localStorage, "rivendell.chatSide", ["left", "right"] as const, "left"));
  const switchSide = () =>
    setChatSide((s) => {
      const next: Side = s === "left" ? "right" : "left";
      writePref(localStorage, "rivendell.chatSide", next);
      return next;
    });
  const [plan, setPlan] = useState<LessonPlan | null>(null);
  const [planCollapsed, setPlanCollapsed] = useState(() => readPref(localStorage, "rivendell.planCollapsed", ["0", "1"] as const, "0") === "1");
  const togglePlan = () =>
    setPlanCollapsed((c) => {
      writePref(localStorage, "rivendell.planCollapsed", c ? "0" : "1");
      return !c;
    });
  const toggleEnt = () =>
    setEntCollapsed((c) => {
      writePref(localStorage, "rivendell.entCollapsed", c ? "0" : "1");
      return !c;
    });
  const prevStatus = useRef<AgentStatus>("idle");
  const itemsRef = useRef<ChatItem[]>([]);
  itemsRef.current = items;
  useEffect(() => {
    if (shouldCelebrate(prevStatus.current, status, itemsRef.current)) {
      const until = Date.now() + JOY_MS;
      setJoyUntil(until);
      setTimeout(() => setNow(Date.now()), JOY_MS + 20);
    }
    prevStatus.current = status;
    setNow(Date.now());
  }, [status]);
  useEffect(() => {
    const wake = () => {
      setLastInputAt(Date.now());
      setNow(Date.now());
      setAsleepFromAway(false);
    };
    window.addEventListener("pointerdown", wake, true);
    window.addEventListener("keydown", wake, true);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      window.removeEventListener("pointerdown", wake, true);
      window.removeEventListener("keydown", wake, true);
      clearInterval(tick);
    };
  }, []);
  const mood = entMood({ status, joyUntil, lastInputAt, asleepFromAway, now });

  // show a wait activity when the tutor has been busy for a few seconds
  useEffect(() => {
    // a flashcard stays until the student grades or closes it: the tutor's reply doesn't take it away
    if (status !== "busy") return;
    const t = setTimeout(() => {
      if (!waitRef.current) conn.current?.send({ t: "card_next" });
    }, WAIT_DELAY_MS);
    return () => clearTimeout(t);
  }, [status]);
  const [courses, setCourses] = useState<{ name: string }[]>([]);
  // what fills the main area: the lesson, or a library screen laid over it (the lesson keeps running underneath)
  type View = { k: "lesson" } | { k: "home" } | { k: "course"; slug: string } | { k: "review"; slug: string; id: string };
  const [view, setView] = useState<View>({ k: "home" });
  type LessonInfo = Extract<ServerMsg, { t: "lesson" }>;
  const [lessonInfo, setLessonInfo] = useState<LessonInfo | null>(null);
  /** The tutor's panel is open over the tablet's board: keep the frame the student works on clear of it. */
  const [panelOpen, setPanelOpen] = useState(false);
  useEffect(() => {
    if (role === "board") requestAnimationFrame(() => board.current?.reveal(taskFrame));
  }, [panelOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // a lesson starts with the Ent small, leaving room for the chat (a click shows it again)
  const lessonId = lessonInfo?.sessionId;
  useEffect(() => {
    if (lessonId) setEntCollapsed(true);
  }, [lessonId]);
  const lessonRef = useRef<LessonInfo | null>(null);
  // this device: the whole app, or the board next to a PC; the server says what it does right now
  const [deviceMode] = useState<DeviceMode>(() => readDeviceMode(localStorage, location.search));
  const [role, setRole] = useState<ScreenRole>("full");
  const [card, setCard] = useState<Card | null>(null);
  /** The quick question's window, hidden for a moment to look at the board. */
  const [askHidden, setAskHidden] = useState(false);
  const asking = card?.choices && card.picked === undefined ? card : null;
  const [slidesOpen, setSlidesOpen] = useState(false);
  // the tablet's buttons sit on the side of the free hand: right for a left-handed writer (and clear of the pen styles)
  const [railSide, setRailSide] = useState(() => readPref(localStorage, "rivendell.railSide", ["left", "right"] as const, "right"));
  const switchRail = () =>
    setRailSide((s) => {
      const next = s === "left" ? "right" : "left";
      writePref(localStorage, "rivendell.railSide", next);
      return next;
    });
  const roleRef = useRef<ScreenRole>("full");
  const syncTimer = useRef<number | null>(null);
  /** Tell the server what changed on the board (only the screen that edits it). */
  const sendSync = (after?: string) => {
    if (syncTimer.current) window.clearTimeout(syncTimer.current);
    syncTimer.current = null;
    if (roleRef.current === "desk" || !board.current) return;
    const ch = board.current.changes();
    if (!ch.elements.length && !Object.keys(ch.files).length && !after) return;
    conn.current?.send({ t: "sync", elements: ch.elements, files: Object.keys(ch.files).length ? ch.files : undefined, after });
  };
  /** When the last check was asked (ms): a check without a task looks at what was written after it. */
  const lastCheckAt = useRef(0);
  // the app opens on Home; if a lesson is already running when it connects, it opens on that lesson instead
  const userMoved = useRef(false);
  const go = (v: View) => {
    userMoved.current = true;
    setView(v);
  };

  // ---- saving the board of the running lesson: 3 s after the last change, and when leaving the page
  const boardSave = useRef<{ version: string; timer: number | null; pending: unknown }>({ version: "", timer: null, pending: null });
  const flushBoard = (leaving = false) => {
    const st = boardSave.current;
    if (st.timer) window.clearTimeout(st.timer);
    st.timer = null;
    const l = lessonRef.current;
    const p = st.pending;
    st.pending = null;
    if (!l || !p) return;
    const body = JSON.stringify(p);
    // keepalive lets a save finish while the page closes, but only for small bodies
    void fetch(`/api/lesson/board?session=${l.sessionId}`, { method: "PUT", body, keepalive: leaving && body.length < 60_000 }).catch(() => {});
  };
  const onSceneChange = (els: Parameters<typeof sceneVersion>[0], files: Record<string, unknown>) => {
    if (roleRef.current === "desk") return; // the tablet saves and syncs; the desk only shows
    if (!syncTimer.current) syncTimer.current = window.setTimeout(() => sendSync(), 300);
    if (!lessonRef.current) return;
    const v = sceneVersion(els);
    if (v === boardSave.current.version) return;
    boardSave.current.version = v;
    boardSave.current.pending = sceneToSave(els, files);
    if (!boardSave.current.timer) boardSave.current.timer = window.setTimeout(() => flushBoard(), 3000);
  };
  useEffect(() => {
    const leave = () => flushBoard(true);
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);

  /** Goes up whenever the library may have changed; library screens and the KSE list load again. */
  const [libVersion, setLibVersion] = useState(0);
  const bumpLibrary = () => setLibVersion((v) => v + 1);
  useEffect(() => {
    // back to this window (changes from the other computer arrive through Google Drive), and every 30 s while open
    const onVisible = () => document.visibilityState === "visible" && bumpLibrary();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const t = window.setInterval(onVisible, 30_000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.clearInterval(t);
    };
  }, []);

  useEffect(() => {
    fetch("/api/courses")
      .then((r) => {
        if (needsPairing(r.status)) location.replace("/pair");
        return r.json();
      })
      .then((list: { name: string }[]) => setCourses(list))
      .catch(() => setCourses([]));
  }, [libVersion]);

  useEffect(() => {
    const handle = (m: ServerMsg) => {
      switch (m.t) {
        case "status":
          setStatus(m.agent);
          setDetail(m.detail);
          setActiveTopic(m.topic);
          break;
        case "plan":
          // a fresh plan opens, folded or not, so the student sees what is coming and can untick parts
          if (m.plan && m.plan.revised === 0 && !m.plan.items.some((i) => i.done)) setPlanCollapsed(false);
          setPlan(m.plan);
          break;
        case "lesson":
          lessonRef.current = m;
          setLessonInfo(m);
          if (!userMoved.current) setView({ k: "lesson" });
          break;
        case "library_changed":
          bumpLibrary();
          break;
        case "handed_over":
          lessonRef.current = null;
          setLessonInfo(null);
          setHandedOver(m.topic);
          setView({ k: "home" });
          break;
        case "chat":
          setItems((it) => reduceChat(it, m.event));
          break;
        case "ent":
          setEnt({ stage: m.stage, awayDays: m.awayDays });
          setAsleepFromAway(m.awayDays >= 2);
          break;
        case "card":
          setWait(m.card ? { mode: "card", card: m.card } : null);
          break;
        case "task":
          setTaskFrame(m.frameId);
          setWorkFrame(m.workId ?? null);
          setAnswerLabel(m.answerLabel);
          break;
        case "reset":
          flushBoard(); // the last strokes belong to the lesson that is ending
          boardSave.current.version = "";
          setItems([]);
          setTaskFrame(null);
          setCard(null);
          board.current?.reset();
          break;
        case "role":
          roleRef.current = m.role;
          setRole(m.role);
          break;
        case "mirror":
          board.current?.mirror(m.elements, m.files, !!m.reset);
          break;
        case "follow":
          board.current?.follow(m.frameId);
          break;
        case "task_card":
          setCard(m.card);
          setAskHidden(false);
          break;
        case "board":
          board.current
            ?.apply(m.ops)
            .then(() => {
              conn.current?.send({ t: "board_ack", reqId: m.reqId });
              sendSync(m.reqId); // the server now knows the board includes this batch
            })
            .catch((e: Error) => conn.current?.send({ t: "board_ack", reqId: m.reqId, error: e.message }));
          break;
        case "snapshot_req":
          board.current
            ?.snapshot(m.frameId, m.region)
            .then((s) => conn.current?.send({ t: "snapshot", reqId: m.reqId, pngBase64: s.png, bounds: s.bounds }))
            .catch((e: Error) => conn.current?.send({ t: "snapshot", reqId: m.reqId, error: e.message }));
          break;
      }
    };
    const c = connect(handle, (open) => {
      setOnline(open);
      if (open) {
        setStopped(null);
        // the server replays chat and board on connect
        setItems([]);
        board.current?.reset();
      }
    }, setStopped, deviceMode === "board");
    conn.current = c;
    return () => c.close();
  }, []);

  /** A lesson on any topic, from Home (kept under "Quick lessons", or the KSE course whose materials it uses). */
  const quickStart = (t: string, kse: string | undefined, d: Depth) => {
    conn.current?.send({ t: "start", topic: t, course: kse, depth: d });
    go({ k: "lesson" });
  };
  /** The topic just handed over to the other computer, shown on Home. */
  const [handedOver, setHandedOver] = useState<string | null>(null);
  const handOver = () => {
    flushBoard();
    // a moment for the board save to reach the server before the lesson lets go
    window.setTimeout(() => conn.current?.send({ t: "hand_over" }), 400);
  };
  const continuePractice = (slug: string, id: string) => {
    setHandedOver(null);
    if (lessonInfo?.sessionId !== id) conn.current?.send({ t: "resume", course: slug, sessionId: id });
    go({ k: "lesson" });
  };
  const startInCourse = (slug: string, t: string, session?: SessionRequest, d?: Depth) => {
    conn.current?.send({ t: "start", topic: t, courseSlug: slug, session, depth: d ?? session?.depth });
    go({ k: "lesson" });
  };

  /** The window every lesson starts with: the depth, then the tutor's plan to untick parts of, then Start. */
  const [startFlow, setStartFlow] = useState<StartFlow | null>(null);
  const launch = useRef<((d: Depth) => void) | null>(null);
  const askStart = (title: string, start: (d: Depth) => void) => {
    launch.current = start;
    setStartFlow({ stage: "depth", title });
  };

  const doAction = (action: LessonAction, confidence?: 1 | 2 | 3 | 4, answer?: string) => {
    setWait(null);
    // the tutor looks at the task frame, or at what was written on the board since the last check when there is no
    // task frame or the new writing is mostly elsewhere (answers written under the tutor's questions, say)
    let frameId = taskFrame ?? undefined;
    let region: Region | undefined;
    if (action === "check") {
      const work = board.current?.workRegion(lastCheckAt.current) ?? null;
      // the task with its work frame beside it
      const box = taskFrame ? unionBox(board.current?.frameBox(taskFrame) ?? null, workFrame ? (board.current?.frameBox(workFrame) ?? null) : null) : null;
      if (!taskFrame) region = work ?? undefined;
      else if (work && box && mostlyOutside(work, box)) {
        region = work;
        frameId = undefined;
      }
      lastCheckAt.current = Date.now();
    }
    conn.current?.send({ t: "action", action, frameId, confidence, answer, region });
  };
  const switchDevice = (m: DeviceMode) => {
    writeDeviceMode(localStorage, m);
    location.href = location.pathname; // reconnect in the new role (and drop a ?board from the address)
  };

  // the account's limit was reached: the tablet offers the other account too (the chat does on the PC)
  const lastItem = items[items.length - 1];
  const limitNode =
    lastItem?.kind === "error" && lastItem.switchTo ? (
      <div className="msg error">
        {lastItem.text}
        <SwitchAccount to={lastItem.switchTo} onSwitch={(id) => conn.current?.send({ t: "switch_account", id })} />
      </div>
    ) : null;
  const waitNode =
            wait && (
              <WaitCard
                mode={wait.mode}
                card={wait.card}
                busy={status === "busy"}
                onGuess={(text) => {
                  conn.current?.send({ t: "guess", text });
                  setWait(null);
                  if (status === "busy") conn.current?.send({ t: "card_next" });
                }}
                onGrade={(id, grade) => {
                  conn.current?.send({ t: "card_grade", id, grade });
                  setWait(null);
                  if (status === "busy") conn.current?.send({ t: "card_next" });
                }}
                onClose={() => setWait(null)}
              />
            );
  const panelExtra =
    limitNode || waitNode ? (
      <>
        {limitNode}
        {waitNode}
      </>
    ) : null;

  return (
    <div className={`app${barHidden ? " bar-hidden" : ""}${role === "board" ? " role-board" : ""}${role === "desk" ? " role-desk" : ""}`}>
      {barHidden && role !== "board" && (
        // the way back, on every screen, the way Google Docs does it: a small chevron in the top right corner
        <button type="button" className="bar-show" onClick={toggleBar} title="Show the bar (Ctrl+Shift+F)" aria-label="Show the bar">
          <Chevron down />
        </button>
      )}
      <header className="topbar">
        <button type="button" className="brand" onClick={() => go({ k: "home" })} title="Home: your courses and progress">
          <span className="logo" aria-hidden>
            🌿
          </span>
          Rivendell
        </button>
        <div className="topbar-where">
          {lessonInfo &&
            (view.k === "lesson" ? (
              <span className="where-now" title={`${lessonInfo.courseTitle} › ${lessonInfo.topic}`}>
                <span className="where-course">{lessonInfo.courseTitle}</span>
                <span className="where-sep" aria-hidden>
                  ›
                </span>
                <span className="where-topic">{lessonInfo.topic}</span>
              </span>
            ) : (
              <button type="button" className="where-back" onClick={() => go({ k: "lesson" })} title="Back to the lesson">
                Back to the lesson: <b>{lessonInfo.topic}</b>
              </button>
            ))}
        </div>
        {lessonInfo && role !== "board" && (
          <button
            className="side-switch"
            type="button"
            onClick={handOver}
            title="Continue this lesson on your other computer (it shows up on its Home once Google Drive has synced)"
            aria-label="Continue on another computer"
          >
            ⇢
          </button>
        )}
        {canFullscreen && (
          <button
            className="side-switch"
            type="button"
            onClick={() => void toggleFullscreen(document)}
            title={fullscreen ? "Leave full screen" : "Full screen: hide the browser"}
            aria-label={fullscreen ? "Leave full screen" : "Full screen"}
            aria-pressed={fullscreen}
          >
            {fullscreen ? "⤡" : "⛶"}
          </button>
        )}
        <button className="side-switch" type="button" onClick={() => setSettingsOpen(true)} title="Settings" aria-label="Settings">
          ⚙
        </button>
        <div className={`status ${online ? status : "offline"}`} title={detail}>
          <span className="dot" />
          {online ? STATUS_TEXT[status] : stopped ? "Open elsewhere" : "Reconnecting…"}
          {status === "error" && activeTopic && (
            <button className="ghost" onClick={() => conn.current?.send({ t: "restart" })}>
              Restart
            </button>
          )}
        </div>
        <button type="button" className="bar-hide" onClick={toggleBar} title="Hide the bar for more room (Ctrl+Shift+F)" aria-label="Hide the bar">
          <Chevron />
        </button>
      </header>
      <main className={`main ${chatSide === "right" ? "chat-right" : ""}`} style={{ ["--chat-w" as string]: `${chatWidth}px` }}>
        <Chat
          items={items}
          status={status}
          header={
            <>
              <EntStrip
                mood={mood}
                stage={ent.stage}
                awayDays={ent.awayDays}
                asleepFromAway={asleepFromAway}
                collapsed={entCollapsed}
                onToggle={toggleEnt}
              />
              {plan && (
                <PlanPanel plan={plan} collapsed={planCollapsed} onToggle={togglePlan} live onSkip={(item, skip) => conn.current?.send({ t: "plan_skip", item, skip })} />
              )}
              {card && !card.choices && <TaskCard card={card} brief={card.frameId !== null} onPick={(index) => conn.current?.send({ t: "choice", index })} />}
            </>
          }
          hasTask={taskFrame !== null}
          answerLabel={answerLabel}
          onSend={(text, answer) => {
            if (answer) {
              lastCheckAt.current = Date.now();
            }
            conn.current?.send({ t: "user", text, answer: answer || undefined });
          }}
          inLesson={!!lessonInfo}
          onMySpace={() => conn.current?.send({ t: "my_space" })}
          onAction={doAction}
          onStop={() => conn.current?.send({ t: "cancel" })}
          onSwitchAccount={(id) => conn.current?.send({ t: "switch_account", id })}
        />
        <ChatResizer side={chatSide} width={chatWidth} onChange={setChatWidth} onDone={(w) => writeChatWidth(localStorage, w)} />
        <Board
          ref={board}
          onTaskFrame={setTaskFrame}
          onSceneChange={onSceneChange}
          readOnly={role === "desk"}
          insets={
            role === "board"
              ? {
                  // the lesson buttons on one side, the tutor's panel (when open) on the other
                  // the lesson buttons and the tutor's panel share one side; the other is free for writing
                  left: railSide === "left" ? (panelOpen ? PANEL_W + 30 : 200) : 70,
                  right: railSide === "right" ? (panelOpen ? PANEL_W + 30 : 200) : 20,
                  top: 100,
                  bottom: 110,
                }
              : { left: 240, top: 90, right: waitNode ? 420 : 20, bottom: 70 } // the pen style panel opens on the left; the recall card floats top right
          }
        >
          {role === "board" && !panelOpen && (
            <BoardRail
              side={railSide}
              onSwitchSide={switchRail}
              busy={status === "busy"}
              inLesson={!!lessonInfo}
              onAction={(a, c) => doAction(a, c)}
              onMySpace={() => conn.current?.send({ t: "my_space" })}
            />
          )}
          {role === "board" && (
            <div className={`board-corner ${railSide}`}>
              {canFullscreen && (
                <button
                  type="button"
                  className="board-settings"
                  onClick={() => void toggleFullscreen(document)}
                  title={fullscreen ? "Leave full screen" : "Full screen: just the board"}
                  aria-label={fullscreen ? "Leave full screen" : "Full screen"}
                  aria-pressed={fullscreen}
                >
                  {fullscreen ? "⤡" : "⛶"}
                </button>
              )}
              <button type="button" className="board-settings" onClick={() => setSettingsOpen(true)} title="Settings" aria-label="Settings">
                ⚙
              </button>
            </div>
          )}
          {role === "desk" && <div className="desk-note">✎ You write on the tablet · this is a live copy</div>}
          {role === "board" && (
            <TutorPanel
              side={railSide}
              items={items}
              busy={status === "busy"}
              mood={mood}
              stage={ent.stage}
              card={card}
              onPick={(index) => conn.current?.send({ t: "choice", index })}
              wait={panelExtra}
              onOpenChange={setPanelOpen}
              onSend={(text) => conn.current?.send({ t: "user", text })}
              footer={
                <BoardRail
                  side={railSide}
                  inline
                  onSwitchSide={switchRail}
                  busy={status === "busy"}
                  inLesson={!!lessonInfo}
                  onAction={(a, c) => doAction(a, c)}
                  onMySpace={() => conn.current?.send({ t: "my_space" })}
                />
              }
            />
          )}
          {role !== "board" &&
            asking &&
            (askHidden ? (
              <button type="button" className="ask-pill" onClick={() => setAskHidden(false)}>
                Quick question waiting – open
              </button>
            ) : (
              // a quick question opens over the board and closes with the answer, instead of taking the chat's room
              <div className="ask-pop" role="dialog" aria-label="Quick question">
                <button type="button" className="ask-hide" onClick={() => setAskHidden(true)} title="Hide it to look at the board" aria-label="Hide">
                  –
                </button>
                <TaskCard card={asking} onPick={(index) => conn.current?.send({ t: "choice", index })} />
              </div>
            ))}
          {role !== "board" && waitNode && (
            // the recall card while the tutor works floats on the board, top right, rather than squeezing the chat
            <div className="board-dock">{waitNode}</div>
          )}
          {role !== "board" && lessonInfo && !slidesOpen && (
            <button type="button" className="slides-open" onClick={() => setSlidesOpen(true)} title="Read the course slides; put a page on the board to write on it">
              📄 Slides
            </button>
          )}
          {role !== "board" && slidesOpen && (
            <SlidesPanel
              toTablet={role === "desk"}
              onClose={() => setSlidesOpen(false)}
              onToBoard={(file, page) => {
                conn.current?.send({ t: "slide_to_board", file, page });
                setSlidesOpen(false);
              }}
            />
          )}
        </Board>
        {view.k !== "lesson" && role !== "board" && (
          <div className="screen">
            {view.k === "home" && (
              <Home
                kseCourses={courses.map((c) => c.name)}
                lessonTopic={lessonInfo ? lessonInfo.topic : null}
                onContinue={() => go({ k: "lesson" })}
                onOpenCourse={(slug) => go({ k: "course", slug })}
                onResume={continuePractice}
                handedOver={handedOver}
                version={libVersion}
                onQuickLesson={(t, kse) => askStart(t, (d) => quickStart(t, kse, d))}
              />
            )}
            {view.k === "course" && (
              <CoursePage
                slug={view.slug}
                kseCourses={courses.map((c) => c.name)}
                onBack={() => go({ k: "home" })}
                onStart={(t) => {
                  const slug = view.slug;
                  askStart(t, (d) => startInCourse(slug, t, undefined, d));
                }}
                onStartSession={(topics) => {
                  const slug = view.slug;
                  const title = topics.join(", ");
                  askStart(title, (d) => startInCourse(slug, title, { topics, depth: d }));
                }}
                onStartClass={(k) => {
                  const slug = view.slug;
                  // a class with no known topic still needs one for the session: its own title
                  const topics = k.topics.length ? k.topics : [k.title];
                  askStart(k.title, (d) => startInCourse(slug, k.title, { topics, depth: d, classId: k.id }));
                }}
                onReview={(id) => go({ k: "review", slug: view.slug, id })}
                onContinue={(id) => continuePractice(view.slug, id)}
                version={libVersion}
              />
            )}
            {view.k === "review" && (
              <Review
                slug={view.slug}
                sessionId={view.id}
                onBack={() => go({ k: "course", slug: view.slug })}
                onPractiseAgain={(t) => {
                  const slug = view.slug;
                  askStart(t, (d) => startInCourse(slug, t, undefined, d));
                }}
                onContinue={() => continuePractice(view.slug, view.id)}
              />
            )}
          </div>
        )}
      </main>
      {settingsOpen && (
        <Settings
          onClose={() => setSettingsOpen(false)}
          chatSide={chatSide}
          onSwitchSide={switchSide}
          deviceMode={deviceMode}
          onDeviceMode={switchDevice}
          onRunSetup={() => {
            setSettingsOpen(false);
            void openSetup(false);
          }}
        />
      )}
      {startFlow && (
        <StartDialog
          flow={startFlow}
          plan={startFlow.stage === "plan" ? plan : null}
          error={startFlow.stage === "plan" && status === "error" ? (detail ?? "The tutor couldn't start.") : null}
          onContinue={(d) => {
            setPlan(null);
            launch.current?.(d);
            setStartFlow({ ...startFlow, stage: "plan", depth: d });
          }}
          onSkip={(item, skip) => conn.current?.send({ t: "plan_skip", item, skip })}
          onGo={() => {
            conn.current?.send({ t: "plan_go" });
            setStartFlow(null);
          }}
          onClose={() => setStartFlow(null)}
        />
      )}
      {setup && (
        <Setup
          info={setup}
          onDone={() => {
            setSetup(null);
            setLibVersion((v) => v + 1);
          }}
        />
      )}
      {stopped && (
        <div className="stopped" role="dialog" aria-modal="true">
          <div className="stopped-card">
            {stopped.kind === "replaced" ? (
              <>
                <p>Rivendell is open on {stopped.by}.</p>
                <button className="primary" onClick={() => conn.current?.reconnect()}>
                  Use here
                </button>
              </>
            ) : (
              <p>This device was removed. Pair it again from Settings on the PC.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** A chevron for hiding (up) and showing (down) the bar. */
function Chevron(props: { down?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d={props.down ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6"} />
    </svg>
  );
}
