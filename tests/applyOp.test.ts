import { describe, it, expect } from "vitest";
import { applyOps, elementsInFrame, mergeMirror, mostlyOutside, sceneChanges, tutorLockChanges, type Scene, type ApplyDeps } from "../src/web/board/applyOp";

// Fake converter: copies skeletons into element-like objects.
const deps: ApplyDeps = {
  convert: (sk) => sk.map((s, i) => ({ id: (s as { id?: string }).id ?? `el${i}-${Math.random()}`, type: "?", x: 0, y: 0, isDeleted: false, width: 0, height: 0, ...(s as object) })),
  mermaid: async (code) => {
    if (code.includes("BROKEN")) throw new Error("Mermaid parse error");
    return { elements: [{ id: "m1", type: "rectangle", x: 0, y: 0, width: 100, height: 50, isDeleted: false }], files: {} };
  },
  svgToDataUrl: (svg) => "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64"),
  pdfPage: async (url, page) => {
    if (page > 10) throw new Error(`Page ${page} does not exist`);
    return { dataURL: `data:image/png;base64,${url}#${page}`, width: 2000, height: 1000 };
  },
};
const empty: Scene = { elements: [], files: {} };
const frameOp = { op: "frame" as const, id: "f1", kind: "explain" as const, title: "AD-AS", x: 0, y: 0, w: 1400, h: 900 };

describe("applyOps", () => {
  it("adds a frame element with our id and name", async () => {
    const s = await applyOps(empty, [frameOp], deps);
    expect(s.elements).toHaveLength(1);
    expect(s.elements[0]).toMatchObject({ id: "f1", type: "frame", name: "AD-AS", width: 1400, height: 900 });
  });

  it("resizes an existing frame instead of duplicating it", async () => {
    const s1 = await applyOps(empty, [frameOp], deps);
    const s2 = await applyOps(s1, [{ ...frameOp, h: 1200 }], deps);
    expect(s2.elements.filter((e) => e.id === "f1")).toHaveLength(1);
    expect(s2.elements[0].height).toBe(1200);
  });

  it("adds an image file and element inside the frame", async () => {
    const s = await applyOps(empty, [frameOp, { op: "image", frameId: "f1", id: "img1", svg: "<svg/>", x: 40, y: 40, w: 640, h: 420 }], deps);
    expect(Object.keys(s.files)).toEqual(["img1"]);
    expect(s.files.img1.mimeType).toBe("image/svg+xml");
    const img = s.elements.find((e) => e.type === "image");
    expect(img).toMatchObject({ fileId: "img1", frameId: "f1", width: 640, height: 420 });
  });

  it("offsets mermaid elements to the target position", async () => {
    const s = await applyOps(empty, [frameOp, { op: "mermaid", frameId: "f1", code: "graph LR; A-->B", x: 40, y: 300 }], deps);
    const m = s.elements.find((e) => e.type === "rectangle");
    expect(m).toMatchObject({ x: 40, y: 300, frameId: "f1" });
  });

  it("renders a pdf page as a png image scaled to the target width", async () => {
    const s = await applyOps(empty, [frameOp, { op: "pdf", frameId: "f1", id: "p1", url: "/materials/L5.pdf", page: 3, x: 40, y: 40, w: 1100, h: 620 }], deps);
    expect(s.files.p1).toMatchObject({ mimeType: "image/png" });
    const img = s.elements.find((e) => e.type === "image");
    expect(img).toMatchObject({ fileId: "p1", frameId: "f1", width: 1100, height: 550 }); // aspect 2:1 kept
  });

  it("propagates pdf failures", async () => {
    await expect(
      applyOps(empty, [frameOp, { op: "pdf", frameId: "f1", id: "p2", url: "/x.pdf", page: 99, x: 0, y: 0, w: 1100, h: 620 }], deps),
    ).rejects.toThrow("Page 99 does not exist");
  });

  it("propagates mermaid failures", async () => {
    await expect(applyOps(empty, [frameOp, { op: "mermaid", frameId: "f1", code: "BROKEN", x: 0, y: 0 }], deps)).rejects.toThrow("Mermaid parse error");
  });

  it("clear deletes the frame's children but keeps the frame", async () => {
    const s1 = await applyOps(empty, [frameOp, { op: "elements", frameId: "f1", skeleton: [{ type: "text", x: 40, y: 40, text: "hi" }] }], deps);
    const s2 = await applyOps(s1, [{ op: "clear", frameId: "f1" }], deps);
    expect(s2.elements.filter((e) => !e.isDeleted).map((e) => e.type)).toEqual(["frame"]);
  });
});

