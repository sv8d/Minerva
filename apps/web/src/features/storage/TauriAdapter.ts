import {
  boardDelete,
  boardList,
  boardLoadElements,
  boardSave,
  boardSaveElements,
  projectDelete,
  projectList,
  projectSave,
  type BoardDto,
  type ElementDto,
  type ProjectDto,
} from "../../lib/api";
import {
  docDelete,
  docList,
  docSave,
  identityDelete,
  identityGet,
  identitySet,
  type DocDto,
  type ProjectIdentityDto,
} from "../docs/api";
import type { IStorageAdapter } from "./types";

export class TauriAdapter implements IStorageAdapter {
  listProjects(): Promise<ProjectDto[]> {
    return projectList();
  }

  putProject(project: ProjectDto): Promise<void> {
    return projectSave(project);
  }

  deleteProject(id: string): Promise<void> {
    return projectDelete(id);
  }

  listBoards(projectId: string): Promise<BoardDto[]> {
    return boardList(projectId);
  }

  putBoard(board: BoardDto): Promise<void> {
    return boardSave(board);
  }

  deleteBoard(id: string): Promise<void> {
    return boardDelete(id);
  }

  listElements(boardId: string): Promise<ElementDto[]> {
    return boardLoadElements(boardId);
  }

  replaceElements(boardId: string, elements: ElementDto[]): Promise<void> {
    return boardSaveElements(boardId, elements);
  }

  async getIdentity(projectId: string): Promise<ProjectIdentityDto | null> {
    return identityGet(projectId);
  }

  putIdentity(projectId: string, identity: ProjectIdentityDto): Promise<void> {
    return identitySet(projectId, identity);
  }

  deleteIdentity(projectId: string): Promise<void> {
    return identityDelete(projectId);
  }

  listDocs(projectId: string): Promise<DocDto[]> {
    return docList(projectId);
  }

  putDoc(doc: DocDto): Promise<void> {
    return docSave(doc);
  }

  deleteDoc(projectId: string, id: string): Promise<void> {
    return docDelete(projectId, id);
  }
}
