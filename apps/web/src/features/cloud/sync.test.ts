import { describe, expect, it } from "vitest";
import type { BoardDto, ElementDto, ProjectDto } from "../../lib/api";
import type { DocDto, ProjectIdentityDto } from "../docs/api";
import type { IStorageAdapter } from "../storage/types";
import {
  buildLocalRecords,
  hashValue,
  planSync,
  recordFrom,
  recordToBase,
  resolveConflict,
  resolveRestBase,
  runSync,
  stableStringify,
  withRetry,
  type BaseRecord,
  type CloudTransport,
  type DeleteOp,
  type RemoteRecord,
  type SyncRecord,
} from "./sync";

function makeProject(id: string, name: string, updatedAt: number): ProjectDto {
  return { id, name, description: null, archived: false, favorite: false, createdAt: 1, updatedAt };
}

function makeBoard(id: string, projectId: string, name: string, updatedAt: number): BoardDto {
  return { id, projectId, name, createdAt: 1, updatedAt };
}

function makeElement(id: string, boardId: string, updatedAt: number): ElementDto {
  return {
    id, boardId, type: "note", x: 0, y: 0, w: 100, h: 80, rotation: 0, opacity: 1,
    parentId: null, z: 0, data: JSON.stringify({ text: "hi" }), createdAt: 1, updatedAt,
  };
}

const identity: ProjectIdentityDto = {
  name: "Aurora", tagline: "Plan", description: null, personality: "Warm",
  palette: [], logoRefs: [], visualDirection: "", updatedAt: 0,
  typography: { headingFont: "", bodyFont: "", personality: "", usage: "", rationale: "" },
};

class FakeAdapter implements IStorageAdapter {
  projects = new Map<string, ProjectDto>();
  boards = new Map<string, BoardDto>();
  elements = new Map<string, ElementDto[]>();
  identities = new Map<string, ProjectIdentityDto>();
  docs = new Map<string, DocDto[]>();

  async listProjects() { return [...this.projects.values()]; }
  async putProject(p: ProjectDto) { this.projects.set(p.id, p); }
  async deleteProject(id: string) { this.projects.delete(id); }
  async listBoards(projectId: string) { return [...this.boards.values()].filter((b) => b.projectId === projectId); }
  async putBoard(b: BoardDto) { this.boards.set(b.id, b); }
  async deleteBoard(id: string) { this.boards.delete(id); }
  async listElements(boardId: string) { return this.elements.get(boardId) ?? []; }
  async replaceElements(boardId: string, elements: ElementDto[]) { this.elements.set(boardId, elements); }
  async getIdentity(projectId: string) { return this.identities.get(projectId) ?? null; }
  async putIdentity(projectId: string, i: ProjectIdentityDto) { this.identities.set(projectId, i); }
  async deleteIdentity(projectId: string) { this.identities.delete(projectId); }
  async listDocs(projectId: string) { return this.docs.get(projectId) ?? []; }
  async putDoc(doc: DocDto) {
    const list = (this.docs.get(doc.projectId) ?? []).filter((d) => d.id !== doc.id);
    list.push(doc);
    this.docs.set(doc.projectId, list);
  }
  async deleteDoc(projectId: string, id: string) {
    this.docs.set(projectId, (this.docs.get(projectId) ?? []).filter((d) => d.id !== id));
  }
}

class FakeTransport implements CloudTransport {
  store = new Map<string, RemoteRecord & { table: string }>();

  async fetchTable(table: string): Promise<RemoteRecord[]> {
    return [...this.store.values()]
      .filter((r) => r.table === table)
      .map(({ table: _t, ...rest }) => rest);
  }

  async upsertRecords(records: SyncRecord[]): Promise<void> {
    for (const r of records) {
      this.store.set(`${r.table}:${r.id}`, {
        table: r.table, id: r.id, projectId: r.projectId, payload: r.payload, hash: r.hash, updatedAt: r.updatedAt,
      });
    }
  }

