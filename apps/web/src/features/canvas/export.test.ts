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

  it("anchors connectors to element edges when sides are set", async () => {
    const from = { ...el("a", "note", { text: "A" }), x: 0, y: 0, w: 100, h: 50 };
    const to = { ...el("b", "note", { text: "B" }), x: 300, y: 0, w: 100, h: 50 };
    const connector = {
      ...el("c", "connector", { fromId: "a", toId: "b", fromSide: "right", toSide: "left" }),
      x: 0, y: 0, w: 0, h: 0,
    };
    const result = await buildSvg({
      elements: [from, to, connector],
      selection: [],
      appearance: "canvas",
      projectName: "Test",
      boardName: "Board",
    });
    // from.right = (100, 25), to.left = (300, 25)
    expect(result.svg).toContain('x1="100"');
    expect(result.svg).toContain('y1="25"');
    expect(result.svg).toContain('x2="300"');
    expect(result.svg).toContain('y2="25"');
  });

  it("embeds inline data-URI images without assetPath", async () => {
    const tinyPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";
    const result = await buildSvg({
      elements: [el("img1", "image", { src: tinyPng, caption: "Legacy" })],
      selection: [],
      appearance: "canvas",
      projectName: "Test",
      boardName: "Board",
    });
    expect(result.svg).toContain("data:image/png;base64,");
    expect(result.svg).toContain("Legacy");
  });

  it("defaults connectors to element centers without sides", async () => {
    const from = { ...el("a", "note", { text: "A" }), x: 0, y: 0, w: 100, h: 50 };
    const to = { ...el("b", "note", { text: "B" }), x: 300, y: 0, w: 100, h: 50 };
    const connector = {
      ...el("c", "connector", { fromId: "a", toId: "b" }),
      x: 0, y: 0, w: 0, h: 0,
    };
    const result = await buildSvg({
      elements: [from, to, connector],
      selection: [],
      appearance: "canvas",
      projectName: "Test",
      boardName: "Board",
    });
    expect(result.svg).toContain('x1="50"');
    expect(result.svg).toContain('x2="350"');
  });
});
