// Messages between the Rivendell server and the browser, and board operations.

/** "space": the student's own frame for explaining their thinking (opened with My space). */
export type FrameKind = "explain" | "task" | "feedback" | "space";

export type BoardOp =
  | { op: "frame"; id: string; kind: FrameKind; title: string; x: number; y: number; w: number; h: number }
  /** frameId null: on the open board (marks on work written outside frames). */
  | { op: "elements"; frameId: string | null; skeleton: unknown[] }
  | { op: "image"; frameId: string; id: string; svg: string; x: number; y: number; w: number; h: number }
  | { op: "mermaid"; frameId: string; code: string; x: number; y: number }
  | { op: "pdf"; frameId: string; id: string; url: string; page: number; x: number; y: number; w: number; h: number }
  /** Move the camera to a frame; `alsoShow`: keep that frame in view too when both fit at a size good for writing. */
  | { op: "focus"; frameId: string; alsoShow?: string }
  /** Move everything at or below fromY down by dy (an earlier frame grew). */
  /** Move down what is at or below fromY (only what starts at x ≥ minX / x < maxX, when given: one column). */
  | { op: "shift"; fromY: number; dy: number; minX?: number; maxX?: number }
  /** Put a saved scene on the board (continuing a saved practice). */
  | { op: "load"; elements: unknown[]; files: Record<string, unknown> }
  | { op: "clear"; frameId: string };

export type LessonAction = "check" | "hint" | "rephrase" | "disagree" | "next";

export type ChatEvent =
  | { kind: "agent_text"; id: string; text: string }
  | { kind: "tool"; id: string; title: string; status: string }
  | { kind: "user"; text: string }
  /** limit: Claude refused for the account's limits; switchTo: another signed-in Claude account to continue on. */
  | { kind: "error"; text: string; limit?: boolean; switchTo?: { id: string; label: string }; /** a note, not a failure */ info?: boolean }
  | { kind: "quick"; verdict: "correct" | "incorrect"; text: string };

export type AgentStatus = "idle" | "starting" | "ready" | "busy" | "error";

/** full: the only screen; desk: the PC while a tablet is the board (read-only mirror); board: the tablet. */
export type ScreenRole = "full" | "desk" | "board";

/** The task as the PC shows it: the full statement, its parts, or a question answered with a click. */
export type TaskCard = {
  /** The task frame on the board; null for a choice question. */
  frameId: string | null;
  title: string;
  statement?: string;
  parts?: { text: string; done: boolean }[];
  choices?: string[];
  /** The choice the student clicked. */
  picked?: number;
};

export type Region = { x: number; y: number; w: number; h: number };

/** The session plan the tutor makes at the start of a lesson and keeps up to date. */
export type PlanKind = "warmup" | "explain" | "practice" | "review" | "wrapup";
/** `skip`: the student unticked it; the tutor leaves it out. */
export type PlanItem = { title: string; minutes: number; kind: PlanKind; done: boolean; skip?: boolean };
export type LessonPlan = { minutes: number; items: PlanItem[]; started: string; revised: number };
/** What the student chose when planning a session on the course page. */
/** How far to take a lesson: there is no time limit, the student picks the depth before each start. */
export type Depth = "overview" | "standard" | "deep";
export const DEPTHS: { id: Depth; label: string; hint: string }[] = [
  { id: "overview", label: "Overview", hint: "the main ideas and how they connect" },
  { id: "standard", label: "Standard", hint: "everything the course expects" },
  { id: "deep", label: "Deep", hint: "every detail, harder problems, until it's solid" },
];
/** The title of a task's work frame (where the student writes, under the task's statement). */
export const WORK_TITLE = "Your work";
/** classId: a lesson on one class of the syllabus (its topics are `topics`). */
export type SessionRequest = { topics: string[]; depth: Depth; classId?: string };

export type ServerMsg =
  | { t: "board"; reqId: string; ops: BoardOp[] }
  /** What this screen does now. */
  | { t: "role"; role: ScreenRole }
  /** To the desk: the board as the tablet has it (reset: replace everything). */
  | { t: "mirror"; elements: unknown[]; files?: Record<string, unknown>; reset?: boolean }
  /** To the desk: the tutor moved to this frame. */
  | { t: "follow"; frameId: string }
  | { t: "task_card"; card: TaskCard | null }
  /** frameId "work" with a region: a picture of that part of the board (a free check). */
  | { t: "snapshot_req"; reqId: string; frameId: string; region?: Region }
  | { t: "chat"; event: ChatEvent }
  | { t: "status"; agent: AgentStatus; detail?: string; topic?: string }
  | { t: "reset" }
  /** The current task; workId is its "Your work" frame, where the student writes (a check looks at both). */
  | { t: "task"; frameId: string; answerLabel?: string; workId?: string }
  | { t: "card"; card?: { id: string; front: string; back: string; choices?: string[]; answer?: number } }
  | { t: "ent"; stage: number; awayDays: number }
  /** The running lesson: which course and topic, and the saved session it is recorded in. */
  | { t: "lesson"; course: string; courseTitle: string; topic: string; sessionId: string }
  | { t: "plan"; plan: LessonPlan | null }
  /** Another screen took over; this one is closed with code 4001 right after. */
  | { t: "replaced"; by: string }
  /** This computer let the lesson go: continue it on the other one. */
  | { t: "handed_over"; topic: string }
  /** Courses, topics or folders changed: screens showing the library load it again. */
  | { t: "library_changed" };

export type ClientMsg =
  | { t: "board_ack"; reqId: string; error?: string }
  /** `bounds`: the board area the image shows (so the tutor can mark places on it). */
  | { t: "snapshot"; reqId: string; pngBase64?: string; bounds?: Region; error?: string }
  /** answer: the student marked the text as their answer, to be judged like a check. */
  | { t: "user"; text: string; answer?: boolean }
  /** A check without a task frame carries the region of what the student drew since the last check. */
  | { t: "action"; action: LessonAction; frameId?: string; confidence?: 1 | 2 | 3 | 4; answer?: string; region?: Region }
  /** Open a frame of the student's own to explain their thinking. */
  | { t: "my_space" }
  /** The student unticks (skip) or ticks again an item of the plan (1-based). */
  | { t: "plan_skip"; item: number; skip: boolean }
  /** The student has looked at the plan the lesson starts with (and unticked what they don't need): begin. */
  | { t: "plan_go" }
  /** The student's answer to a choice question. */
  | { t: "choice"; index: number }
  /** Put a page of a course PDF on the board, to write on it. */
  | { t: "slide_to_board"; file: string; page: number }
  /** From the screen that edits the board: elements that changed. after: the last tutor batch they include. */
  | { t: "sync"; elements: unknown[]; files?: Record<string, unknown>; after?: string }
  /** course: a KSE materials course by name; courseSlug: a library course (Home). */
  | { t: "start"; topic: string; course?: string; courseSlug?: string; session?: SessionRequest; depth?: Depth }
  /** Continue a saved practice where it stopped. */
  | { t: "resume"; course: string; sessionId: string }
  | { t: "hand_over" }
  | { t: "restart" }
  | { t: "card_next" }
  /** Run the tutor on another Claude account (a config folder in the home folder), continuing the lesson. */
  | { t: "switch_account"; id: string }
  | { t: "card_grade"; id: string; grade: "again" | "hard" | "good" }
  | { t: "guess"; text: string }
  | { t: "cancel" };
