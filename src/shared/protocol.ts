// Messages between the Rivendell server and the browser, and board operations.

/** "space": the student's own frame for explaining their thinking (opened with My space). */
export type FrameKind = "explain" | "task" | "feedback" | "space";

export type BoardOp =
  | { op: "frame"; id: string; kind: FrameKind; title: string; x: number; y: number; w: number; h: number }
  | { op: "elements"; frameId: string; skeleton: unknown[] }
  | { op: "image"; frameId: string; id: string; svg: string; x: number; y: number; w: number; h: number }
  | { op: "mermaid"; frameId: string; code: string; x: number; y: number }
  | { op: "pdf"; frameId: string; id: string; url: string; page: number; x: number; y: number; w: number; h: number }
  | { op: "focus"; frameId: string }
  /** Move everything at or below fromY down by dy (an earlier frame grew). */
  | { op: "shift"; fromY: number; dy: number }
  /** Put a saved scene on the board (continuing a saved practice). */
  | { op: "load"; elements: unknown[]; files: Record<string, unknown> }
  | { op: "clear"; frameId: string };

export type LessonAction = "check" | "hint" | "rephrase" | "disagree" | "next";

export type ChatEvent =
  | { kind: "agent_text"; id: string; text: string }
  | { kind: "tool"; id: string; title: string; status: string }
  | { kind: "user"; text: string }
  | { kind: "error"; text: string }
  | { kind: "quick"; verdict: "correct" | "incorrect"; text: string };

export type AgentStatus = "idle" | "starting" | "ready" | "busy" | "error";

export type Region = { x: number; y: number; w: number; h: number };

/** The session plan the tutor makes at the start of a lesson and keeps up to date. */
export type PlanKind = "warmup" | "explain" | "practice" | "review" | "wrapup";
export type PlanItem = { title: string; minutes: number; kind: PlanKind; done: boolean };
export type LessonPlan = { minutes: number; items: PlanItem[]; started: string; revised: number };
/** What the student chose when planning a session on the course page. */
export type SessionRequest = { topics: string[]; minutes: number };

export type ServerMsg =
  | { t: "board"; reqId: string; ops: BoardOp[] }
  /** frameId "work" with a region: a picture of that part of the board (a free check). */
  | { t: "snapshot_req"; reqId: string; frameId: string; region?: Region }
  | { t: "chat"; event: ChatEvent }
  | { t: "status"; agent: AgentStatus; detail?: string; topic?: string }
  | { t: "reset" }
  | { t: "task"; frameId: string; answerLabel?: string }
  | { t: "card"; card?: { id: string; front: string; back: string } }
  | { t: "ent"; stage: number; awayDays: number }
  /** The running lesson: which course and topic, and the saved session it is recorded in. */
  | { t: "lesson"; course: string; courseTitle: string; topic: string; sessionId: string }
  | { t: "plan"; plan: LessonPlan | null }
  /** Another screen took over; this one is closed with code 4001 right after. */
  | { t: "replaced"; by: string };

export type ClientMsg =
  | { t: "board_ack"; reqId: string; error?: string }
  | { t: "snapshot"; reqId: string; pngBase64?: string; error?: string }
  /** answer: the student marked the text as their answer, to be judged like a check. */
  | { t: "user"; text: string; answer?: boolean }
  /** A check without a task frame carries the region of what the student drew since the last check. */
  | { t: "action"; action: LessonAction; frameId?: string; confidence?: 1 | 2 | 3 | 4; answer?: string; region?: Region }
  /** Open a frame of the student's own to explain their thinking. */
  | { t: "my_space" }
  /** course: a KSE materials course by name; courseSlug: a library course (Home). */
  | { t: "start"; topic: string; course?: string; courseSlug?: string; session?: SessionRequest }
  /** Continue a saved practice where it stopped. */
  | { t: "resume"; course: string; sessionId: string }
  | { t: "restart" }
  | { t: "card_next" }
  | { t: "card_grade"; id: string; grade: "again" | "hard" | "good" }
  | { t: "guess"; text: string }
  | { t: "cancel" };
