import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { ElementDto } from "../../lib/api";
import { IndexedDbAdapter } from "./IndexedDbAdapter";

const stamp = `${Date.now()}`;
let counter = 0;
function uniq(prefix: string): string {
  counter += 1;
  return `${prefix}-${stamp}-${counter}`;
}

function makeElement(id: string, boardId: string): ElementDto {
  return {
    id, boardId, type: "note", x: 1, y: 2, w: 100, h: 80, rotation: 0, opacity: 1,
    parentId: null, z: 0, data: JSON.stringify({ text: "hello" }), createdAt: 1, updatedAt: 2,
  };
}

describe("IndexedDbAdapter", () => {
  it("round-trips projects, boards, and elements", async () => {
    const adapter = new IndexedDbAdapter();
    const projectId = uniq("project");
    const boardId = uniq("board");
    const board2Id = uniq("board");

    await adapter.putProject({
      id: projectId, name: "Aurora", description: null, archived: false, favorite: true,
      createdAt: 1, updatedAt: 2,
    });
    await adapter.putBoard({ id: boardId, projectId, name: "Main", createdAt: 1, updatedAt: 2 });
    await adapter.putBoard({ id: board2Id, projectId, name: "Alt", createdAt: 1, updatedAt: 2 });
    await adapter.replaceElements(boardId, [makeElement(uniq("el"), boardId)]);
    await adapter.replaceElements(board2Id, [makeElement(uniq("el"), board2Id), makeElement(uniq("el"), board2Id)]);

    const projects = await adapter.listProjects();
    expect(projects.some((p) => p.id === projectId && p.name === "Aurora")).toBe(true);

    const boards = await adapter.listBoards(projectId);
    expect(boards).toHaveLength(2);

    const mainElements = await adapter.listElements(boardId);
    expect(mainElements).toHaveLength(1);
    expect(mainElements[0].boardId).toBe(boardId);

    const altElements = await adapter.listElements(board2Id);
    expect(altElements).toHaveLength(2);

    // replaceElements swaps the whole set for the board.
    await adapter.replaceElements(boardId, []);
    expect(await adapter.listElements(boardId)).toHaveLength(0);

    await adapter.deleteBoard(boardId);
    expect(await adapter.listBoards(projectId)).toHaveLength(1);

    await adapter.deleteProject(projectId);
    const afterDelete = await adapter.listProjects();
    expect(afterDelete.some((p) => p.id === projectId)).toBe(false);
  });

  it("round-trips identity and docs", async () => {
    const adapter = new IndexedDbAdapter();
    const projectId = uniq("project");

    expect(await adapter.getIdentity(projectId)).toBeNull();

    await adapter.putIdentity(projectId, {
      name: "Aurora", tagline: "Plan", description: "Desc", personality: "Warm",
      palette: [{ name: "Primary", hex: "#c2410c" }], logoRefs: ["logo.png"], visualDirection: "Calm", updatedAt: 5,
      typography: { headingFont: "Inter", bodyFont: "Inter", personality: "Neutral", usage: "UI", rationale: "Readable" },
    });
    const identity = await adapter.getIdentity(projectId);
    expect(identity?.name).toBe("Aurora");
    expect(identity?.palette[0].hex).toBe("#c2410c");

    await adapter.deleteIdentity(projectId);
    expect(await adapter.getIdentity(projectId)).toBeNull();

    const docId = uniq("doc");
    await adapter.putDoc({ id: docId, projectId, kind: "brief", title: "Overview", content: "# Hi", updatedAt: 3 });
    const docs = await adapter.listDocs(projectId);
    expect(docs).toHaveLength(1);
    expect(docs[0].content).toBe("# Hi");

    await adapter.deleteDoc(projectId, docId);
    expect(await adapter.listDocs(projectId)).toHaveLength(0);
  });
});
