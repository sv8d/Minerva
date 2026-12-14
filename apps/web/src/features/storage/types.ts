import type { BoardDto, ElementDto, ProjectDto } from "../../lib/api";
import type { DocDto, ProjectIdentityDto } from "../docs/api";

export interface IStorageAdapter {
  listProjects(): Promise<ProjectDto[]>;
  putProject(project: ProjectDto): Promise<void>;
  deleteProject(id: string): Promise<void>;
  listBoards(projectId: string): Promise<BoardDto[]>;
  putBoard(board: BoardDto): Promise<void>;
  deleteBoard(id: string): Promise<void>;
  listElements(boardId: string): Promise<ElementDto[]>;
  replaceElements(boardId: string, elements: ElementDto[]): Promise<void>;
  getIdentity(projectId: string): Promise<ProjectIdentityDto | null>;
  putIdentity(projectId: string, identity: ProjectIdentityDto): Promise<void>;
  deleteIdentity(projectId: string): Promise<void>;
  listDocs(projectId: string): Promise<DocDto[]>;
  putDoc(doc: DocDto): Promise<void>;
  deleteDoc(projectId: string, id: string): Promise<void>;
}

export function isTauriEnvironment(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return "__TAURI_INTERNALS__" in w || "__TAURI__" in w;
}
