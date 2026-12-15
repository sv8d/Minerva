import { describe, expect, it } from "vitest";
import { BRIEF_SECTIONS, BLUEPRINT_SECTIONS, defaultDocSections } from "./sections";
import { parseDocSection, parseIdentity } from "./schemas";
import { buildDocsMarkdown } from "./exportDocs";
import type { DocDto, ProjectIdentityDto } from "./api";

const identity: ProjectIdentityDto = {
  name: "Aurora",
  tagline: "Plan creatively",
  description: "A planning app",
  personality: "Warm",
  palette: [{ name: "Primary", hex: "#c2410c" }],
  typography: {
    headingFont: "Inter",
    bodyFont: "Inter",
    personality: "Neutral",
    usage: "UI text",
    rationale: "Readable",
  },
  logoRefs: ["logo.png"],
  visualDirection: "Calm grid",
  updatedAt: 1,
};

const docs: DocDto[] = [
  { id: "d1", projectId: "p1", kind: "brief", title: "Overview", content: "The overview.", updatedAt: 1 },
  { id: "d2", projectId: "p1", kind: "blueprint", title: "Overview", content: "The blueprint overview.", updatedAt: 2 },
];

describe("Phase 5 sections", () => {
  it("defines 14 brief and 14 blueprint sections", () => {
    expect(BRIEF_SECTIONS).toHaveLength(14);
    expect(BLUEPRINT_SECTIONS).toHaveLength(14);
    expect(defaultDocSections()).toHaveLength(28);
  });
});

describe("Phase 5 identity parsing", () => {
  it("parses a valid identity", () => {
    const parsed = parseIdentity(identity);
    expect(parsed.name).toBe("Aurora");
    expect(parsed.palette[0].hex).toBe("#c2410c");
  });

  it("rejects an identity without a name", () => {
    expect(() => parseIdentity({ ...identity, name: "" })).toThrow();
  });
});

describe("Phase 5 doc section parsing", () => {
  it("parses fenced JSON responses", () => {
    const result = parseDocSection("```json\n{\"content\": \"# New\"}\n```");
    expect(result.content).toBe("# New");
  });

  it("rejects a response without a content string", () => {
    expect(() => parseDocSection("{\"content\": \"\"}")).toThrow();
  });
});

describe("Phase 5 docs markdown", () => {
  it("renders identity and doc sections", () => {
    const md = buildDocsMarkdown(identity, docs);
    expect(md).toContain("# Aurora");
    expect(md).toContain("- **Tagline:** Plan creatively");
    expect(md).toContain("### Overview");
    expect(md).toContain("The overview.");
    expect(md).toContain("## Product brief");
    expect(md).toContain("## Development blueprint");
    expect(md).toContain("The blueprint overview.");
  });
});
