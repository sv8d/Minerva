import { describe, expect, it } from "vitest";
import { buildSvg } from "./export";
import type { CanvasElement } from "../../canvas-engine/types";

const base = {
  boardId: "b",
  rotation: 0,
  opacity: 1,
  parentId: null,
  z: 0,
  createdAt: 0,
  updatedAt: 0,
};

function el(id: string, type: CanvasElement["type"], data: Record<string, unknown>): CanvasElement {
  return { ...base, id, type, x: 10, y: 20, w: 180, h: 120, data };
}

describe("board export", () => {
  it("builds an SVG containing note text", async () => {
    const result = await buildSvg({
      elements: [el("n1", "note", { text: "Hello & welcome", color: "#f2dfa8" })],
      selection: [],
      appearance: "studio",
      projectName: "Test",
      boardName: "Board",
    });
    expect(result.width).toBeGreaterThan(180);
    expect(result.svg).toContain("Hello &amp; welcome");
    expect(result.svg).toContain("#f2dfa8");
  });

  it("respects selection-only export", async () => {
    const result = await buildSvg({
      elements: [
        el("n1", "note", { text: "included" }),
        el("n2", "note", { text: "excluded" }),
      ],
      selection: ["n1"],
      appearance: "canvas",
      projectName: "Test",
      boardName: "Board",
      selectionOnly: true,
    });
    expect(result.svg).toContain("included");
    expect(result.svg).not.toContain("excluded");
  });
});
