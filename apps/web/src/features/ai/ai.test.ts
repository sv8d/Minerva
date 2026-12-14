import { describe, expect, it } from "vitest";
import { buildProjectContext } from "./context";
import { mergeDirections, type DirectionItem } from "./directions";
import { parseSuggestion } from "./schemas";
import type { CanvasElement } from "../../canvas-engine/types";

describe("AI structured outputs", () => {
  it("parses JSON fenced responses and validates palette shape", () => {
    const result = parseSuggestion("palette", JSON.stringify({
      colors: [
        { name: "Primary", hex: "#c2410c" },
        { name: "Secondary", hex: "#292524" },
        { name: "Accent", hex: "#f2dfa8" },
      ],
      rationale: "Warm and restrained",
    }));
    expect(result).toHaveProperty("colors");
  });

  it("rejects malformed suggestions", () => {
    expect(() => parseSuggestion("palette", JSON.stringify({ colors: [] }))).toThrow();
    expect(() => parseSuggestion("naming", "not json")).toThrow();
  });

  it("merges two directions with deduplicated palette", () => {
    const a: DirectionItem = {
      name: "Aurora", description: "Calm", personality: "Serene", palette: ["#111111", "#222222"],
      typography: "Serif", uiDirection: "Calm layout", rationale: "a",
    };
    const b: DirectionItem = {
      name: "Ember", description: "Bold", personality: "Bold", palette: ["#222222", "#333333"],
      typography: "Grotesk", uiDirection: "Bold layout", rationale: "b",
    };
    const m = mergeDirections(a, b);
    expect(m.name).toBe("Aurora + Ember");
    expect(m.palette).toEqual(["#111111", "#222222", "#333333"]);
    expect(m.typography).toBe("Serif / Grotesk");
  });

  it("prepares compact project context with annotations and decisions", () => {
    const el: CanvasElement = {
      id: "e1", boardId: "b1", type: "image", x: 0, y: 0, w: 10, h: 10,
      rotation: 0, opacity: 1, parentId: null, z: 0,
      data: { caption: "Reference", annotation: "Love the typography" },
      createdAt: 0, updatedAt: 0,
    };
    const context = buildProjectContext(
      { id: "p1", name: "Aurora", description: "A planning app", archived: false, favorite: false, createdAt: 0, updatedAt: 0 },
      [el],
      [{ id: "d1", projectId: "p1", kind: "palette", payload: '{"colors":[]}', createdAt: 0 }]
    );
    expect(context).toContain("Aurora");
    expect(context).toContain("Love the typography");
    expect(context).toContain("acceptedDecisions");
  });
});
