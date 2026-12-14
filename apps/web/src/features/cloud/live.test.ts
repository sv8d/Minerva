import { describe, expect, it } from "vitest";
import type { ProjectDto } from "../../lib/api";
import type { IStorageAdapter } from "../storage/types";
import { createSupabaseTransport, recordFrom, runSync } from "./sync";

// Live verification against a real PostgREST/Postgres stack (Supabase-compatible).
// Skipped unless MINERVA_SUPABASE_URL and MINERVA_SUPABASE_ANON_KEY are set, e.g.
// a local stack (embedded Postgres + PostgREST binary with supabase/schema.sql
// applied) or a hosted Supabase project with the schema applied.
const url = process.env.MINERVA_SUPABASE_URL ?? "";
const anonKey = process.env.MINERVA_SUPABASE_ANON_KEY ?? "";
const stamp = `${Date.now()}`;

function makeProject(id: string, name: string, updatedAt: number): ProjectDto {
  return { id, name, description: null, archived: false, favorite: false, createdAt: 1, updatedAt };
}

class MemoryAdapter implements IStorageAdapter {
  projects = new Map<string, ProjectDto>();
  async listProjects() { return [...this.projects.values()]; }
  async putProject(p: ProjectDto) { this.projects.set(p.id, p); }
  async deleteProject(id: string) { this.projects.delete(id); }
  async listBoards() { return []; }
  async putBoard() {}
  async deleteBoard() {}
  async listElements() { return []; }
  async replaceElements() {}
  async getIdentity() { return null; }
  async putIdentity() {}
  async deleteIdentity() {}
  async listDocs() { return []; }
  async putDoc() {}
  async deleteDoc() {}
}

describe.skipIf(!url || !anonKey)("live PostgREST transport", () => {
  it("upserts, fetches, and deletes rows on a real Postgres-backed PostgREST", async () => {
    const transport = createSupabaseTransport({ url, anonKey });
    const id = `live-${stamp}-a`;
    const record = recordFrom("projects", id, id, makeProject(id, "Live Stack", 10), 10);

    await transport.upsertRecords([record]);
    const rows = await transport.fetchTable("projects");
    const found = rows.find((r) => r.id === id);
    expect(found?.hash).toBe(record.hash);
    expect((found?.payload as ProjectDto).name).toBe("Live Stack");

    await transport.deleteRecords([{ table: "projects", id, projectId: id, boardId: null }]);
    const after = await transport.fetchTable("projects");
    expect(after.some((r) => r.id === id)).toBe(false);
  });

  it("runs a full sync round-trip against the live stack", async () => {
    const adapter = new MemoryAdapter();
    const id = `live-${stamp}-b`;
    adapter.projects.set(id, makeProject(id, "Live Round Trip", 10));
    const transport = createSupabaseTransport({ url, anonKey });

    const first = await runSync(adapter, transport, new Map(), { attempts: 1, baseDelayMs: 0 });
    expect(first.pushed).toBe(1);

    const second = await runSync(adapter, transport, first.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(second.pushed).toBe(0);
    expect(second.pulled).toBe(0);
    expect(second.conflicts).toHaveLength(0);

    await adapter.deleteProject(id);
    const third = await runSync(adapter, transport, second.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(third.pushedDeletes).toBe(1);

    const rows = await transport.fetchTable("projects");
    expect(rows.some((r) => r.id === id)).toBe(false);
  });
});
