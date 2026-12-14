import { describe, expect, it } from "vitest";
import { elementBounds, rectsIntersect, unionBounds } from "./geometry";
import { useCanvas } from "./store";
import type { CanvasElement, ElementType } from "./types";

const TYPES: ElementType[] = ["note", "text", "image", "swatch", "link", "shape"];

function makeElements(count: number): CanvasElement[] {
  const elements: CanvasElement[] = [];
  for (let i = 0; i < count; i += 1) {
    const col = i % 50;
    const row = Math.floor(i / 50);
    elements.push({
      id: `perf-${i}`,
      boardId: "perf-board",
      type: TYPES[i % TYPES.length],
      x: col * 220,
      y: row * 180,
      w: 160,
      h: 120,
      rotation: i % 7 === 0 ? 15 : 0,
      opacity: 1,
      parentId: null,
      z: i,
      data: { text: `Element ${i}`, caption: `cap ${i}` },
      createdAt: i,
      updatedAt: i,
    });
  }
  return elements;
}

function timed(label: string, fn: () => void): number {
  const start = performance.now();
  fn();
  const elapsed = performance.now() - start;
  console.info(`[perf] ${label}: ${elapsed.toFixed(1)}ms`);
  return elapsed;
}

describe("large-board performance smoke test", () => {
  it("handles 1500 elements without pathological slowdowns", () => {
    const elements = makeElements(1500);
    useCanvas.getState().loadBoard("perf-board", elements);
    expect(useCanvas.getState().elements).toHaveLength(1500);

    // Marquee hit-testing over the whole board (runs on every marquee move).
    const rect = { x: 2000, y: 1500, w: 2000, h: 1500 };
    let hits = 0;
    const tMarquee = timed("marquee filter (1500)", () => {
      hits = useCanvas.getState().elements.filter((el) => rectsIntersect(elementBounds(el), rect)).length;
    });
    expect(hits).toBeGreaterThan(0);
    expect(tMarquee).toBeLessThan(5000);

    // Fit-to-content bounds.
    const tBounds = timed("unionBounds (1500)", () => {
      expect(unionBounds(useCanvas.getState().elements)).not.toBeNull();
    });
    expect(tBounds).toBeLessThan(5000);

    // Autosave payload serialization.
    let payloadBytes = 0;
    const tSerialize = timed("JSON serialize (1500)", () => {
      payloadBytes = JSON.stringify(useCanvas.getState().elements).length;
    });
    expect(payloadBytes).toBeGreaterThan(0);
    expect(tSerialize).toBeLessThan(5000);
    console.info(`[perf] autosave payload: ${(payloadBytes / 1024).toFixed(1)} KiB for 1500 elements`);

    // Selection-wide duplicate (creates a history snapshot).
    const tDuplicate = timed("duplicateSelection (1500)", () => {
      const s = useCanvas.getState();
      s.select(s.elements.map((e) => e.id));
      s.duplicateSelection();
    });
    expect(useCanvas.getState().elements).toHaveLength(3000);
    expect(tDuplicate).toBeLessThan(5000);

    const tUndo = timed("undo (3000 elements)", () => {
      useCanvas.getState().undo();
    });
    expect(useCanvas.getState().elements).toHaveLength(1500);
    expect(tUndo).toBeLessThan(5000);

    // Drag simulation: many simultaneous patches + commit.
    const tDrag = timed("drag commit (100 patches)", () => {
      const s = useCanvas.getState();
      const patches = s.elements.slice(0, 100).map((e) => ({ id: e.id, patch: { x: e.x + 5, y: e.y + 5 } }));
      s.updateElements(patches);
      s.commit();
    });
    expect(tDrag).toBeLessThan(5000);
  });
});
