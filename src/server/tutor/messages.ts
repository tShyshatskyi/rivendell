// Turns lesson buttons into the tagged messages the tutor prompt defines.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Depth, LessonAction, SessionRequest } from "../../shared/protocol";
import type { CourseGround } from "../courses";

export function buildActionPrompt(
  a: LessonAction,
  ctx: {
    frameId?: string;
    confidence?: number;
    answer?: string;
    quick?: "correct" | "incorrect" | "unknown";
    /** The frame is the student's own space (My space), not a task. */
    space?: boolean;
    /** No frame: the student wrote somewhere on the board (the region is kept by the server). */
    work?: boolean;
  },
): string {
  const conf = `confidence=${ctx.confidence ?? "?"}/4`;
  switch (a) {
    case "check": {
      if (ctx.space && ctx.frameId)
        return `[CHECK frame=${ctx.frameId} own-space ${conf}] I explained my thinking in my own space. Take a board_snapshot of that frame and judge my reasoning.`;
      if (!ctx.frameId && ctx.work) return `[CHECK work ${conf}] I wrote my thinking on the board. Take board_snapshot with frameId "work" and judge it.`;
      if (!ctx.frameId) return `[CHECK chat ${conf}] Judge my last answer in our conversation.`;
      const ans = ctx.answer ? ` answer="${ctx.answer.replace(/"/g, "'")}"` : "";
      const quick = ctx.quick === "correct" ? " quick=✓" : ctx.quick === "incorrect" ? " quick=✗" : "";
      return `[CHECK frame=${ctx.frameId} ${conf}${ans}${quick}] I finished. Take a board_snapshot of my task frame and check it.`;
    }
    case "hint":
      return "[HINT] Give me the next hint (one rung up the hint ladder).";
    case "rephrase":
      return "[REPHRASE] I didn't get it. Explain the same idea differently, more visually.";
    case "disagree":
      return "[DISAGREE] I think your grading is wrong. Re-check carefully against the reference solution.";
    case "next":
      return "[NEXT] Move on to the next step of the lesson.";
  }
}

/** Text the student marked as their answer: judged like a check. */
export function answerPrompt(text: string): string {
  return `[ANSWER] ${text}`;
}

/** The first message when a saved practice continues: what happened, what is on the board, where the plan stands. */
export function resumePrompt(r: { topic: string; when: string; transcript: string; frames: string[]; plan?: string; course?: string; switched?: boolean; cls?: ClassContext }): string {
  const parts = [
    r.switched
      ? `We are in the middle of a lesson on: ${r.topic}. The app has just moved the tutor to another Claude account, so you are a fresh session: here is what happened.`
      : `We are continuing a lesson on: ${r.topic}, which we started on ${r.when} and paused. You are a fresh session: here is what happened.`,
    r.transcript ? `The end of our conversation:\n${r.transcript}` : "",
    r.frames.length
      ? `The board still shows these frames (top to bottom), with my handwriting in them:\n${r.frames.map((t) => `- ${t}`).join("\n")}\nDo not redraw them; new frames go below.`
      : "",
    r.plan
      ? `The session plan is restored:\n${r.plan}\nRebuild it with plan_set if the rest no longer fits.`
      : "There is no plan yet: after your first question, make one with plan_set.",
    r.switched
      ? "Carry on exactly where we stopped, without greeting me again: if my last message has no answer yet, answer it; otherwise go on with the next step. Don't repeat what was already said."
      : "Start with one short question that brings back the last idea, then continue with the next unfinished step.",
    r.course
      ? `This lesson belongs to my course "${r.course}". Its materials are linked. You are a fresh session, so before you teach the next ` +
        `part, open the lecturer's slides for it with materials_read again: teach only what they cover, in their symbols, with their assumptions.`
      : "",
    r.cls ? classText(r.cls) : "",
  ];
  return parts.filter(Boolean).join("\n\n");
}

