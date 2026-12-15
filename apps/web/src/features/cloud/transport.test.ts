import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ProjectDto } from "../../lib/api";
import type { IStorageAdapter } from "../storage/types";
import { createSupabaseTransport, recordFrom, runSync } from "./sync";

interface Row {
  id: string;
  project_id: string | null;
  payload: unknown;
  hash: string;
  updated_at: number;
}

const tables = new Map<string, Map<string, Row>>();
const EXPECTED_KEY = "test-anon-key";

function tableRows(table: string): Map<string, Row> {
  let rows = tables.get(table);
  if (!rows) {
    rows = new Map();
    tables.set(table, rows);
  }
  return rows;
}

let server: Server;
let baseUrl = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const match = url.pathname.match(/^(?:\/rest\/v1)?\/([a-z_]+)$/);
    if (!match) {
      res.writeHead(404).end("{}");
      return;
    }
    const table = match[1];
    if (req.headers.apikey !== EXPECTED_KEY) {
      res.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ message: "Invalid API key" }));
      return;
    }
    const rows = tableRows(table);

    if (req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify([...rows.values()]));
      return;
    }

    if (req.method === "POST") {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Row[];
        for (const row of body) rows.set(row.id, row);
        res.writeHead(201).end("");
      });
      return;
    }

    if (req.method === "DELETE") {
      const filter = url.searchParams.get("id") ?? "";
      const inner = filter.match(/^in\.\((.*)\)$/)?.[1] ?? "";
      for (const raw of inner.split(",").filter(Boolean)) {
        rows.delete(decodeURIComponent(raw));
      }
      res.writeHead(204).end("");
      return;
    }

    res.writeHead(405).end("");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("server address unavailable");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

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

describe("Supabase transport over HTTP (fake PostgREST)", () => {
  it("upserts and fetches rows through the REST wire format", async () => {
    const transport = createSupabaseTransport({ url: baseUrl, anonKey: EXPECTED_KEY });
    const record = recordFrom("projects", "hp1", "hp1", makeProject("hp1", "HTTP One", 10), 10);
    await transport.upsertRecords([record]);

    const rows = await transport.fetchTable("projects");
    const found = rows.find((r) => r.id === "hp1");
    expect(found).toBeDefined();
    expect(found?.hash).toBe(record.hash);
    expect((found?.payload as ProjectDto).name).toBe("HTTP One");
  });

  it("deletes rows by id filter", async () => {
    const transport = createSupabaseTransport({ url: baseUrl, anonKey: EXPECTED_KEY });
    await transport.upsertRecords([recordFrom("projects", "hp2", "hp2", makeProject("hp2", "HTTP Two", 10), 10)]);
    await transport.deleteRecords([{ table: "projects", id: "hp2", projectId: "hp2", boardId: null }]);

    const rows = await transport.fetchTable("projects");
    expect(rows.some((r) => r.id === "hp2")).toBe(false);
  });

  it("uses a signed-in user's access token as the bearer credential", async () => {
    const transport = createSupabaseTransport(
      { url: baseUrl, anonKey: EXPECTED_KEY },
      "user-access-token"
    );
    const record = recordFrom("projects", "auth1", "auth1", makeProject("auth1", "Auth", 10), 10);
    let seenBearer = "";
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      seenBearer = headers.get("Authorization") ?? "";
      // Forward while keeping apikey check intact.
      return origFetch(input, init);
    };
    try {
      await transport.upsertRecords([record]);
    } finally {
      globalThis.fetch = origFetch;
    }
    expect(seenBearer).toBe("Bearer user-access-token");
    expect(transport).toBeDefined();
  });

  it("surfaces HTTP errors with status", async () => {
    const transport = createSupabaseTransport({ url: baseUrl, anonKey: "wrong-key" });
    await expect(transport.fetchTable("projects")).rejects.toThrow(/401/);
  });

  it("runs a full sync round-trip over HTTP", async () => {
    const adapter = new MemoryAdapter();
    adapter.projects.set("hp3", makeProject("hp3", "Round Trip", 10));
    const transport = createSupabaseTransport({ url: baseUrl, anonKey: EXPECTED_KEY });

    const first = await runSync(adapter, transport, new Map(), { attempts: 1, baseDelayMs: 0 });
    expect(first.pushed).toBe(1);
    expect(tableRows("projects").has("hp3")).toBe(true);

    const second = await runSync(adapter, transport, first.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(second.pushed).toBe(0);
    expect(second.pulled).toBe(0);
    expect(second.conflicts).toHaveLength(0);

    await adapter.deleteProject("hp3");
    const third = await runSync(adapter, transport, second.baseHashes, { attempts: 1, baseDelayMs: 0 });
    expect(third.pushedDeletes).toBe(1);
    expect(tableRows("projects").has("hp3")).toBe(false);
  });
});
