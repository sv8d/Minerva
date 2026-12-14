export type ElementType =
  | "image"
  | "note"
  | "text"
  | "swatch"
  | "link"
  | "shape"
  | "connector"
  | "frame";

export type Appearance = "studio" | "canvas" | "board";

export type Tool =
  | "select"
  | "pan"
  | "note"
  | "text"
  | "swatch"
  | "shape"
  | "link"
  | "frame"
  | "connector";

export interface CanvasElement {
  id: string;
  boardId: string;
  type: ElementType;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  parentId: string | null;
  z: number;
  data: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}