/** What each depth asks of the tutor. */
export const DEPTH_TEXT: Record<Depth, string> = {
  overview: "Depth: overview. Teach the main ideas and how they connect, with one short practice each; at the end, name what an overview leaves out.",
  standard: "Depth: standard. Cover everything the course expects on this (follow the syllabus and the materials), from a worked example to a problem I solve alone.",
  deep: "Depth: deep. Go through every sub-idea in the materials, with harder problems and edge cases, until I solve them without help.",
};

export function startPrompt(
  topic: string,
  course?: string,
  session?: SessionRequest,
  /** Material paths per topic, found by the course's materials check. */
  topicSources: { topic: string; sources: string[] }[] = [],
  depth: Depth = session?.depth ?? "standard",
  cls?: ClassContext,
  ground?: CourseGround,
): string {
  const how =
    `${DEPTH_TEXT[depth]} There is no time limit: take as long as this depth needs. Never quietly simplify or skip a part ` +
    `of the topic; if something is left out, say so, and record it as not covered in lesson_summary. ` +
    `Parts I untick in the plan are my own choice: leave them out.`;
  const plan = cls
    ? `This lesson goes over one class of my course: "${cls.title}". It covers these topics:\n` +
      (session?.topics ?? []).map((t, i) => `${i + 1}. ${t}`).join("\n") +
      `\n${how}\nFirst make the session plan with plan_set, so I can untick the parts I don't need (its minutes are rough estimates).`
    : session
    ? `This session covers these topics, in this order:\n` +
      session.topics.map((t, i) => `${i + 1}. ${t}`).join("\n") +
      `\n${how}\nFirst make the session plan with plan_set, so I can untick the parts I don't need (its minutes are rough estimates).`
    : `${how}\nFirst make a session plan with plan_set, so I can untick the parts I don't need (its minutes are rough estimates).`;
  const base =
    `Start a lesson on: ${topic}. ${plan} In this first turn do only that: call plan_set (after looking at the materials, ` +
    `if this lesson has any), then end your turn with one short sentence. Don't ask questions, draw or teach yet: I see the plan in a ` +
    `window, untick what I don't need and press Start. My next message begins with [GO]; then ask me 1-2 quick questions ` +
    `about what I already know, and begin.`;
  if (!course) return base;
  return (
    `${base}\n\nThis lesson belongs to my course "${course}". Its materials are linked. ` +
    (cls
      ? `${classText(cls)}\n\nBefore plan_set, open the class's lecture slides with materials_read (the pages the brief names) to see ` +
        `their pictures and wording. The plan follows the lecture's order: the class's ideas, each with a worked example in the ` +
        `lecturer's setup, then practice that covers every task type in the brief's "Task types" (each solved at least once; ` +
        `name the practice items by type). Show the lecturer's key slides with board_slide where they help.`
      : `Before plan_set, call materials_list and read (materials_read) the lecturer's slides, the seminar or practice sheet ` +
        `and the recordings of the lectures and seminars on this topic (${RECORDINGS}), and look through the homework, quizzes and past tests or exams for problems on it: list every task type, ` +
        `so I am ready for the test. ${TEXTBOOK_TASKS} Build the plan from them: the same content, in the lecture's order, and practice that covers ` +
        `every task type (each solved at least once; name the practice items by type). A part that is only in a textbook ` +
        `chapter and not in the slides or seminars gets "(beyond the course)" at the end of its title, so I can untick it. ` +
        `Show the lecturer's key slides with board_slide where they help.`) +
    (!cls && topicSources.length
      ? `\n\nWhere each topic is in the materials (start there):\n` + topicSources.map((t) => `- ${t.topic}: ${t.sources.join("; ")}`).join("\n")
      : "") +
    groundText(ground, !cls)
  );
}