describe("elementsInFrame", () => {
  const frame = { id: "f1", type: "frame", x: 0, y: 0, width: 1000, height: 800, isDeleted: false };
  it("includes overlapping strokes and excludes ones fully outside", () => {
    const inside = { id: "a", type: "freedraw", x: 900, y: 700, width: 300, height: 200, isDeleted: false };
    const outside = { id: "b", type: "freedraw", x: 1200, y: 0, width: 100, height: 100, isDeleted: false };
    const child = { id: "c", type: "text", x: 5000, y: 5000, width: 10, height: 10, frameId: "f1", isDeleted: false };
    const deleted = { id: "d", type: "freedraw", x: 10, y: 10, width: 10, height: 10, isDeleted: true };
    const ids = elementsInFrame([frame, inside, outside, child, deleted], "f1").map((e) => e.id);
    expect(ids.sort()).toEqual(["a", "c", "f1"]);
  });
});

describe("the tutor's drawings vs the student's", () => {
  it("marks everything the tutor puts on the board, without locking it", async () => {
    const s = await applyOps(
      empty,
      [frameOp, { op: "elements", frameId: "f1", skeleton: [{ type: "text", x: 40, y: 40, text: "hi" }] }, { op: "image", frameId: "f1", id: "i", svg: "<svg/>", x: 0, y: 0, w: 1, h: 1 }],
      deps,
    );
    for (const e of s.elements) {
      expect(e).toMatchObject({ customData: { tutor: true } });
      expect(e.locked).toBeFalsy(); // the student can still pick it on purpose
    }
  });

  it("locks the tutor's drawings only while the eraser is in hand", () => {
    const els = [
      { id: "t", type: "text", x: 0, y: 0, width: 1, height: 1, isDeleted: false, customData: { tutor: true } },
      { id: "old", type: "text", x: 0, y: 0, width: 1, height: 1, isDeleted: false, locked: true, customData: { tutor: true } }, // saved before
      { id: "pen", type: "freedraw", x: 0, y: 0, width: 1, height: 1, isDeleted: false },
    ];
    expect(tutorLockChanges(els, "eraser").map((e) => [e.id, e.locked])).toEqual([["t", true]]);
    expect(tutorLockChanges(els, "selection").map((e) => [e.id, e.locked])).toEqual([["old", false]]);
    expect(tutorLockChanges([{ ...els[0], isDeleted: true }], "eraser")).toEqual([]);
  });

  it("moves everything at or below a line down, the student's strokes included", async () => {
    const scene: Scene = {
      elements: [
        { id: "a", type: "frame", x: 0, y: 0, width: 10, height: 100, isDeleted: false },
        { id: "b", type: "frame", x: 0, y: 300, width: 10, height: 100, isDeleted: false },
        { id: "pen", type: "freedraw", x: 5, y: 320, width: 10, height: 10, isDeleted: false },
        { id: "pen-above", type: "freedraw", x: 5, y: 50, width: 10, height: 10, isDeleted: false },
      ],
      files: {},
    };
    const s = await applyOps(scene, [{ op: "shift", fromY: 300, dy: 120 }], deps);
    expect(s.elements.map((e) => e.y)).toEqual([0, 420, 440, 50]);
  });

  it("loads a saved scene in place of the board", async () => {
    const s = await applyOps(
      { elements: [{ id: "old", type: "text", x: 0, y: 0, width: 1, height: 1, isDeleted: false }], files: {} },
      [{ op: "load", elements: [{ id: "saved", type: "freedraw", x: 1, y: 2, width: 3, height: 4, isDeleted: false }], files: { f: { id: "f", dataURL: "d", mimeType: "image/png", created: 1 } } }],
      deps,
    );
    expect(s.elements.map((e) => [e.id, e.isDeleted])).toEqual([["old", true], ["saved", false]]);
    expect(Object.keys(s.files)).toEqual(["f"]);
  });
});

describe("a free check", () => {
  it("finds what the student drew since the last check, and only that", async () => {
    const { studentWorkRegion } = await import("../src/web/board/applyOp");
    const els = [
      { id: "t", type: "text", x: 0, y: 0, width: 500, height: 50, isDeleted: false, customData: { tutor: true }, updated: 900 },
      { id: "old", type: "freedraw", x: 0, y: 0, width: 10, height: 10, isDeleted: false, updated: 100 },
      { id: "p1", type: "freedraw", x: 100, y: 200, width: 50, height: 40, isDeleted: false, updated: 1000 },
      { id: "p2", type: "freedraw", x: 300, y: 250, width: 20, height: 100, isDeleted: false, updated: 1200 },
      { id: "gone", type: "freedraw", x: 900, y: 900, width: 9, height: 9, isDeleted: true, updated: 1300 },
    ];
    expect(studentWorkRegion(els, 500)).toEqual({ x: 100 - 60, y: 200 - 60, w: 220 + 120, h: 150 + 120 });
    expect(studentWorkRegion(els, 2000)).toBeNull();
  });
});

