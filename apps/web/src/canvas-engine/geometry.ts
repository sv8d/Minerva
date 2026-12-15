import type { Bounds, CanvasElement, Point, Viewport } from "./types";

export function screenToWorld(v: Viewport, sx: number, sy: number): Point {
  return { x: (sx - v.x) / v.zoom, y: (sy - v.y) / v.zoom };
}

export function worldToScreen(v: Viewport, wx: number, wy: number): Point {
  return { x: wx * v.zoom + v.x, y: wy * v.zoom + v.y };
}

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** CSS-ready screen rectangle for a world-space bounds (for overlays). */
export function toScreenRect(v: Viewport, b: Bounds): ScreenRect {
  const origin = worldToScreen(v, b.x, b.y);
  return {
    left: origin.x,
    top: origin.y,
    width: b.w * v.zoom,
    height: b.h * v.zoom,
  };
}

export function elementBounds(el: CanvasElement): Bounds {
  return {
    x: Math.min(el.x, el.x + el.w),
    y: Math.min(el.y, el.y + el.h),
    w: Math.abs(el.w),
    h: Math.abs(el.h),
  };
}

export function unionBounds(elements: CanvasElement[]): Bounds | null {
  if (elements.length === 0) return null;
  const boxes = elements.map(elementBounds);
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: right - x, h: bottom - y };
}

export function unionBoundsOf(
  elements: CanvasElement[],
  boundsOf: (el: CanvasElement) => Bounds
): Bounds | null {
  if (elements.length === 0) return null;
  const boxes = elements.map(boundsOf);
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  return { x, y, w: right - x, h: bottom - y };
}

/** Axis-aligned bounds of the element's *rotated* rectangle. */
export function rotatedBounds(el: CanvasElement): Bounds {
  const c = centerOf(el);
  const corners = [
    { x: el.x, y: el.y },
    { x: el.x + el.w, y: el.y },
    { x: el.x, y: el.y + el.h },
    { x: el.x + el.w, y: el.y + el.h },
  ].map((p) => rotatePoint(p, c, el.rotation));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function pointInBounds(p: Point, b: Bounds, padding = 0): boolean {
  return (
    p.x >= b.x - padding &&
    p.x <= b.x + b.w + padding &&
    p.y >= b.y - padding &&
    p.y <= b.y + b.h + padding
  );
}

export function rectsIntersect(a: Bounds, b: Bounds): boolean {
  return !(
    a.x + a.w < b.x ||
    b.x + b.w < a.x ||
    a.y + a.h < b.y ||
    b.y + b.h < a.y
  );
}

export function centerOf(el: CanvasElement): Point {
  return { x: el.x + el.w / 2, y: el.y + el.h / 2 };
}

export function rotatePoint(p: Point, center: Point, degrees: number): Point {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

export const MIN_ELEMENT_SIZE = 20;

export interface ElementBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Rotation-aware resize: `world` is the current pointer position, `handle`
 * one of nw/n/ne/e/se/s/sw/w. The pointer delta is rotated into the
 * element's local frame, sizes are clamped, and the opposite anchor point
 * stays fixed in world space. At rotation 0 this matches plain AABB resize.
 */
export function resizeElement(el: CanvasElement, handle: string, world: Point): ElementBox {
  const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  const rad = (el.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const center = centerOf(el);

  const rotate = (lx: number, ly: number): Point => ({
    x: lx * cos - ly * sin,
    y: lx * sin + ly * cos,
  });

  // Where the grabbed handle sits in world space at interaction start.
  const startOffset = rotate((sx * el.w) / 2, (sy * el.h) / 2);
  const startWorld = { x: center.x + startOffset.x, y: center.y + startOffset.y };

  // Pointer delta, rotated back into the element's local frame.
  const dxw = world.x - startWorld.x;
  const dyw = world.y - startWorld.y;
  const dxl = dxw * cos + dyw * sin;
  const dyl = -dxw * sin + dyw * cos;

  const w = Math.max(MIN_ELEMENT_SIZE, el.w + sx * dxl);
  const h = Math.max(MIN_ELEMENT_SIZE, el.h + sy * dyl);

  // Anchor (opposite handle) stays fixed in world space.
  const anchorOffset = rotate((-sx * el.w) / 2, (-sy * el.h) / 2);
  const anchor = { x: center.x + anchorOffset.x, y: center.y + anchorOffset.y };
  const newOffset = rotate((sx * w) / 2, (sy * h) / 2);
  const newCenter = { x: anchor.x + newOffset.x, y: anchor.y + newOffset.y };

  return { x: newCenter.x - w / 2, y: newCenter.y - h / 2, w, h };
}

/** Elements whose bounds intersect the viewport (plus margin), for render culling. */
export function visibleElements(
  elements: CanvasElement[],
  viewport: Viewport,
  size: { width: number; height: number },
  margin = 200
): CanvasElement[] {
  const b: Bounds = {
    x: -viewport.x / viewport.zoom - margin,
    y: -viewport.y / viewport.zoom - margin,
    w: size.width / viewport.zoom + margin * 2,
    h: size.height / viewport.zoom + margin * 2,
  };
  return elements.filter((el) =>
    rectsIntersect(
      el.type === "connector" ? connectorLineBounds(el, elements) : rotatedBounds(el),
      b
    )
  );
}

export type ConnectorSide = "center" | "top" | "right" | "bottom" | "left";

export const CONNECTOR_SIDES: ConnectorSide[] = ["center", "top", "right", "bottom", "left"];

export function normalizeConnectorSide(value: unknown): ConnectorSide {
  return typeof value === "string" && (CONNECTOR_SIDES as string[]).includes(value)
    ? (value as ConnectorSide)
    : "center";
}

/** World-space point where a connector attaches to an element (rotation-aware). */
export function connectorAnchor(el: CanvasElement, side: unknown): Point {
  const normalized = normalizeConnectorSide(side);
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const local: Point =
    normalized === "top"
      ? { x: cx, y: el.y }
      : normalized === "right"
        ? { x: el.x + el.w, y: cy }
        : normalized === "bottom"
          ? { x: cx, y: el.y + el.h }
          : normalized === "left"
            ? { x: el.x, y: cy }
            : { x: cx, y: cy };
  return rotatePoint(local, { x: cx, y: cy }, el.rotation);
}

/** Bounds of the drawn connector line (endpoint anchors), for overlays/hit-testing. */
export function connectorLineBounds(el: CanvasElement, elements: CanvasElement[]): Bounds {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const fromEl = typeof el.data.fromId === "string" ? byId.get(el.data.fromId) : undefined;
  const toEl = typeof el.data.toId === "string" ? byId.get(el.data.toId) : undefined;
  const from = fromEl ? connectorAnchor(fromEl, el.data.fromSide) : { x: el.x, y: el.y };
  const to = toEl ? connectorAnchor(toEl, el.data.toSide) : { x: el.x + el.w, y: el.y + el.h };
  const x = Math.min(from.x, to.x);
  const y = Math.min(from.y, to.y);
  return { x, y, w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) };
}