/** What earlier lessons taught and which topics beside this one are their own lessons: so the plan doesn't repeat them. */
export function groundText(g: CourseGround | undefined, topicLesson: boolean): string {
  if (!g) return "";
  const parts: string[] = [];
  if (topicLesson && g.siblings.length) {
    parts.push(
      `This topic is one part of its class. The class's other topics have lessons of their own:\n` +
        g.siblings.map((s) => `- ${s.title} (${s.level ?? "not started"})`).join("\n") +
        `\nTeach only this topic's part of the lecture. Leave what belongs to those topics out of the plan, even where the same ` +
        `slides or seminar go on to it; use it only as the one line of context this topic needs.`,
    );
  }
  if (g.taught.length) {
    parts.push(
      `Already taught in my earlier lessons of this course (finished plan items):\n` +
        g.taught.map((t) => `- ${t.when}, "${t.topic}": ${t.items.join("; ")}`).join("\n") +
        `\nDon't teach these again and don't give them their own plan items: what this lesson needs from them is a one-line ` +
        `reminder in the warm-up or where it is used. If most of this topic was already taught, say so in your sentence ` +
        `after plan_set, and plan only what is left: its parts not taught yet, its task types not practised yet, and harder ` +
        `problems on the rest.`,
    );
  }
  return parts.length ? `\n\n${parts.join("\n\n")}` : "";
}

/** One class of the syllabus as the tutor gets it: its brief and files, and the course around it in one line per class. */
export type ClassContext = { title: string; when?: string; brief?: string; stale?: string[]; sources: string[]; readings?: string[]; outline: string };

/** A recording of a lecture or seminar: its transcript, collected from the course's videos. */
const isRecording = (file: string) => /\.transcript\.md$/i.test(file);
const RECORDINGS =
  `the .transcript.md files: read each through, part by part; they show how the lecturer explained it, what students asked ` +
  `and which problems were solved in class, with their numbers`;
const TEXTBOOK_TASKS =
  `Where the class has no seminar sheet or homework with problems, the end-of-chapter problems of its textbook pages ` +
  `(its readings, or the textbook PDFs in its week's folder in materials_list) are a source of task types too: say so where you list them.`;

export function classText(c: ClassContext): string {
  return [
    `This lesson is on the class "${c.title}"${c.when ? ` (${c.when})` : ""}. Teach what this class taught, the way it was taught: ` +
      `its content in its order, the lecturer's symbols, assumptions and examples, and tasks covering every task type of its seminar, homework and past tests, with new ` +
      `numbers and one step harder. Earlier classes are known ground: build on them. Later classes are not taught yet: don't use them.`,
    c.brief
      ? `What the class covered (your brief from an earlier lesson on it):\n${c.brief}` +
        (c.stale?.length ? `\n\nThese files of the class are new or changed since the brief: ${c.stale.join("; ")}. Read them, then save the updated brief with class_save_brief.` : "") +
        (c.sources.some(isRecording) && !/transcript|recording/i.test(c.brief)
          ? `\n\nThe brief was made without the class's recordings. Before plan_set, read them through (${RECORDINGS}), then save the ` +
            `brief again with what they add: how the lecturer explained each idea, and the problems solved in class as task types.`
          : "") +
        (/task types/i.test(c.brief)
          ? ""
          : `\n\nThe brief has no "Task types" list yet. Before plan_set, go through the course's seminar sheets, homework, quizzes and past ` +
            `tests or exams (materials_list) for problems on this class's topics, then save the brief again with that list added.`)
      : `This class has no brief yet. Read its lecture slides through (15 pages per call), its seminar sheet, and the recordings of its ` +
        `lectures and seminars (${RECORDINGS}), and look through the ` +
        `course's homework, quizzes and past tests or exams (materials_list) for problems on its topics; then save what it covered with ` +
        `class_save_brief before plan_set, so later lessons on it don't read everything again.`,
    `Its files: ${c.sources.join("; ") || "none"}.` + (c.readings?.length ? ` Background reading (not the class's content): ${c.readings.join("; ")}.` : "") +
      ` ${TEXTBOOK_TASKS}`,
    `The course, class by class (▶ = this one):\n${c.outline}`,
  ].join("\n\n");
}

let cached: string | null = null;
export function loadSystemPrompt(): string {
  cached ??= readFileSync(fileURLToPath(new URL("./system-prompt.md", import.meta.url)), "utf8");
  return cached;
}
