// The tutor's end-of-lesson notes: what was learned, how far each topic got, what is still weak. Saved with the
// session (the course page shows them) and they move the course's progress, which grows its Ent.
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { TOPIC_LEVELS, readCourse, saveClassBrief, saveSummary, unknownTopics, type LessonSummary } from "../courses";

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };

export function registerLessonTools(
  server: McpServer,
  /** The lesson being recorded, if any. */
  current: () => { slug: string; id: string } | null,
  /** Called after a summary is saved (the course's progress may have changed). */
  onSaved: (slug: string) => void,
  /** The syllabus class this lesson goes over, if it does. */
  currentClass: () => { slug: string; id: string } | null = () => null,
): void {
  server.registerTool(
    "class_save_brief",
    {
      description:
        "In a lesson on a class: save what the class covered, once you have read its lecture slides, seminar sheet and the recordings of its lectures and seminars (transcripts) and looked through the homework, quizzes and past tests for its problems (and whenever you read files of it that the brief missed). Later lessons on this class start from it instead of reading everything again. At most ~600 words, Markdown, in these parts: Covered (the lecture in its order, with slide numbers), Notation (every symbol and curve label as the slides write it), Assumptions (the lecturer's setup), Examples (the lecturer's own cases and numbers, and how the recordings show them explained), Task types (every kind of problem the student can meet on this class: from its seminar sheet, the problems solved in its recordings, the homework, quizzes, the course's past tests or exams, and the textbook's end-of-chapter problems where there is no seminar sheet; one line each, with where it comes from (file, problem number), its data and what it asks), Not covered (what the readings have but the slides don't).",
      inputSchema: { brief: z.string().min(50).max(8000) },
    },
    ({ brief }): Result => {
      const k = currentClass();
      if (!k) return { isError: true, content: [{ type: "text", text: "This lesson is not on a class of the syllabus." }] };
      if (!saveClassBrief(k.slug, k.id, brief)) return { isError: true, content: [{ type: "text", text: "Couldn't save: the class is gone." }] };
      return { content: [{ type: "text", text: "Saved. Later lessons on this class start from it." }] };
    },
  );
  server.registerTool(
    "lesson_summary",
    {
      description:
        "At the end of the lesson (or whenever the student stops): save the lesson's notes and how far each topic got. notes: your own short structured summary in Markdown (the ideas, the key formulas, the graph to remember, one worked example); the student reads it later instead of writing a summary. topics: each topic taught, with its level (introduced = explained; practised = solved tasks with some help; mastered = solved alone, correctly) and its weak spots from the checks. notCovered: parts of the topic left out.",
      inputSchema: {
        notes: z.string().min(1).max(20000),
        topics: z
          .array(
            z.object({
              title: z.string().describe("The topic's title exactly as in the course's topic list, never a part of it (parts go in weak or notes)"),
              level: z.enum(TOPIC_LEVELS as [string, ...string[]]),
              weak: z.array(z.string()).max(8).optional().describe("What still goes wrong, short, e.g. 'midpoint formula'"),
            }),
          )
          .min(1)
          .max(12),
        notCovered: z.array(z.string()).max(12).optional(),
      },
    },
    ({ notes, topics, notCovered }): Result => {
      const at = current();
      if (!at) return { isError: true, content: [{ type: "text", text: "No lesson is being recorded." }] };
      const unknown = unknownTopics(at.slug, topics.map((t) => t.title));
      if (unknown.length) {
        const list = (readCourse(at.slug)?.topics ?? []).map((t) => `"${t.title}"`).slice(0, 40).join(", ");
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Not saved: ${unknown.map((t) => `"${t}"`).join(", ")} ${unknown.length === 1 ? "is" : "are"} not a topic of this course. Report the lesson by the course's own topics (usually the one or two this lesson was on), each once, with the parts you taught folded into its level, weak and notes. The course's topics: ${list}.`,
            },
          ],
        };
      }
      const summary: LessonSummary = { notes, topics: topics as LessonSummary["topics"], ...(notCovered?.length ? { notCovered } : {}), at: new Date().toISOString() };
      const c = saveSummary(at.slug, at.id, summary);
      if (!c) return { isError: true, content: [{ type: "text", text: "Couldn't save the summary (the course is missing)." }] };
      onSaved(at.slug);
      return { content: [{ type: "text", text: `Saved. ${topics.map((t) => `${t.title}: ${t.level}`).join("; ")}.` }] };
    },
  );
}
