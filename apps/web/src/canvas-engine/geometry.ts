import type { Bounds, CanvasElement, Point, Viewport } from "./types";

export function screenToWorld(v: Viewport, sx: number, sy: number): Point {
  return { x: (sx - v.x) / v.zoom, y: (sy - v.y) / v.zoom };
}

export function worldToScreen(v: Viewport, wx: number, wy: number): Point {
  return { x: wx * v.zoom + v.x, y: wy * v.zoom + v.y };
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
