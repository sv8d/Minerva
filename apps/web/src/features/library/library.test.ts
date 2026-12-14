import { describe, expect, it } from "vitest";
import { deserializeTags, parseTags, serializeTags, type LibraryItemDto } from "./api";
import { libraryItemToInsert } from "./insert";

function item(partial: Partial<LibraryItemDto>): LibraryItemDto {
  return {
    id: "lib1",
    projectId: "p1",
    kind: "link",
    title: "Reference",
    url: null,
    assetPath: null,
    tags: "[]",
    createdAt: 1,
    ...partial,
  };
}

describe("library tags", () => {
  it("parses comma-separated tags and round-trips through JSON", () => {
    const tags = parseTags(" typography, dashboard ,, grids ");
    expect(tags).toEqual(["typography", "dashboard", "grids"]);
    expect(deserializeTags(serializeTags(tags))).toEqual(tags);
  });

  it("tolerates malformed stored tags", () => {
    expect(deserializeTags("not json")).toEqual([]);
    expect(deserializeTags('["a", 1, "b"]')).toEqual(["a", "b"]);
  });
});

describe("libraryItemToInsert", () => {
  it("maps image items to image elements", () => {
    const insert = libraryItemToInsert(item({ kind: "image", title: "Shot", assetPath: "C:\\assets\\a.png" }));
    expect(insert.type).toBe("image");
    expect(insert.data.assetPath).toBe("C:\\assets\\a.png");
    expect(insert.data.caption).toBe("Shot");
  });

  it("maps link items to web reference elements with tag descriptions", () => {
    const insert = libraryItemToInsert(
      item({ kind: "link", title: "Site", url: "https://example.com", tags: serializeTags(["ui", "grid"]) })
    );
    expect(insert.type).toBe("link");
    expect(insert.data.title).toBe("Site");
    expect(insert.data.url).toBe("https://example.com");
    expect(insert.data.description).toBe("ui, grid");
  });

  it("maps note items to sticky notes, appending the URL when present", () => {
    expect(libraryItemToInsert(item({ kind: "note", title: "Idea" })).data.text).toBe("Idea");
    expect(
      libraryItemToInsert(item({ kind: "note", title: "Idea", url: "https://example.com" })).data.text
    ).toBe("Idea\nhttps://example.com");
  });
});
