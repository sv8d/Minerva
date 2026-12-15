import { describe, expect, it } from "vitest";
import { connectorAnchor, connectorLineBounds, normalizeConnectorSide, resizeElement, rotatedBounds, screenToWorld, toScreenRect, unionBounds, visibleElements, worldToScreen } from "./geometry";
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

function makeEl(partial: Partial<CanvasElement>): CanvasElement {
  return {
    id: "el",
    boardId: "b",
    type: "note",
    x: 0,
    y: 0,
    w: 100,
    h: 50,
    rotation: 0,
    opacity: 1,
    parentId: null,
    z: 0,
    data: {},
    createdAt: 0,
    updatedAt: 0,
    ...partial,
  };
}

describe("resizeElement (rotation-aware)", () => {
  it("matches plain AABB resize when unrotated", () => {
    const el = makeEl({});
    expect(resizeElement(el, "se", { x: 120, y: 70 })).toEqual({ x: 0, y: 0, w: 120, h: 70 });
    expect(resizeElement(el, "w", { x: -10, y: 25 })).toEqual({ x: -10, y: 0, w: 110, h: 50 });
    expect(resizeElement(el, "n", { x: 50, y: -5 })).toEqual({ x: 0, y: -5, w: 100, h: 55 });
  });

  it("clamps to the minimum size keeping the anchor fixed", () => {
    const el = makeEl({});
    expect(resizeElement(el, "w", { x: 95, y: 25 })).toEqual({ x: 80, y: 0, w: 20, h: 50 });
    expect(resizeElement(el, "n", { x: 50, y: 45 })).toEqual({ x: 0, y: 30, w: 100, h: 20 });
  });

  it("resizes in local axes for a 90-degree rotated element", () => {
    const el = makeEl({ rotation: 90 });
    // East handle sits at world (50, 75); dragging down (+y world) grows width.
    const box = resizeElement(el, "e", { x: 50, y: 95 });
    expect(box.w).toBeCloseTo(120);
    expect(box.h).toBeCloseTo(50);
    expect(box.x).toBeCloseTo(-10);
    expect(box.y).toBeCloseTo(10);
  });

  it("keeps the opposite corner fixed for a 45-degree corner drag", () => {
    const el = makeEl({ x: 100, y: 100, rotation: 45 });
    const before = boxCorner(el, "nw");
    const box = resizeElement(el, "se", { x: 400, y: 320 });
    const resized = { ...el, ...box };
    const after = boxCorner(resized, "nw");
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
    expect(box.w).toBeGreaterThan(el.w);
  });
});

function boxCorner(el: CanvasElement, corner: string): { x: number; y: number } {
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const lx = corner.includes("e") ? el.w / 2 : -el.w / 2;
  const ly = corner.includes("s") ? el.h / 2 : -el.h / 2;
  const rad = (el.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos };
}

describe("connectorAnchor", () => {
  it("returns edge midpoints and center for an unrotated element", () => {
    const el = makeEl({});
    expect(connectorAnchor(el, "center")).toEqual({ x: 50, y: 25 });
    expect(connectorAnchor(el, "top")).toEqual({ x: 50, y: 0 });
    expect(connectorAnchor(el, "right")).toEqual({ x: 100, y: 25 });
    expect(connectorAnchor(el, "bottom")).toEqual({ x: 50, y: 50 });
    expect(connectorAnchor(el, "left")).toEqual({ x: 0, y: 25 });
  });

  it("rotates side anchors with the element", () => {
    const el = makeEl({ rotation: 90 });
    const right = connectorAnchor(el, "right");
    expect(right.x).toBeCloseTo(50);
    expect(right.y).toBeCloseTo(75);
    const bottom = connectorAnchor(el, "bottom");
    expect(bottom.x).toBeCloseTo(25);
    expect(bottom.y).toBeCloseTo(25);
  });

  it("defaults unknown sides to center", () => {
    const el = makeEl({ x: 10, y: 20 });
    expect(normalizeConnectorSide("diagonal")).toBe("center");
    expect(normalizeConnectorSide(undefined)).toBe("center");
    expect(connectorAnchor(el, "bogus")).toEqual({ x: 60, y: 45 });
    expect(connectorAnchor(el, undefined)).toEqual({ x: 60, y: 45 });
  });
});

describe("toScreenRect", () => {
  it("maps world bounds to CSS left/top/width/height", () => {
    expect(toScreenRect(viewport, { x: 100, y: 50, w: 200, h: 80 })).toEqual({
      left: 100 * 1.6 + 120,
      top: 50 * 1.6 - 40,
      width: 200 * 1.6,
      height: 80 * 1.6,
    });
  });
});

describe("visibleElements (viewport culling)", () => {
  it("keeps elements in view plus margin and drops far-away ones", () => {
    const inView = makeEl({ id: "in", x: 100, y: 100 });
    const near = makeEl({ id: "near", x: 900, y: 100 });
    const far = makeEl({ id: "far", x: 5000, y: 5000 });
    const vp = { x: 0, y: 0, zoom: 1 };
    const ids = visibleElements([inView, near, far], vp, { width: 800, height: 600 }, 200).map((e) => e.id);
    expect(ids).toContain("in");
    expect(ids).toContain("near");
    expect(ids).not.toContain("far");
  });
});

describe("rotatedBounds", () => {
  it("matches the plain box when unrotated", () => {
    expect(rotatedBounds(makeEl({ x: 10, y: 20 }))).toEqual({ x: 10, y: 20, w: 100, h: 50 });
  });

  it("swaps extents around the center at 90 degrees", () => {
    const b = rotatedBounds(makeEl({ rotation: 90 }));
    expect(b.x).toBeCloseTo(25);
    expect(b.y).toBeCloseTo(-25);
    expect(b.w).toBeCloseTo(50);
    expect(b.h).toBeCloseTo(100);
  });
});

describe("connectorLineBounds", () => {
  it("bounds the drawn line between edge anchors", () => {
    const a = makeEl({ id: "a", x: 0, y: 0 });
    const b = makeEl({ id: "b", x: 300, y: 100 });
    const c = makeEl({
      id: "c",
      type: "connector",
      x: 999,
      y: 999,
      w: 200,
      h: 0,
      data: { fromId: "a", toId: "b", fromSide: "right", toSide: "left" },
    });
    expect(connectorLineBounds(c, [a, b, c])).toEqual({ x: 100, y: 25, w: 200, h: 100 });
  });

  it("falls back to the connector box for free endpoints", () => {
    const c = makeEl({ id: "c", type: "connector", x: 10, y: 20, w: 200, h: 0, data: {} });
    expect(connectorLineBounds(c, [c])).toEqual({ x: 10, y: 20, w: 200, h: 0 });
  });
});