  async deleteRecords(ops: DeleteOp[]): Promise<void> {
    for (const op of ops) {
      this.store.delete(`${op.table}:${op.id}`);
    }
  }

  deleteRemote(table: string, id: string) {
    this.store.delete(`${table}:${id}`);
  }

  seedRemote(record: SyncRecord) {
    this.store.set(`${record.table}:${record.id}`, {
      table: record.table, id: record.id, projectId: record.projectId,
      payload: record.payload, hash: record.hash, updatedAt: record.updatedAt,
    });
  }
}

describe("stable hashing", () => {
  it("is key-order independent", () => {
    expect(stableStringify({ b: 1, a: { d: 4, c: 3 } })).toBe(stableStringify({ a: { c: 3, d: 4 }, b: 1 }));
    expect(hashValue({ b: 1, a: 2 })).toBe(hashValue({ a: 2, b: 1 }));
  });

  it("changes when content changes", () => {
    expect(hashValue({ name: "A" })).not.toBe(hashValue({ name: "B" }));
  });
});

function baseMapOf(...records: SyncRecord[]): Map<string, BaseRecord> {
  return new Map(records.map((r) => [`${r.table}:${r.id}`, recordToBase(r)]));
}

describe("resolveRestBase", () => {
  it("appends /rest/v1 for hosted Supabase URLs", () => {
    expect(resolveRestBase("https://abc.supabase.co")).toBe("https://abc.supabase.co/rest/v1");
    expect(resolveRestBase("https://abc.supabase.co/")).toBe("https://abc.supabase.co/rest/v1");
  });

  it("keeps an explicit /rest/v1 suffix", () => {
    expect(resolveRestBase("https://abc.supabase.co/rest/v1")).toBe("https://abc.supabase.co/rest/v1");
    expect(resolveRestBase("https://abc.supabase.co/rest/v1/")).toBe("https://abc.supabase.co/rest/v1");
  });

  it("uses bare local PostgREST at the root", () => {
    expect(resolveRestBase("http://127.0.0.1:33000")).toBe("http://127.0.0.1:33000");
    expect(resolveRestBase("http://localhost:3000/")).toBe("http://localhost:3000");
  });
});

describe("planSync", () => {
  it("pushes local-only records and pulls remote-only records", () => {
    const local = [recordFrom("projects", "p1", "p1", makeProject("p1", "A", 10), 10)];
    const remote = [recordFrom("projects", "p2", "p2", makeProject("p2", "B", 10), 10)];
    const plan = planSync(local, remote, new Map());
    expect(plan.push.map((r) => r.id)).toEqual(["p1"]);
    expect(plan.pull.map((r) => r.id)).toEqual(["p2"]);
    expect(plan.conflicts).toHaveLength(0);
  });

  it("pulls when only the remote side changed since base", () => {
    const base = recordFrom("projects", "p1", "p1", makeProject("p1", "A", 10), 10);
    const local = [base];
    const remote = [recordFrom("projects", "p1", "p1", makeProject("p1", "A2", 20), 20)];
    const plan = planSync(local, remote, baseMapOf(base));
    expect(plan.pull).toHaveLength(1);
    expect(plan.conflicts).toHaveLength(0);
  });

  it("flags a conflict when both sides changed since base", () => {
    const base = recordFrom("projects", "p1", "p1", makeProject("p1", "A", 10), 10);
    const local = [recordFrom("projects", "p1", "p1", makeProject("p1", "Local", 20), 20)];
    const remote = [recordFrom("projects", "p1", "p1", makeProject("p1", "Remote", 30), 30)];
    const plan = planSync(local, remote, baseMapOf(base));
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.push).toHaveLength(0);
    expect(plan.pull).toHaveLength(0);
  });

  it("flags a conflict when there is no base and hashes differ", () => {
    const local = [recordFrom("projects", "p1", "p1", makeProject("p1", "Local", 20), 20)];
    const remote = [recordFrom("projects", "p1", "p1", makeProject("p1", "Remote", 30), 30)];
    const plan = planSync(local, remote, new Map());
    expect(plan.conflicts).toHaveLength(1);
  });
});

