import { describe, expect, it } from "vitest";
import { sceneToSave, sceneVersion } from "../src/web/board/save";

describe("what a saved board keeps", () => {
  const els = [
    { id: "a", type: "freedraw", version: 3, isDeleted: false },
    { id: "b", type: "image", fileId: "f1", version: 2, isDeleted: false },
    { id: "c", type: "image", fileId: "f2", version: 5, isDeleted: true },
  ];
  const files = { f1: { id: "f1", dataURL: "data:1" }, f2: { id: "f2", dataURL: "data:2" }, f3: { id: "f3", dataURL: "data:3" } };

  it("drops deleted elements and pictures nothing shows", () => {
    const s = sceneToSave(els, files);
    expect(s.elements.map((e) => e.id)).toEqual(["a", "b"]);
    expect(Object.keys(s.files)).toEqual(["f1"]);
  });

  it("changes its version only when an element changes", () => {
    expect(sceneVersion(els)).toBe(sceneVersion([...els]));
    expect(sceneVersion(els)).not.toBe(sceneVersion([{ ...els[0], version: 4 }, els[1], els[2]]));
  });
});
