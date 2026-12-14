import { describe, expect, it } from "vitest";
import { screenToWorld, unionBounds, worldToScreen } from "./geometry";
import type { CanvasElement } from "./types";

const viewport = { x: 120, y: -40, zoom: 1.6 };

describe("canvas geometry", () => {
  it("round-trips screen and world coordinates", () => {
    const world = screenToWorld(viewport, 340, 210);
    const screen = worldToScreen(viewport, world.x, world.y);
    expect(screen.x).toBeCloseTo(340);
    expect(screen.y).toBeCloseTo(210);
  });

  it("computes union bounds of several elements", () => {
    const base = {
      boardId: "b",
      rotation: 0,
      opacity: 1,
      parentId: null,
      z: 0,
      data: {},
      createdAt: 0,
      updatedAt: 0,
    };
    const elements: CanvasElement[] = [
      { ...base, id: "a", type: "note", x: -20, y: 10, w: 100, h: 80 },
      { ...base, id: "b", type: "image", x: 200, y: -30, w: 50, h: 40 },
    ];
    expect(unionBounds(elements)).toEqual({ x: -20, y: -30, w: 270, h: 120 });
    expect(unionBounds([])).toBeNull();
  });
});
