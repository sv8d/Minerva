import type { BoardDto, ElementDto, ProjectDto } from "../../lib/api";
import type { DocDto, ProjectIdentityDto } from "../docs/api";
import type { IStorageAdapter } from "../storage/types";
import type { CloudConfigDto } from "./api";

export const SYNC_TABLES = ["projects", "boards", "elements", "project_identity", "docs"] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

export interface SyncRecord {
  table: SyncTable;
  id: string;
  projectId: string | null;
  payload: unknown;
  hash: string;
  updatedAt: number;
}

export interface RemoteRecord {
  id: string;
  projectId: string | null;
  payload: unknown;
  hash: string;
  updatedAt: number;
}

export interface Conflict {
  key: string;
  table: SyncTable;
  id: string;
  /** Null when that side deleted the record (delete-vs-edit conflict). */
  local: SyncRecord | null;
  remote: SyncRecord | null;
}

export interface BaseRecord {
  hash: string;
  projectId: string | null;
  boardId: string | null;
}

export interface DeleteOp {
  table: SyncTable;
  id: string;
  projectId: string | null;
  boardId: string | null;
}

export interface SyncPlan {
  push: SyncRecord[];
  pull: SyncRecord[];
  pushDeletes: DeleteOp[];
  pullDeletes: DeleteOp[];
  conflicts: Conflict[];
  baseUpdates: Map<string, BaseRecord>;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`);
  return `{${entries.join(",")}}`;
}

export function hashValue(value: unknown): string {
  const text = stableStringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function recordKey(table: string, id: string): string {
  return `${table}:${id}`;
}

export function recordFrom(table: SyncTable, id: string, projectId: string | null, payload: unknown, updatedAt: number): SyncRecord {
  return { table, id, projectId, payload, hash: hashValue(payload), updatedAt };
}

export async function buildLocalRecords(adapter: IStorageAdapter): Promise<SyncRecord[]> {
  const records: SyncRecord[] = [];
  const projects = await adapter.listProjects();
  for (const project of projects) {
    records.push(recordFrom("projects", project.id, project.id, project as ProjectDto, project.updatedAt));
    const boards = await adapter.listBoards(project.id);
    for (const board of boards) {
      records.push(recordFrom("boards", board.id, project.id, board as BoardDto, board.updatedAt));
      const elements = await adapter.listElements(board.id);
      for (const element of elements) {
        records.push(recordFrom("elements", element.id, project.id, element as ElementDto, element.updatedAt));
      }
    }
    const identity = await adapter.getIdentity(project.id);
    if (identity) {
      records.push(recordFrom("project_identity", project.id, project.id, identity as ProjectIdentityDto, identity.updatedAt ?? 0));
    }
    const docs = await adapter.listDocs(project.id);
    for (const doc of docs) {
      records.push(recordFrom("docs", doc.id, project.id, doc as DocDto, doc.updatedAt));
    }
  }
  return records;
}

export function recordToBase(record: SyncRecord): BaseRecord {
  return {
    hash: record.hash,
    projectId: record.projectId,
    boardId: record.table === "elements" ? ((record.payload as ElementDto).boardId ?? null) : null,
  };
}

export function deleteOpFor(record: SyncRecord): DeleteOp {
  const base = recordToBase(record);
  return { table: record.table, id: record.id, projectId: base.projectId, boardId: base.boardId };
}

export function planSync(
  local: SyncRecord[],
  remote: SyncRecord[],
  bases: Map<string, BaseRecord>
): SyncPlan {
  const localByKey = new Map(local.map((r) => [recordKey(r.table, r.id), r]));
  const remoteByKey = new Map(remote.map((r) => [recordKey(r.table, r.id), r]));
  const keys = new Set<string>([...localByKey.keys(), ...remoteByKey.keys(), ...bases.keys()]);
  const push: SyncRecord[] = [];
  const pull: SyncRecord[] = [];
  const pushDeletes: DeleteOp[] = [];
  const pullDeletes: DeleteOp[] = [];
  const conflicts: Conflict[] = [];
  const baseUpdates = new Map(bases);

  for (const key of keys) {
    const l = localByKey.get(key);
    const r = remoteByKey.get(key);
    const base = bases.get(key);

    if (l && r) {
      if (l.hash === r.hash) {
        baseUpdates.set(key, recordToBase(l));
      } else if (base && l.hash === base.hash) {
        pull.push(r);
        baseUpdates.set(key, recordToBase(r));
      } else if (base && r.hash === base.hash) {
        push.push(l);
        baseUpdates.set(key, recordToBase(l));
      } else {
        conflicts.push({ key, table: l.table, id: l.id, local: l, remote: r });
      }
      continue;
    }

    if (l && !r) {
      if (base && l.hash === base.hash) {
        // Unchanged locally, gone remotely: accept the remote deletion.
        pullDeletes.push({ table: l.table, id: l.id, projectId: base.projectId, boardId: base.boardId });
        baseUpdates.delete(key);
      } else if (base) {
        conflicts.push({ key, table: l.table, id: l.id, local: l, remote: null });
      } else {
        push.push(l);
        baseUpdates.set(key, recordToBase(l));
      }
      continue;
    }

    if (!l && r) {
      if (base && r.hash === base.hash) {
        // Unchanged remotely, gone locally: propagate the local deletion.
        pushDeletes.push({ table: r.table, id: r.id, projectId: base.projectId, boardId: base.boardId });
        baseUpdates.delete(key);
      } else if (base) {
        conflicts.push({ key, table: r.table, id: r.id, local: null, remote: r });
      } else {
        pull.push(r);
        baseUpdates.set(key, recordToBase(r));
      }
      continue;
    }

    // Gone from both sides: just forget the base entry.
    baseUpdates.delete(key);
  }

  return { push, pull, pushDeletes, pullDeletes, conflicts, baseUpdates };
}

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
}

export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const baseDelayMs = options.baseDelayMs ?? 200;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < attempts && baseDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * 2 ** (attempt - 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export interface CloudTransport {
  fetchTable(table: SyncTable): Promise<RemoteRecord[]>;
  upsertRecords(records: SyncRecord[]): Promise<void>;
  deleteRecords(ops: DeleteOp[]): Promise<void>;
}

interface SupabaseRow {
  id: string;
  project_id: string | null;
  payload: unknown;
  hash: string;
  updated_at: number;
}

/**
 * Resolves the PostgREST base URL from user configuration.
 * Hosted Supabase serves under /rest/v1; a bare local PostgREST mounts at
 * the root. An explicit /rest/v1 suffix always wins.
 */
export function resolveRestBase(rawUrl: string): string {
  const trimmed = rawUrl.replace(/\/+$/, "");
  if (trimmed.endsWith("/rest/v1")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const localHosts = ["localhost", "127.0.0.1", "::1", "[::1]"];
    if (localHosts.includes(parsed.hostname) && (parsed.pathname === "" || parsed.pathname === "/")) {
      return trimmed;
    }
  } catch {
    // Not a parseable URL; fall through to the Supabase default.
  }
  return `${trimmed}/rest/v1`;
}

export function createSupabaseTransport(
  config: CloudConfigDto,
  accessToken: string | null = null
): CloudTransport {
  const restBase = resolveRestBase(config.url);
  const bearer = accessToken || config.anonKey;
  const headers = {
    apikey: config.anonKey,
    Authorization: `Bearer ${bearer}`,
    "Content-Type": "application/json",
  };

  return {
    async fetchTable(table: SyncTable): Promise<RemoteRecord[]> {
      const response = await fetch(`${restBase}/${table}?select=id,project_id,payload,hash,updated_at`, {
        method: "GET",
        headers,
      });
      if (!response.ok) {
        throw new Error(`Supabase fetch ${table} failed: HTTP ${response.status} ${await response.text()}`.slice(0, 400));
      }
      const rows = (await response.json()) as SupabaseRow[];
      return rows.map((row) => ({
        id: row.id,
        projectId: row.project_id,
        payload: row.payload,
        hash: row.hash,
        updatedAt: row.updated_at,
      }));
    },

    async upsertRecords(records: SyncRecord[]): Promise<void> {
      for (const table of SYNC_TABLES) {
        const tableRecords = records.filter((r) => r.table === table);
        if (tableRecords.length === 0) continue;
        const body = tableRecords.map((r) => ({
          id: r.id,
          project_id: r.projectId,
          payload: r.payload,
          hash: r.hash,
          updated_at: r.updatedAt,
        }));
        const response = await fetch(`${restBase}/${table}`, {
          method: "POST",
          headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify(body),
        });
        if (!response.ok) {
          throw new Error(`Supabase upsert ${table} failed: HTTP ${response.status} ${await response.text()}`.slice(0, 400));
        }
      }
    },

    async deleteRecords(ops: DeleteOp[]): Promise<void> {
      for (const table of SYNC_TABLES) {
        const ids = ops.filter((o) => o.table === table).map((o) => o.id);
        if (ids.length === 0) continue;
        const filter = ids.map((id) => encodeURIComponent(id)).join(",");
        const response = await fetch(`${restBase}/${table}?id=in.(${filter})`, {
          method: "DELETE",
          headers,
        });
        if (!response.ok) {
          throw new Error(`Supabase delete ${table} failed: HTTP ${response.status} ${await response.text()}`.slice(0, 400));
        }
      }
    },
  };
}

export async function fetchRemoteRecords(transport: CloudTransport): Promise<SyncRecord[]> {
  const all: SyncRecord[] = [];
  for (const table of SYNC_TABLES) {
    const rows = await transport.fetchTable(table);
    for (const row of rows) {
      all.push({ table, id: row.id, projectId: row.projectId, payload: row.payload, hash: row.hash, updatedAt: row.updatedAt });
    }
  }
  return all;
}

export async function applyPull(adapter: IStorageAdapter, records: SyncRecord[]): Promise<void> {
  const elementRecords = records.filter((r) => r.table === "elements");
  for (const record of records) {
    switch (record.table) {
      case "projects":
        await adapter.putProject(record.payload as ProjectDto);
        break;
      case "boards":
        await adapter.putBoard(record.payload as BoardDto);
        break;
      case "project_identity":
        await adapter.putIdentity(record.id, record.payload as ProjectIdentityDto);
        break;
      case "docs":
        await adapter.putDoc(record.payload as DocDto);
        break;
      case "elements":
        break;
    }
  }
  const byBoard = new Map<string, ElementDto[]>();
  for (const record of elementRecords) {
    const element = record.payload as ElementDto;
    const list = byBoard.get(element.boardId) ?? [];
    list.push(element);
    byBoard.set(element.boardId, list);
  }
  for (const [boardId, pulled] of byBoard) {
    const existing = await adapter.listElements(boardId);
    const byId = new Map(existing.map((e) => [e.id, e]));
    for (const element of pulled) byId.set(element.id, element);
    await adapter.replaceElements(boardId, [...byId.values()]);
  }
}

export async function applyPullDeletes(adapter: IStorageAdapter, ops: DeleteOp[]): Promise<void> {
  for (const op of ops) {
    switch (op.table) {
      case "projects":
        await adapter.deleteProject(op.id);
        break;
      case "boards":
        await adapter.deleteBoard(op.id);
        break;
      case "docs":
        if (op.projectId) await adapter.deleteDoc(op.projectId, op.id);
        break;
      case "project_identity":
        await adapter.deleteIdentity(op.id);
        break;
      case "elements":
        if (op.boardId) {
          const existing = await adapter.listElements(op.boardId);
          await adapter.replaceElements(op.boardId, existing.filter((e) => e.id !== op.id));
        }
        break;
    }
  }
}

export interface SyncOutcome {
  pushed: number;
  pulled: number;
  pushedDeletes: number;
  pulledDeletes: number;
  conflicts: Conflict[];
  baseHashes: Map<string, BaseRecord>;
}

export async function runSync(
  adapter: IStorageAdapter,
  transport: CloudTransport,
  baseHashes: Map<string, BaseRecord>,
  retryOptions: RetryOptions = {}
): Promise<SyncOutcome> {
  const local = await buildLocalRecords(adapter);
  const remote = await withRetry(() => fetchRemoteRecords(transport), retryOptions);
  const plan = planSync(local, remote, baseHashes);

  if (plan.push.length > 0) {
    await withRetry(() => transport.upsertRecords(plan.push), retryOptions);
  }
  if (plan.pull.length > 0) {
    await applyPull(adapter, plan.pull);
  }
  if (plan.pushDeletes.length > 0) {
    await withRetry(() => transport.deleteRecords(plan.pushDeletes), retryOptions);
  }
  if (plan.pullDeletes.length > 0) {
    await applyPullDeletes(adapter, plan.pullDeletes);
  }

  return {
    pushed: plan.push.length,
    pulled: plan.pull.length,
    pushedDeletes: plan.pushDeletes.length,
    pulledDeletes: plan.pullDeletes.length,
    conflicts: plan.conflicts,
    baseHashes: plan.baseUpdates,
  };
}

export async function resolveConflict(
  adapter: IStorageAdapter,
  transport: CloudTransport,
  conflict: Conflict,
  choice: "local" | "remote",
  baseHashes: Map<string, BaseRecord>,
  retryOptions: RetryOptions = {}
): Promise<Map<string, BaseRecord>> {
  const nextBase = new Map(baseHashes);
  if (choice === "local") {
    if (conflict.local) {
      await withRetry(() => transport.upsertRecords([conflict.local!]), retryOptions);
      nextBase.set(conflict.key, recordToBase(conflict.local));
    } else if (conflict.remote) {
      const op = deleteOpFor(conflict.remote);
      await withRetry(() => transport.deleteRecords([op]), retryOptions);
      nextBase.delete(conflict.key);
    }
  } else {
    if (conflict.remote) {
      await applyPull(adapter, [conflict.remote]);
      nextBase.set(conflict.key, recordToBase(conflict.remote));
    } else if (conflict.local) {
      await applyPullDeletes(adapter, [deleteOpFor(conflict.local)]);
      nextBase.delete(conflict.key);
    }
  }
  return nextBase;
}

// --- Base-record persistence (browser localStorage; guarded for non-browser envs) ---

const BASE_KEY = "minerva.sync.base.v2";
const BASE_KEY_V1 = "minerva.sync.base.v1";

function toBaseRecord(key: string, value: unknown): BaseRecord | null {
  if (typeof value === "string") {
    // v1 entries stored only the hash; project/board context is unknown and
    // gets filled in by the next sync pass for surviving records.
    void key;
    return { hash: value, projectId: null, boardId: null };
  }
  if (value && typeof value === "object") {
    const obj = value as Partial<BaseRecord>;
    if (typeof obj.hash === "string") {
      return {
        hash: obj.hash,
        projectId: typeof obj.projectId === "string" ? obj.projectId : null,
        boardId: typeof obj.boardId === "string" ? obj.boardId : null,
      };
    }
  }
  return null;
}

export function loadBaseHashes(): Map<string, BaseRecord> {
  try {
    if (typeof localStorage === "undefined") return new Map();
    const raw = localStorage.getItem(BASE_KEY) ?? localStorage.getItem(BASE_KEY_V1);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result = new Map<string, BaseRecord>();
    for (const [key, value] of Object.entries(parsed)) {
      const base = toBaseRecord(key, value);
      if (base) result.set(key, base);
    }
    return result;
  } catch {
    return new Map();
  }
}

export function saveBaseHashes(hashes: Map<string, BaseRecord>): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(BASE_KEY, JSON.stringify(Object.fromEntries(hashes)));
  } catch {
    // Storage unavailable (private mode, quota) — sync still works, base just resets.
  }
}