describe("withRetry", () => {
  it("succeeds after transient failures", async () => {
    let calls = 0;
    const result = await withRetry(async () => {
      calls += 1;
      if (calls < 3) throw new Error("flaky");
      return "ok";
    }, { attempts: 3, baseDelayMs: 0 });
    expect(result).toBe("ok");
    expect(calls).toBe(3);
  });

  it("throws after exhausting attempts", async () => {
    let calls = 0;
    await expect(withRetry(async () => {
      calls += 1;
      throw new Error("down");
    }, { attempts: 2, baseDelayMs: 0 })).rejects.toThrow("down");
    expect(calls).toBe(2);
  });
});

describe("runSync end to end (fake adapter + transport)", () => {
  it("pushes, pulls, detects conflicts, and resolves them", async () => {
    const adapter = new FakeAdapter();
    adapter.projects.set("p1", makeProject("p1", "Aurora", 10));
    adapter.boards.set("b1", makeBoard("b1", "p1", "Main", 10));
    adapter.elements.set("b1", [makeElement("e1", "b1", 10)]);
    adapter.identities.set("p1", identity);

    const transport = new FakeTransport();
    const first = await runSync(adapter, transport, new Map(), { attempts: 1, baseDelayMs: 0 });
    expect(first.pushed).toBe(4); // project, board, element, identity
    expect(first.pulled).toBe(0);
    expect(first.conflicts).toHaveLength(0);
    expect(transport.store.size).toBe(4);

    // Remote-only change -> pull applies it locally.
    transport.seedRemote(recordFrom("projects", "p1", "p1", makeProject("p1", "Aurora Remote", 20), 20));
    const second = await runSync(adapter, transport, first.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(second.pulled).toBe(1);
    expect(adapter.projects.get("p1")?.name).toBe("Aurora Remote");

    // Both sides change -> conflict, nothing auto-applied.
    adapter.projects.set("p1", makeProject("p1", "Aurora Local", 30));
    transport.seedRemote(recordFrom("projects", "p1", "p1", makeProject("p1", "Aurora Cloud", 40), 40));
    const third = await runSync(adapter, transport, second.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(third.conflicts).toHaveLength(1);
    // Conflict is not auto-applied: local keeps its own edit until resolved.
    expect(adapter.projects.get("p1")?.name).toBe("Aurora Local");

    // Resolve with remote -> local takes the cloud version.
    const conflict = third.conflicts[0];
    const nextBase = await resolveConflict(adapter, transport, conflict, "remote", third.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(adapter.projects.get("p1")?.name).toBe("Aurora Cloud");
    expect(nextBase.get(conflict.key)?.hash).toBe(conflict.remote!.hash);

    // Resolve with local (fresh conflict) -> cloud takes the local version.
    const localRec = recordFrom("projects", "p1", "p1", makeProject("p1", "Aurora Final", 50), 50);
    const remoteRec = recordFrom("projects", "p1", "p1", makeProject("p1", "Aurora Other", 60), 60);
    const synthetic: Parameters<typeof resolveConflict>[2] = {
      key: "projects:p1", table: "projects", id: "p1", local: localRec, remote: remoteRec,
    };
    await resolveConflict(adapter, transport, synthetic, "local", nextBase, { attempts: 1, baseDelayMs: 0 });
    const stored = transport.store.get("projects:p1");
    expect((stored?.payload as ProjectDto).name).toBe("Aurora Final");
  });

  it("buildLocalRecords covers every table", async () => {
    const adapter = new FakeAdapter();
    adapter.projects.set("p1", makeProject("p1", "Aurora", 10));
    adapter.boards.set("b1", makeBoard("b1", "p1", "Main", 10));
    adapter.elements.set("b1", [makeElement("e1", "b1", 10)]);
    adapter.identities.set("p1", identity);
    adapter.docs.set("p1", [
      { id: "d1", projectId: "p1", kind: "brief", title: "Overview", content: "", updatedAt: 5 },
    ]);
    const records = await buildLocalRecords(adapter);
    const tables = records.map((r) => r.table).sort();
    expect(tables).toEqual(["boards", "docs", "elements", "project_identity", "projects"]);
  });
});

describe("planSync deletions (tombstones)", () => {
  it("propagates a local deletion when the remote side is unchanged", () => {
    const base = recordFrom("projects", "p1", "p1", makeProject("p1", "A", 10), 10);
    const plan = planSync([], [base], baseMapOf(base));
    expect(plan.pushDeletes).toHaveLength(1);
    expect(plan.pushDeletes[0].id).toBe("p1");
    expect(plan.baseUpdates.has("projects:p1")).toBe(false);
    expect(plan.conflicts).toHaveLength(0);
  });

  it("accepts a remote deletion when the local side is unchanged", () => {
    const base = recordFrom("projects", "p1", "p1", makeProject("p1", "A", 10), 10);
    const plan = planSync([base], [], baseMapOf(base));
    expect(plan.pullDeletes).toHaveLength(1);
    expect(plan.baseUpdates.has("projects:p1")).toBe(false);
  });

  it("flags delete-vs-edit as a conflict", () => {
    const base = recordFrom("projects", "p1", "p1", makeProject("p1", "A", 10), 10);
    const edited = recordFrom("projects", "p1", "p1", makeProject("p1", "Edited", 20), 20);
    const plan = planSync([edited], [], baseMapOf(base));
    expect(plan.conflicts).toHaveLength(1);
    expect(plan.conflicts[0].remote).toBeNull();
    expect(plan.conflicts[0].local?.id).toBe("p1");
    expect(plan.pullDeletes).toHaveLength(0);
  });
});

describe("runSync deletions end to end", () => {
  it("propagates a local delete to the transport and forgets the base", async () => {
    const adapter = new FakeAdapter();
    adapter.projects.set("p1", makeProject("p1", "Aurora", 10));
    const transport = new FakeTransport();
    const first = await runSync(adapter, transport, new Map(), { attempts: 1, baseDelayMs: 0 });
    expect(first.pushed).toBe(1);

    await adapter.deleteProject("p1");
    const second = await runSync(adapter, transport, first.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(second.pushedDeletes).toBe(1);
    expect(transport.store.has("projects:p1")).toBe(false);
    expect(second.baseHashes.has("projects:p1")).toBe(false);
  });

  it("applies a remote delete locally", async () => {
    const adapter = new FakeAdapter();
    adapter.projects.set("p1", makeProject("p1", "Aurora", 10));
    const transport = new FakeTransport();
    const first = await runSync(adapter, transport, new Map(), { attempts: 1, baseDelayMs: 0 });

    transport.deleteRemote("projects", "p1");
    const second = await runSync(adapter, transport, first.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(second.pulledDeletes).toBe(1);
    expect(adapter.projects.has("p1")).toBe(false);
  });

  it("surfaces delete-vs-edit and resolves it", async () => {
    const adapter = new FakeAdapter();
    adapter.projects.set("p1", makeProject("p1", "Aurora", 10));
    const transport = new FakeTransport();
    const first = await runSync(adapter, transport, new Map(), { attempts: 1, baseDelayMs: 0 });

    adapter.projects.set("p1", makeProject("p1", "Aurora Edited", 20));
    transport.deleteRemote("projects", "p1");
    const second = await runSync(adapter, transport, first.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(second.conflicts).toHaveLength(1);
    expect(second.conflicts[0].remote).toBeNull();
    expect(adapter.projects.has("p1")).toBe(true);

    const nextBase = await resolveConflict(adapter, transport, second.conflicts[0], "remote", second.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(adapter.projects.has("p1")).toBe(false);
    expect(nextBase.has("projects:p1")).toBe(false);
  });
});