describe("keeping two screens' boards in step", () => {
  const e = (id: string, version: number, extra: object = {}) => ({ id, type: "freedraw", x: 0, y: 0, width: 1, height: 1, isDeleted: false, version, ...extra });

  it("sends only what changed since the last time, files once", () => {
    const sent = { versions: new Map<string, number>(), files: new Set<string>() };
    const first = sceneChanges([e("a", 1), e("img", 1, { type: "image", fileId: "F" })], { F: { id: "F" } }, sent);
    expect(first.elements.map((x) => x.id)).toEqual(["a", "img"]);
    expect(Object.keys(first.files)).toEqual(["F"]);
    expect(sceneChanges([e("a", 1), e("img", 1, { type: "image", fileId: "F" })], { F: { id: "F" } }, sent).elements).toEqual([]);
    const third = sceneChanges([e("a", 2), e("img", 1, { type: "image", fileId: "F" }), e("b", 1)], { F: { id: "F" } }, sent);
    expect(third.elements.map((x) => x.id)).toEqual(["a", "b"]);
    expect(third.files).toEqual({});
  });

  it("the mirror takes newer elements and keeps the rest; reset replaces everything", () => {
    const now = [e("a", 2), e("b", 1)];
    expect(mergeMirror(now, [e("a", 1), e("b", 3), e("c", 1)], false).map((x) => [x.id, x.version])).toEqual([
      ["a", 2],
      ["b", 3],
      ["c", 1],
    ]);
    expect(mergeMirror(now, [e("z", 1)], true).map((x) => x.id)).toEqual(["z"]);
  });
});

describe("changes the other screen must see", () => {
  it("a resized or moved element gets a new version, untouched ones keep theirs", async () => {
    const scene: Scene = {
      elements: [
        { id: "f1", type: "frame", x: 0, y: 0, width: 700, height: 160, isDeleted: false, version: 3 },
        { id: "pen", type: "freedraw", x: 5, y: 500, width: 10, height: 10, isDeleted: false, version: 7 },
        { id: "pen2", type: "freedraw", x: 5, y: 50, width: 10, height: 10, isDeleted: false, version: 2 },
      ],
      files: {},
    };
    const next = await applyOps(scene, [{ op: "frame", id: "f1", kind: "explain", title: "A", x: 0, y: 0, w: 900, h: 600 }, { op: "shift", fromY: 400, dy: 300 }], deps);
    const v = (id: string) => next.elements.find((e) => e.id === id)!.version;
    expect(v("f1")).toBeGreaterThan(3);
    expect(v("pen")).toBeGreaterThan(7);
    expect(v("pen2")).toBe(2);
  });
});

describe("a replay on a screen that already shows the board", () => {
  it("keeps one live copy of each element (the sync must not tell the server they were deleted)", async () => {
    const f1 = { id: "f1", type: "frame", x: 0, y: 0, width: 10, height: 10, version: 4, isDeleted: false };
    const ink = { id: "ink", type: "freedraw", x: 1, y: 1, width: 2, height: 2, version: 7, isDeleted: false };
    const stray = { id: "stray", type: "freedraw", x: 1, y: 1, width: 2, height: 2, version: 2, isDeleted: false };
    const scene: Scene = { elements: [f1, ink, stray] as never, files: {} };
    const next = await applyOps(scene, [{ op: "load", elements: [], files: {} }, { op: "load", elements: [f1, ink], files: {} }], deps);
    const byId = (id: string) => next.elements.filter((e) => e.id === id);
    expect(byId("f1")).toHaveLength(1);
    expect(byId("f1")[0].isDeleted).toBe(false);
    expect(byId("ink")).toHaveLength(1);
    expect(byId("ink")[0].isDeleted).toBe(false);
    // what the server doesn't have goes, as a deletion newer than what the screen had
    expect(byId("stray")[0].isDeleted).toBe(true);
    expect(Number(byId("stray")[0].version)).toBeGreaterThan(2);
  });
});

describe("where the new writing is, for Check", () => {
  const frame = { x: 0, y: 0, w: 1000, h: 500 };
  it("inside the task frame (or mostly): the task frame", () => {
    expect(mostlyOutside({ x: 100, y: 100, w: 300, h: 100 }, frame)).toBe(false);
    expect(mostlyOutside({ x: 900, y: 100, w: 150, h: 100 }, frame)).toBe(false);
  });
  it("mostly elsewhere (under the welcome frame, say): the loose work", () => {
    expect(mostlyOutside({ x: 0, y: 800, w: 900, h: 300 }, frame)).toBe(true);
    expect(mostlyOutside({ x: 800, y: 400, w: 400, h: 400 }, frame)).toBe(true);
  });
});
