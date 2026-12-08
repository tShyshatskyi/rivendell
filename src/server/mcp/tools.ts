// MCP tools the tutor agent uses to teach on the board.
// The agent describes WHAT to show; layout and rendering are ours.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { BoardHub } from "../hub";
import type { Frame } from "../layout";
import type { BoardOp } from "../../shared/protocol";
import { plotFacts, plotToSvg } from "../render/plot";
import { texToSvg } from "../render/math";
import { readFile } from "node:fs/promises";
import { classify, listMaterials, resolveMaterial } from "../materials";
import { pdfText } from "../pdftext";

export const SLIDE_W = 1100;
export const SLIDE_H = 620;

export function materialUrl(rel: string): string {
  return "/materials/" + rel.split("/").map(encodeURIComponent).join("/");
}

type Content = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
type Result = { content: Content[]; isError?: boolean };

const ok = (text: string): Result => ({ content: [{ type: "text", text }] });
const fail = (e: unknown): Result => ({ isError: true, content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }] });

async function guarded(fn: () => Promise<Result>): Promise<Result> {
  try {
    return await fn();
  } catch (e) {
    return fail(e);
  }
}

const TEXT_SIZE = { s: 20, m: 28, l: 40 } as const;
const COLORS = { red: "#e03131", green: "#2f9e44", orange: "#f08c00", blue: "#1971c2", black: "#1e1e1e" } as const;

