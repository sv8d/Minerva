import { beforeEach, describe, expect, it } from "vitest";
import { useCanvas } from "./store";

describe("canvas store", () => {
  beforeEach(() => {
    useCanvas.getState().loadBoard("board-1", []);
  });

  it("adds, undoes and redoes elements", () => {
    const s = useCanvas.getState();
    const id = s.addElementOfType("note", { x: 100, y: 100 });
    expect(useCanvas.getState().elements).toHaveLength(1);
    expect(useCanvas.getState().selection).toEqual([id]);
    useCanvas.getState().undo();
    expect(useCanvas.getState().elements).toHaveLength(0);
    useCanvas.getState().redo();
    expect(useCanvas.getState().elements).toHaveLength(1);
  });

  it("duplicates the selection with new ids", () => {
    const id = useCanvas.getState().addElementOfType("text", { x: 0, y: 0 });
    useCanvas.getState().duplicateSelection();
    const elements = useCanvas.getState().elements;
    expect(elements).toHaveLength(2);
    expect(elements[1].id).not.toBe(id);
    expect(elements[1].x).toBeCloseTo(elements[0].x + 28);
  });

  it("groups and ungroups selected elements", () => {
    useCanvas.getState().addElementOfType("note", { x: 0, y: 0 });
    useCanvas.getState().addElementOfType("note", { x: 300, y: 200 });
    useCanvas.getState().select(useCanvas.getState().elements.map((e) => e.id));
    useCanvas.getState().groupSelection();
    let elements = useCanvas.getState().elements;
    const frame = elements.find((e) => e.type === "frame");
    expect(frame).toBeDefined();
    expect(elements.filter((e) => e.parentId === frame?.id)).toHaveLength(2);
    useCanvas.getState().select([frame!.id]);
    useCanvas.getState().ungroupSelection();
    elements = useCanvas.getState().elements;
    expect(elements.some((e) => e.type === "frame")).toBe(false);
    expect(elements.every((e) => e.parentId === null)).toBe(true);
  });

  it("deletes selected elements and their children", () => {
    const parent = useCanvas.getState().addElementOfType("frame", { x: 0, y: 0 });
    const child = useCanvas.getState().addElementOfType("note", { x: 10, y: 10 });
    useCanvas.getState().updateElements([{ id: child, patch: { parentId: parent } }]);
    useCanvas.getState().select([parent]);
    useCanvas.getState().deleteSelection();
    expect(useCanvas.getState().elements).toHaveLength(0);
  });

  it("tracks the inline-editing element and clears it on delete/load", () => {
    const id = useCanvas.getState().addElementOfType("note", { x: 0, y: 0 });
    useCanvas.getState().setEditingId(id);
    expect(useCanvas.getState().editingId).toBe(id);

    useCanvas.getState().deleteSelection();
    expect(useCanvas.getState().editingId).toBeNull();

    const id2 = useCanvas.getState().addElementOfType("note", { x: 0, y: 0 });
    useCanvas.getState().setEditingId(id2);
    useCanvas.getState().loadBoard("board-2", []);
    expect(useCanvas.getState().editingId).toBeNull();
  });
});
