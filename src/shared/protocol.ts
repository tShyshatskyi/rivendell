// Messages between the Rivendell server and the browser, and board operations.

export type FrameKind = "explain" | "task" | "feedback";

export type BoardOp =
  | { op: "frame"; id: string; kind: FrameKind; title: string; x: number; y: number; w: number; h: number }
  | { op: "elements"; frameId: string; skeleton: unknown[] }
  | { op: "image"; frameId: string; id: string; svg: string; x: number; y: number; w: number; h: number }
  | { op: "mermaid"; frameId: string; code: string; x: number; y: number }
  | { op: "pdf"; frameId: string; id: string; url: string; page: number; x: number; y: number; w: number; h: number }
  | { op: "focus"; frameId: string }
  | { op: "clear"; frameId: string };

export type LessonAction = "check" | "hint" | "rephrase" | "disagree" | "next";

export type ChatEvent =
  | { kind: "agent_text"; id: string; text: string }
  | { kind: "tool"; id: string; title: string; status: string }
  | { kind: "user"; text: string }
  | { kind: "error"; text: string }
  | { kind: "quick"; verdict: "correct" | "incorrect"; text: string };

export type AgentStatus = "idle" | "starting" | "ready" | "busy" | "error";

/** The session plan the tutor makes at the start of a lesson and keeps up to date. */
export type PlanKind = "warmup" | "explain" | "practice" | "review" | "wrapup";
export type PlanItem = { title: string; minutes: number; kind: PlanKind; done: boolean };
export type LessonPlan = { minutes: number; items: PlanItem[]; started: string; revised: number };
/** What the student chose when planning a session on the course page. */
export type SessionRequest = { topics: string[]; minutes: number };

export type ServerMsg =
  | { t: "board"; reqId: string; ops: BoardOp[] }
  | { t: "snapshot_req"; reqId: string; frameId: string }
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
  | { t: "user"; text: string }
  | { t: "action"; action: LessonAction; frameId?: string; confidence?: 1 | 2 | 3 | 4; answer?: string }
  /** course: a KSE materials course by name; courseSlug: a library course (Home). */
  | { t: "start"; topic: string; course?: string; courseSlug?: string; session?: SessionRequest }
  | { t: "restart" }
  | { t: "card_next" }
  | { t: "card_grade"; id: string; grade: "again" | "hard" | "good" }
  | { t: "guess"; text: string }
  | { t: "cancel" };