/** Width of a line in the board's handwriting font, slightly generous: capitals are much wider than small letters. */
export function lineWidth(line: string, fontSize: number): number {
  let w = 0;
  for (const ch of line) w += fontSize * (/\p{Lu}/u.test(ch) ? 0.7 : /[\s.,:;'!|]/.test(ch) ? 0.35 : 0.57);
  return w;
}

export function textBox(text: string, fontSize: number, maxWidth: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let cur = "";
    for (const word of para.split(/\s+/)) {
      const next = cur ? cur + " " + word : word;
      if (cur && lineWidth(next, fontSize) > maxWidth) {
        out.push(cur);
        cur = word;
      } else cur = next;
    }
    out.push(cur);
  }
  const wrapped = out.join("\n");
  const w = Math.min(maxWidth, Math.max(...out.map((l) => lineWidth(l, fontSize))) + 10);
  const h = out.length * fontSize * 1.3;
  return { wrapped, w, h };
}

export function shapesToMermaid(
  nodes: { id: string; label: string; shape?: "rect" | "ellipse" | "diamond" }[],
  edges: { from: string; to: string; label?: string }[],
  direction: "LR" | "TB" = "LR",
): string {
  const clean = (s: string) => s.replace(/["[\](){}|<>]/g, " ").trim();
  const id = (s: string) => s.replace(/[^A-Za-z0-9_]/g, "_");
  const lines = [`flowchart ${direction}`];
  for (const n of nodes) {
    const l = clean(n.label);
    const shaped = n.shape === "ellipse" ? `(["${l}"])` : n.shape === "diamond" ? `{"${l}"}` : `["${l}"]`;
    lines.push(`  ${id(n.id)}${shaped}`);
  }
  for (const e of edges) lines.push(e.label ? `  ${id(e.from)} -->|${clean(e.label)}| ${id(e.to)}` : `  ${id(e.from)} --> ${id(e.to)}`);
  return lines.join("\n");
}

/** A LaTeX array for a table: bold header, ruled; "$…$" cells are math, others text; empty cells leave room to write. */
export function tableLatex(header: string[], rows: string[][]): string {
  const esc = (t: string) =>
    t
      .replace(/\\/g, "\\textbackslash ")
      .replace(/([#$%&_{}])/g, "\\$1")
      .replace(/\^/g, "\\^{}")
      .replace(/~/g, "\\~{}");
  const cell = (c: string, bold = false) => {
    const t = c.trim();
    if (!t) return "\\phantom{0000000}";
    if (/^\$.*\$$/.test(t) && t.length > 2) return t.slice(1, -1);
    return bold ? `\\textbf{${esc(t)}}` : `\\text{${esc(t)}}`;
  };
  const n = Math.max(header.length, ...rows.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array(n - r.length).fill("")];
  const line = (r: string[], bold = false) => pad(r).map((c) => cell(c, bold)).join(" & ") + " \\\\ \\hline";
  return [`\\def\\arraystretch{1.6}\\begin{array}{|${"c|".repeat(n)}}\\hline`, line(header, true), ...rows.map((r) => line(r)), "\\end{array}"].join("\n");
}

const MARK_HINT =
  "To mark mistakes right on this writing (circle, underline, strike, tick), call board_mark with boxes as fractions of this image.";

type Mark = { box: number[]; kind: "circle" | "underline" | "strike" | "tick" | "cross"; label?: string; color?: "red" | "green" | "orange" | "blue" };

/** Width of the margin right of the work where the marks' labels go (the feedback frame starts 200 px further). */
const MARGIN_W = 170;

/**
 * Excalidraw skeletons for a teacher's marks on the board area `b` the snapshot image showed. On the writing itself only
 * thin, see-through marks and a small number; each label goes in the margin right of the work, joined to its mark by
 * a dashed line, so nothing is written over the student's text.
 */
type InkBox = { x: number; y: number; w: number; h: number; /** the student's own stroke */ own?: boolean };

/**
 * A mark's box as the tutor guessed it from the picture, moved onto the student's actual strokes: the strokes whose
 * middle is in the box (or close around it), within limits. Nothing there: the guess stays.
 */
export function snapToInk(box: { x0: number; y0: number; x1: number; y1: number }, ink: readonly InkBox[]): { x0: number; y0: number; x1: number; y1: number } {
  const slack = Math.max(30, 0.25 * Math.max(box.x1 - box.x0, box.y1 - box.y0));
  const E = { x0: box.x0 - slack, y0: box.y0 - slack, x1: box.x1 + slack, y1: box.y1 + slack };
  const hit = ink.filter((o) => {
    if (!o.own) return false;
    const cx = o.x + o.w / 2;
    const cy = o.y + o.h / 2;
    return cx >= E.x0 && cx <= E.x1 && cy >= E.y0 && cy <= E.y1;
  });
  if (!hit.length) return box;
  return {
    x0: Math.max(E.x0, Math.min(...hit.map((o) => o.x))),
    y0: Math.max(E.y0, Math.min(...hit.map((o) => o.y))),
    x1: Math.min(E.x1, Math.max(...hit.map((o) => o.x + o.w))),
    y1: Math.min(E.y1, Math.max(...hit.map((o) => o.y + o.h))),
  };
}

export function marksSkeleton(marks: Mark[], b: { x: number; y: number; w: number; h: number }, ink: InkBox[] = []): unknown[] {
  const out: unknown[] = [];
  const pad = 10;
  const marginX = b.x + b.w + 20;
  let nextFree = -Infinity; // the margin fills top to bottom
  const sorted = [...marks].sort((m1, m2) => Math.min(m1.box[1], m1.box[3]) - Math.min(m2.box[1], m2.box[3]));
  for (const m of sorted) {
    const [l, t, r, bt] = m.box;
    // onto the strokes the tutor meant: its box is read off a picture and is often a little off
    const { x0, y0, x1, y1 } = snapToInk(
      { x0: b.x + Math.min(l, r) * b.w, x1: b.x + Math.max(l, r) * b.w, y0: b.y + Math.min(t, bt) * b.h, y1: b.y + Math.max(t, bt) * b.h },
      ink,
    );
    const color = COLORS[m.color ?? (m.kind === "tick" ? "green" : "red")];
    const pen = { strokeColor: color, strokeWidth: 2, roughness: 1, opacity: 75 };
    let right = x1; // where the leader starts
    if (m.kind === "circle") {
      out.push({ type: "ellipse", x: x0 - pad, y: y0 - pad, width: x1 - x0 + 2 * pad, height: y1 - y0 + 2 * pad, backgroundColor: "transparent", ...pen });
      right = x1 + pad;
    } else if (m.kind === "underline") out.push({ type: "line", x: x0, y: y1 + 6, points: [[0, 0], [x1 - x0, 0]], ...pen });
    else if (m.kind === "strike") out.push({ type: "line", x: x0, y: (y0 + y1) / 2, points: [[0, 0], [x1 - x0, 0]], ...pen, strokeWidth: 1.5, opacity: 60 });
    else {
      out.push({ type: "text", x: x1 + 6, y: (y0 + y1) / 2 - 16, text: m.kind === "tick" ? "✓" : "✗", fontSize: 26, strokeColor: color });
      right = x1 + 30;
    }
    const label = m.label?.trim();
    if (!label) continue;
    // the mistake's number right at the mark, small, at its top-right corner
    const num = /^(\d+)\s*[:.)—-]/.exec(label)?.[1];
    if (num) {
      out.push({ type: "text", x: right + 4, y: y0 - pad - 26, text: num, fontSize: 24, strokeColor: color });
      right += 26;
    }
    const size = 24;
    let box = textBox(label, size, MARGIN_W);
    const ly = Math.max(nextFree, (y0 + y1) / 2 - box.h / 2);
    // just right of whatever is on the board at the label's height (the student's line, a table…), if it fits in the
    // frame; else in the margin beside the frame
    const level = ink.filter((o) => o.y < ly + box.h + 10 && o.y + o.h > ly - 10 && o.x < b.x + b.w && o.x + o.w > b.x);
    let lx = Math.max(right, ...level.map((o) => o.x + o.w)) + 30;
    const room = b.x + b.w - 20 - lx;
    if (room >= MARGIN_W) box = textBox(label, size, Math.min(320, room));
    else lx = marginX;
    nextFree = ly + box.h + 8;
    out.push({ type: "text", x: lx, y: ly, width: box.w, text: box.wrapped, fontSize: size, strokeColor: color });
    const my = m.kind === "underline" ? y1 + 6 : (y0 + y1) / 2;
    const ty = ly + Math.min(box.h, size * 1.3) / 2;
    out.push({ type: "line", x: right + 4, y: my, points: [[0, 0], [lx - 8 - (right + 4), ty - my]], strokeColor: color, strokeWidth: 1, strokeStyle: "dashed", opacity: 45, roughness: 0 });
  }
  return out;
}

/**
 * The statement without the parts listed in it again ("… then answer: (a) … (b) …"): when a task has parts, they are
 * shown once, as the parts.
 */
export function statementWithoutParts(statement: string, parts: readonly string[] | undefined): string {
  if (!parts?.length) return statement.trim();
  const m = /(^|[\s:;,.])\(?a[).]\s/i.exec(statement);
  if (!m) return statement.trim();
  return statement
    .slice(0, m.index + m[1].length)
    .replace(/[\s,;:–—-]*(then\s+)?(answer|find|solve)?\s*:?\s*$/i, "")
    .trim()
    .replace(/[^.?!]$/, (c) => c + ".");
}

const geometry = (f: Frame) => `${f.x},${f.y},${f.w},${f.h}`;
const frameOpOf = (f: Frame): BoardOp => ({ op: "frame", id: f.id, kind: f.kind, title: f.title, x: f.x, y: f.y, w: f.w, h: f.h });

/** ops, preceded by the layout's pending moves and the frames whose size or place changed. */
export function withLayout(hub: Pick<BoardHub, "layout" | "sentFrames">, ops: BoardOp[]): BoardOp[] {
  const sent = hub.sentFrames;
  const before: BoardOp[] = [...hub.layout.takeShifts()];
  for (const op of ops) if (op.op === "frame") sent.set(op.id, `${op.x},${op.y},${op.w},${op.h}`);
  for (const f of hub.layout.all()) {
    if (sent.has(f.id) && sent.get(f.id) !== geometry(f)) {
      before.push(frameOpOf(f));
      sent.set(f.id, geometry(f));
    }
  }
  // a frame op in ops was made before its content grew it: send its final size
  const after = ops.map((op) => {
    if (op.op !== "frame") return op;
    const f = hub.layout.get(op.id);
    if (f) sent.set(f.id, geometry(f));
    return f ? frameOpOf(f) : op;
  });
  return [...before, ...after];
}

export function registerBoardTools(server: McpServer, hub: BoardHub): void {
  const L = hub.layout;

  /** Resolve the target frame; with nothing on the board yet, open an explain frame. */
  async function target(frameId?: string): Promise<Frame> {
    if (frameId) {
      const f = L.get(frameId);
      if (!f) throw new Error(`Unknown frame "${frameId}". Use board_new_frame first.`);
      return f;
    }
    const latest = L.latest();
    if (latest) return latest;
    const f = L.newFrame("explain", "Explanation");
    await send([frameOp(f), { op: "focus", frameId: f.id }]);
    return f;
  }

  const frameOp = frameOpOf;

  /** Apply ops, first repeating the layout's moves and resizing every frame that changed since the browser saw it. */
  async function send(ops: BoardOp[]): Promise<void> {
    await hub.apply(withLayout(hub, ops));
  }

  async function addImage(frame: Frame, svg: string, w: number, h: number) {
    const pos = L.place(frame.id, w, h);
    await send([{ op: "image", frameId: frame.id, id: randomUUID(), svg, x: pos.x, y: pos.y, w, h }]);
    return pos;
  }

  async function writeText(f: Frame, text: string, size: "s" | "m" | "l", color: keyof typeof COLORS) {
    const fontSize = TEXT_SIZE[size];
    const box = textBox(text, fontSize, f.w - 80);
    if (size === "l") L.newRow(f.id);
    const pos = L.place(f.id, box.w, box.h);
    if (size === "l") L.newRow(f.id);
    await send([{ op: "elements", frameId: f.id, skeleton: [{ type: "text", x: pos.x, y: pos.y, text: box.wrapped, fontSize, strokeColor: COLORS[color] }] }]);
  }

  const frameIdArg = z.string().optional().describe("Target frame id; defaults to the most recent frame");

  server.registerTool(
    "board_new_frame",
    {
      description:
        "Open a new frame on the board and move the student's view to it. kind=explain for teaching, kind=task for an exercise: the task frame holds the statement (and anything you add for it); the student solves it by hand in its \"Your work\" frame, which appears on its left. Returns the task frame's id (use it for snapshots, marks and feedback; they cover the work frame too).",
      inputSchema: {
        kind: z.enum(["explain", "task"]),
        title: z.string().describe("Short title shown on the frame"),
        answer: z
          .string()
          .optional()
          .describe("For task frames with a single numeric or algebraic final answer: the expected answer (e.g. '400', '2(x+1)'). The app then gives the student an answer box and checks it instantly."),
        answerLabel: z.string().optional().describe("Label for the answer box, e.g. 'Y* =' or 'Multiplier ='"),
        statement: z
          .string()
          .optional()
          .describe("For task frames: the full task text with all given data. It is written at the top of the task frame (and its parts under it), and shown on the student's screens: don't write it again with board_text. With parts, don't list them in the statement too."),
        parts: z.array(z.string()).optional().describe("For multi-part tasks: the parts in order (a, b, c…). Tick them off with task_part_done."),
      },
    },
    ({ kind, title, answer, answerLabel, statement, parts }) =>
      guarded(async () => {
        const f = L.newFrame(kind, title);
        // a task comes with its work frame on the left: the student writes there, beside the statement
        const work = kind === "task" ? L.workOf(f.id) : undefined;
        await send(work ? [frameOp(f), frameOp(work), { op: "focus", frameId: work.id, alsoShow: f.id }] : [frameOp(f), { op: "focus", frameId: f.id }]);
        if (kind === "explain") hub.setCard(null);
        if (kind === "task") {
          // the task's text stands at the top of its frame, where the student writes the answer
          const st = statement ? statementWithoutParts(statement, parts) : undefined;
          const lines = [st, ...(parts ?? []).map((p, i) => `${String.fromCharCode(97 + i)}) ${p.trim()}`)].filter(Boolean).join("\n");
          if (lines) await writeText(f, lines, "m", "black");
          hub.setCard({ frameId: f.id, title, statement: st, parts: parts?.map((text) => ({ text, done: false })) });
          if (answer) hub.answers.set(f.id, { answer, label: answerLabel });
          hub.onTask?.(f.id, answer ? (answerLabel ?? "Final answer") : undefined);
        }
        return ok(`frame ${f.id} (${kind}) is open`);
      }),
  );

  server.registerTool(
    "board_text",
    {
      description: "Write text in a frame (headings, short explanations, task statements). Keep it short.",
      inputSchema: {
        frameId: frameIdArg,
        text: z.string(),
        size: z.enum(["s", "m", "l"]).optional().describe("s=small note, m=body (default), l=heading"),
        color: z.enum(["black", "blue", "red", "green", "orange"]).optional(),
      },
    },
    ({ frameId, text, size, color }) =>
      guarded(async () => {
        const f = await target(frameId);
        await writeText(f, text, size ?? "m", color ?? "black");
        return ok("text added");
      }),
  );

  server.registerTool(
    "board_shapes",
    {
      description:
        "Draw a concept/causal diagram: boxes connected by labelled arrows. Layout is automatic. Use for chains of cause and effect and relationships between ideas.",
      inputSchema: {
        frameId: frameIdArg,
        nodes: z.array(z.object({ id: z.string(), label: z.string(), shape: z.enum(["rect", "ellipse", "diamond"]).optional() })),
        edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional() })),
        direction: z.enum(["LR", "TB"]).optional(),
      },
    },
    ({ frameId, nodes, edges, direction }) =>
      guarded(async () => {
        const f = await target(frameId);
        const code = shapesToMermaid(nodes, edges, direction);
        L.newRow(f.id);
        const pos = L.place(f.id, f.w - 80, 420);
        await send([{ op: "mermaid", frameId: f.id, code, x: pos.x, y: pos.y }]);
        return ok("diagram drawn");
      }),
  );

  server.registerTool(
    "board_mermaid",
    {
      description: "Draw a Mermaid diagram (flowchart, sequence, class, state) as editable shapes. Prefer board_shapes for simple box-and-arrow diagrams.",
      inputSchema: { frameId: frameIdArg, code: z.string() },
    },
    ({ frameId, code }) =>
      guarded(async () => {
        const f = await target(frameId);
        L.newRow(f.id);
        const pos = L.place(f.id, f.w - 80, 420);
        await send([{ op: "mermaid", frameId: f.id, code, x: pos.x, y: pos.y }]);
        return ok("diagram drawn");
      }),
  );

  const plotSpec = z.object({
    xRange: z.tuple([z.number(), z.number()]),
    yRange: z.tuple([z.number(), z.number()]),
    xLabel: z.string().optional(),
    yLabel: z.string().optional(),
    title: z.string().optional(),
    curves: z
      .array(
        z.object({
          expr: z.string().describe("Function of x in mathjs syntax, e.g. '10 - 0.5*x', 'x^2', 'log(x)'"),
          label: z.string().optional(),
          color: z.string().optional(),
          dashed: z.boolean().optional().describe("Use for 'before' curves when showing a shift"),
          domain: z.tuple([z.number(), z.number()]).optional(),
        }),
      )
      .optional(),
    points: z.array(z.object({ x: z.number(), y: z.number(), label: z.string().optional(), guides: z.boolean().optional() })).optional(),
    segments: z
      .array(z.object({ from: z.tuple([z.number(), z.number()]), to: z.tuple([z.number(), z.number()]), label: z.string().optional(), dashed: z.boolean().optional() }))
      .optional(),
    shade: z
      .array(z.object({ between: z.tuple([z.string(), z.string()]), from: z.number(), to: z.number(), color: z.string().optional(), label: z.string().optional() }))
      .optional(),
    width: z.number().optional(),
    height: z.number().optional(),
  });

  server.registerTool(
    "board_plot",
    {
      description:
        "Draw an exact graph: curves y=f(x), labelled points with dashed guides to the axes, segments, shaded areas between curves (e.g. surplus, deadweight loss). Use for every graph; never sketch graphs with shapes. The graph is checked before it is drawn: every labelled point must lie on a curve (or an axis, or a segment's end), a number in a point's label must be its coordinate, and a curve labelled \"shifted up by 5\" must be another curve + 5. The result lists where the curves cross and shows you the drawn graph: use exactly those numbers in what you say and in any table.",
      inputSchema: { frameId: frameIdArg, spec: plotSpec },
    },
    ({ frameId, spec }) =>
      guarded(async () => {
        const { facts, problems } = plotFacts(spec);
        const shows = facts.length ? `What the graph shows:\n- ${facts.join("\n- ")}` : "";
        if (problems.length) {
          throw new Error(`Not drawn: the graph would not show what its labels say.\n- ${problems.join("\n- ")}\n${shows}\nFix the spec and call board_plot again.`);
        }
        const { svg, width, height } = plotToSvg(spec);
        const f = await target(frameId);
        const pos = await addImage(f, svg, width, height);
        const text = `plot drawn. ${shows || "No crossings or labelled points."}\nUse exactly these numbers in what you say and in any table. Look at the image: is it the graph you meant?`;
        try {
          const png = await hub.snapshot("plot", { x: pos.x, y: pos.y, w: width, h: height });
          return { content: [{ type: "text", text }, { type: "image", data: png, mimeType: "image/png" }] };
        } catch {
          return ok(text);
        }
      }),
  );

  server.registerTool(
    "board_table",
    {
      description:
        "Draw a table: a demand schedule, a payoff matrix, a comparison of two cases, a calculation to fill in. Leave a cell empty for the student to fill by hand. Cells written as $…$ are LaTeX math.",
      inputSchema: {
        frameId: frameIdArg,
        header: z.array(z.string()).min(1).max(8),
        rows: z.array(z.array(z.string()).max(8)).min(1).max(14),
      },
    },
    ({ frameId, header, rows }) =>
      guarded(async () => {
        const { svg, width, height } = texToSvg(tableLatex(header, rows), true);
        const f = await target(frameId);
        const scale = 1.6;
        await addImage(f, svg, Math.round(width * scale), Math.round(height * scale));
        return ok("table drawn");
      }),
  );

  server.registerTool(
    "board_math",
    {
      description: "Render a LaTeX formula or derivation step on the board.",
      inputSchema: { frameId: frameIdArg, latex: z.string(), display: z.boolean().optional() },
    },
    ({ frameId, latex, display }) =>
      guarded(async () => {
        const { svg, width, height } = texToSvg(latex, display ?? true);
        const f = await target(frameId);
        const scale = 1.6;
        await addImage(f, svg, Math.round(width * scale), Math.round(height * scale));
        return ok("formula drawn");
      }),
  );

  server.registerTool(
    "board_snapshot",
    {
      description:
        "See a frame as an image: the student's handwriting and drawings plus anything already there. Use it to check the student's work. Defaults to the most recent task frame. frameId \"work\": what the student wrote outside a task frame since the last check (after a [CHECK work …]).",
      inputSchema: { frameId: frameIdArg },
    },
    ({ frameId }) =>
      guarded(async () => {
        if (!hub.connected) throw new Error("Board not open: the Rivendell window is not connected.");
        if (frameId === "work") {
          if (!hub.workRegion) throw new Error("The student has not written anything new outside task frames.");
          hub.lastShot = "work";
          const png = await hub.snapshot("work", hub.workRegion);
          return { content: [{ type: "image", data: png, mimeType: "image/png" }, { type: "text", text: MARK_HINT }] };
        }
        let f = frameId ? L.get(frameId) : ([...L.all()].reverse().find((x) => x.kind === "task" || x.kind === "space") ?? L.latest());
        if (!f) throw new Error("There are no frames on the board yet.");
        // a task's work frame is looked at as its task (the two together)
        if (f.kind === "space" && f.forTask && L.workOf(f.forTask) === f) f = L.get(f.forTask)!;
        hub.lastShot = f.id;
        // a task is seen with its work frame beside it
        const both = L.workOf(f.id) ? L.taskBox(f.id) : null;
        try {
          // nothing written yet in the task or its work frame: the task frame alone still shows what is asked
          const png = both ? await hub.snapshot(f.id, both).catch((e: Error) => (/Nothing is written/.test(e.message) ? hub.snapshot(f.id) : Promise.reject(e))) : await hub.snapshot(f.id);
          return { content: [{ type: "image", data: png, mimeType: "image/png" }, { type: "text", text: MARK_HINT }] };
        } catch (e) {
          if (!/not on the board/.test((e as Error).message)) throw e;
          // the frame went missing on the board (lost in a screen hand-off): look where it was, and put it back
          const png = await hub.snapshot(f.id, { x: f.x, y: f.y, w: f.w, h: f.h });
          await send([frameOp(f)]).catch(() => {});
          return { content: [{ type: "image", data: png, mimeType: "image/png" }, { type: "text", text: MARK_HINT }] };
        }
      }),
  );

  server.registerTool(
    "board_mark",
    {
      description:
        "Mark the student's own writing like a teacher with a red pen, right where it is: circle a mistake, underline a step worth a second look, strike out what is wrong, tick what is right. Boxes are fractions (0–1) of the image your last board_snapshot returned: [left, top, right, bottom]. Give a mistake a short numbered label (\"1: 1/0.2 = 5\"): the number goes at the mark, the label in the margin beside the work, so nothing is written over the student's text. Say more, with what to revise, in board_annotate (its notes go beside the work).",
      inputSchema: {
        frameId: z.string().optional().describe("The frame (or \"work\") you looked at; default: your last snapshot"),
        marks: z
          .array(
            z.object({
              box: z.array(z.number().min(0).max(1)).length(4).describe("[left, top, right, bottom] as fractions of the snapshot image"),
              kind: z.enum(["circle", "underline", "strike", "tick", "cross"]),
              label: z.string().max(60).optional().describe("A few words next to the mark, e.g. \"1: sign\""),
              color: z.enum(["red", "green", "orange", "blue"]).optional().describe("Default red (green for tick)"),
            }),
          )
          .min(1)
          .max(12),
      },
    },
    ({ frameId, marks }) =>
      guarded(async () => {
        const key = frameId ?? hub.lastShot;
        const b = key ? hub.shots.get(key) : undefined;
        if (!key || !b) throw new Error("Look at the work first with board_snapshot: marks are placed on the image it returns.");
        // what is already on the board there, so labels go beside it, not over it
        const ink = hub
          .scene()
          .elements.filter((e) => !e.isDeleted && e.type !== "frame")
          .map((e) => ({ x: Number(e.x), y: Number(e.y), w: Number(e.width), h: Number(e.height), own: !(e.customData as { tutor?: boolean } | undefined)?.tutor && e.type === "freedraw" }))
          .filter((o) => [o.x, o.y, o.w, o.h].every(Number.isFinite) && o.x < b.x + b.w && o.x + o.w > b.x && o.y < b.y + b.h && o.y + o.h > b.y);
        const skeleton = marksSkeleton(marks, b, ink);
        // marks on a task with a work frame span both frames: they belong to neither (a frame would clip them)
        const frame = key !== "work" && L.get(key) && !L.workOf(key) ? key : null;
        await send([{ op: "elements", frameId: frame, skeleton }]);
        return ok(`${marks.length} mark${marks.length > 1 ? "s" : ""} on the work`);
      }),
  );

  server.registerTool(
    "board_annotate",
    {
      description:
        "Give feedback on a task frame: short notes appear in a feedback frame beside it. Use red for errors, green for what is right, orange for hints.",
      inputSchema: {
        frameId: z.string().describe("The task frame being commented on"),
        notes: z.array(z.object({ text: z.string(), color: z.enum(["red", "green", "orange", "blue", "black"]).optional() })),
      },
    },
    ({ frameId, notes }) =>
      guarded(async () => {
        const task = L.get(frameId);
        if (!task) throw new Error(`Unknown frame "${frameId}"`);
        const isNew = !L.all().some((f) => f.kind === "feedback" && f.forTask === frameId);
        const fb = L.feedbackFor(frameId);
        const ops: BoardOp[] = isNew ? [frameOp(fb)] : [];
        const skeleton = notes.map((n) => {
          const box = textBox(n.text, 24, fb.w - 80);
          L.newRow(fb.id);
          const pos = L.place(fb.id, box.w, box.h);
          return { type: "text", x: pos.x, y: pos.y, text: box.wrapped, fontSize: 24, strokeColor: COLORS[n.color ?? "black"] };
        });
        ops.push({ op: "elements", frameId: fb.id, skeleton }, { op: "focus", frameId: L.workOf(frameId)?.id ?? frameId, alsoShow: fb.id });
        await send(ops);
        return ok(`feedback added under ${frameId}`);
      }),
  );

  server.registerTool(
    "task_part_done",
    {
      description: "Tick off a part of the current multi-part task once the student got it right; the PC then highlights the next part.",
      inputSchema: { part: z.number().int().min(1).describe("1-based part number") },
    },
    ({ part }) =>
      guarded(async () => {
        const c = hub.card;
        if (!c?.parts?.[part - 1]) throw new Error(c?.parts ? `The task has ${c.parts.length} parts` : "The current task has no parts");
        hub.setCard({ ...c, parts: c.parts.map((p, i) => (i === part - 1 ? { ...p, done: true } : p)) });
        return ok(`part ${part} done`);
      }),
  );

  server.registerTool(
    "ask_choice",
    {
      description:
        "Ask a quick multiple-choice question (concept check, warm-up). The student answers with a click; you get it as [CHOICE]. Use for checks that need no drawing.",
      inputSchema: { question: z.string(), options: z.array(z.string()).min(2).max(6) },
    },
    ({ question, options }) =>
      guarded(async () => {
        hub.setCard({ frameId: null, title: "Quick question", statement: question, choices: options });
        return ok("question shown; wait for the student's [CHOICE]");
      }),
  );

  server.registerTool(
    "materials_list",
    {
      description:
        "List the course materials (lecture slides, seminars, answer keys, syllabus, homework, sample tests and past exams) with their kind. Read them with materials_read to find the right slide, then show it with board_slide. Files of kind [answers] are reference solutions: use them to check work, never show them to the student.",
      inputSchema: { kind: z.enum(["lecture", "seminar", "answers", "syllabus", "homework", "test", "practice", "notes", "other"]).optional() },
    },
    ({ kind }) =>
      guarded(async () => {
        const c = hub.course;
        if (!c) return ok("No course materials are linked to this lesson. Teach from your own knowledge.");
        const items = listMaterials(c.dir).filter((m) => !kind || m.kind === kind);
        return ok(`Course "${c.name}" (folder: ${c.dir})\n` + items.map((m) => `${m.path} [${m.kind}]`).join("\n"));
      }),
  );

  server.registerTool(
    "materials_read",
    {
      description:
        "Read the text of course materials: PDF pages (lecture slides, seminars, answer keys) or .md notes. Use this instead of the Read tool for PDFs. Read a few pages at a time to find what you need.",
      inputSchema: {
        file: z.string().describe("Path exactly as given by materials_list"),
        pages: z.string().optional().describe('PDF pages, e.g. "1-5" or "3,7-9" (max 15 per call). Default: from page 1'),
      },
    },
    ({ file, pages }) =>
      guarded(async () => {
        const c = hub.course;
        if (!c) throw new Error("No course materials are linked to this lesson.");
        const full = resolveMaterial(c.dir, file);
        if (file.toLowerCase().endsWith(".pdf")) {
          const r = await pdfText(full, pages);
          return ok(`${file} (${r.numPages} pages)\n\n${r.text}`);
        }
        const text = await readFile(full, "utf8");
        return ok(text.length > 40000 ? text.slice(0, 40000) + "\n…(truncated)" : text);
      }),
  );

  server.registerTool(
    "board_slide",
    {
      description:
        "Show a page of a course PDF (e.g. the lecturer's slide) on the board, so you can explain it, point at it and build on it. Use this to connect your explanation to what the student saw in class. Never use it for answer keys.",
      inputSchema: {
        frameId: frameIdArg,
        file: z.string().describe("Path exactly as given by materials_list"),
        page: z.number().int().min(1).describe("1-based page number"),
      },
    },
    ({ frameId, file, page }) =>
      guarded(async () => {
        const c = hub.course;
        if (!c) throw new Error("No course materials are linked to this lesson.");
        resolveMaterial(c.dir, file);
        if (!file.toLowerCase().endsWith(".pdf")) throw new Error("board_slide shows PDF pages only");
        if (classify(file.split("/").pop() ?? file) === "answers") {
          throw new Error("That file is an answer key: use it only to check the student's work, never show it.");
        }
        const f = await target(frameId);
        L.newRow(f.id);
        const pos = L.place(f.id, SLIDE_W, SLIDE_H);
        await send([{ op: "pdf", frameId: f.id, id: randomUUID(), url: materialUrl(file), page, x: pos.x, y: pos.y, w: SLIDE_W, h: SLIDE_H }]);
        return ok(`slide ${file} p.${page} shown`);
      }),
  );

  server.registerTool(
    "cards_add",
    {
      description:
        "Add 1-3 short flashcards about what you just taught (a question on the front, a one-line answer on the back). The app shows them to the student while they wait, as quick retrieval practice. Add cards after each explained concept. A card with choices (and the right one's index in answer) is a one-tap check, like ask_choice: use it for the quick checks of the wrap-up, and wherever options make sense.",
      inputSchema: {
        cards: z
          .array(
            z.object({
              front: z.string().describe("A short question"),
              back: z.string().describe("A one-line answer (for a choice card: why the right option is right)"),
              choices: z.array(z.string()).min(2).max(5).optional().describe("Options, for a one-tap check"),
              answer: z.number().int().optional().describe("The right option's index in choices, from 0"),
            }),
          )
          .min(1)
          .max(5),
      },
    },
    ({ cards }) =>
      guarded(async () => {
        const added = hub.deck.add(cards);
        return ok(`${added.length} card(s) added`);
      }),
  );

  server.registerTool(
    "board_clear",
    {
      description: "Remove everything inside a frame (keeps the frame).",
      inputSchema: { frameId: z.string() },
    },
    ({ frameId }) =>
      guarded(async () => {
        L.reset(frameId);
        await send([{ op: "clear", frameId }]);
        return ok("frame cleared");
      }),
  );
}
