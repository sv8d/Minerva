import type { BoardDto, ElementDto, ProjectDto } from "../../lib/api";
import type { DocDto, ProjectIdentityDto } from "../docs/api";
import type { IStorageAdapter } from "./types";

const DB_NAME = "minerva";
const DB_VERSION = 1;

const STORES = ["projects", "boards", "elements", "identity", "docs"] as const;
type StoreName = (typeof STORES)[number];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "id" });
      if (!db.objectStoreNames.contains("boards")) {
        const boards = db.createObjectStore("boards", { keyPath: "id" });
        boards.createIndex("byProject", "projectId");
      }
      if (!db.objectStoreNames.contains("elements")) {
        const elements = db.createObjectStore("elements", { keyPath: "id" });
        elements.createIndex("byBoard", "boardId");
      }
      if (!db.objectStoreNames.contains("identity")) db.createObjectStore("identity", { keyPath: "projectId" });
      if (!db.objectStoreNames.contains("docs")) {
        const docs = db.createObjectStore("docs", { keyPath: "id" });
        docs.createIndex("byProject", "projectId");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Failed to open IndexedDB"));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

async function withStore<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  fn: (objectStore: IDBObjectStore) => Promise<T> | T
): Promise<T> {
  const db = await openDb();
  try {
    const tx = db.transaction(store, mode);
    const result = await fn(tx.objectStore(store));
    if (mode !== "readonly") await txDone(tx);
    return result;
  } finally {
    db.close();
  }
}

function allFromStore<T>(store: IDBObjectStore): Promise<T[]> {
  return requestToPromise(store.getAll() as IDBRequest<T[]>);
}

export class IndexedDbAdapter implements IStorageAdapter {
  async listProjects(): Promise<ProjectDto[]> {
    return withStore("projects", "readonly", (s) => allFromStore<ProjectDto>(s));
  }

  async putProject(project: ProjectDto): Promise<void> {
    await withStore("projects", "readwrite", (s) => requestToPromise(s.put(project)));
  }

  async deleteProject(id: string): Promise<void> {
    await withStore("projects", "readwrite", (s) => requestToPromise(s.delete(id)));
  }

  async listBoards(projectId: string): Promise<BoardDto[]> {
    return withStore("boards", "readonly", (s) =>
      requestToPromise(s.index("byProject").getAll(projectId) as IDBRequest<BoardDto[]>)
    );
  }

  async putBoard(board: BoardDto): Promise<void> {
    await withStore("boards", "readwrite", (s) => requestToPromise(s.put(board)));
  }

  async deleteBoard(id: string): Promise<void> {
    await withStore("boards", "readwrite", (s) => requestToPromise(s.delete(id)));
  }

  async listElements(boardId: string): Promise<ElementDto[]> {
    return withStore("elements", "readonly", (s) =>
      requestToPromise(s.index("byBoard").getAll(boardId) as IDBRequest<ElementDto[]>)
    );
  }

  async replaceElements(boardId: string, elements: ElementDto[]): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction("elements", "readwrite");
      const store = tx.objectStore("elements");
      const existing = await requestToPromise(
        store.index("byBoard").getAll(boardId) as IDBRequest<ElementDto[]>
      );
      for (const el of existing) store.delete(el.id);
      for (const el of elements) store.put(el);
      await txDone(tx);
    } finally {
      db.close();
    }
  }

  async getIdentity(projectId: string): Promise<ProjectIdentityDto | null> {
    const row = await withStore("identity", "readonly", (s) =>
      requestToPromise(s.get(projectId) as IDBRequest<{ projectId: string; identity: ProjectIdentityDto } | undefined>)
    );
    return row?.identity ?? null;
  }

  async putIdentity(projectId: string, identity: ProjectIdentityDto): Promise<void> {
    await withStore("identity", "readwrite", (s) => requestToPromise(s.put({ projectId, identity })));
  }

  async deleteIdentity(projectId: string): Promise<void> {
    await withStore("identity", "readwrite", (s) => requestToPromise(s.delete(projectId)));
  }

  async listDocs(projectId: string): Promise<DocDto[]> {
    return withStore("docs", "readonly", (s) =>
      requestToPromise(s.index("byProject").getAll(projectId) as IDBRequest<DocDto[]>)
    );
  }

  async putDoc(doc: DocDto): Promise<void> {
    await withStore("docs", "readwrite", (s) => requestToPromise(s.put(doc)));
  }

  async deleteDoc(projectId: string, id: string): Promise<void> {
    await withStore("docs", "readwrite", async (s) => {
      const existing = await requestToPromise(s.get(id) as IDBRequest<DocDto | undefined>);
      if (existing && existing.projectId === projectId) {
        s.delete(id);
      }
    });
  }
}
