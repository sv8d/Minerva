import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { isTauriEnvironment } from "../features/storage/types";

/**
 * Tauri invoke with a friendly error when the frontend runs in a plain
 * browser (where the desktop backend is unavailable).
 */
export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriEnvironment()) {
    throw new Error(
      "MINERVA's desktop backend isn't available in a plain browser — launch the desktop app instead (npm run tauri dev)."
    );
  }
  return tauriInvoke<T>(cmd, args);
}

export interface ProjectDto {
  id: string;
  name: string;
  description: string | null;
  archived: boolean;
  favorite: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface BoardDto {
  id: string;
  projectId: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export interface NewProjectInput {
  name: string;
  description?: string | null;
}

export async function projectList(): Promise<ProjectDto[]> {
  return invoke("project_list");
}

export async function projectCreate(input: NewProjectInput): Promise<ProjectDto> {
  return invoke("project_create", { input });
}

export async function projectRename(id: string, name: string): Promise<ProjectDto> {
  return invoke("project_rename", { id, name });
}

export async function projectSetDescription(id: string, description: string | null): Promise<ProjectDto> {
  return invoke("project_set_description", { id, description });
}

export async function projectDuplicate(id: string): Promise<ProjectDto> {
  return invoke("project_duplicate", { id });
}

export async function projectToggleFavorite(id: string): Promise<ProjectDto> {
  return invoke("project_toggle_favorite", { id });
}

export async function projectArchive(id: string): Promise<ProjectDto> {
  return invoke("project_archive", { id });
}

export async function projectUnarchive(id: string): Promise<ProjectDto> {
  return invoke("project_unarchive", { id });
}

export async function projectDelete(id: string): Promise<void> {
  return invoke("project_delete", { id });
}

export async function projectSave(project: ProjectDto): Promise<void> {
  return invoke("project_save", { project });
}

export async function boardList(projectId: string): Promise<BoardDto[]> {
  return invoke("board_list", { projectId });
}

export interface ElementDto {
  id: string;
  boardId: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  opacity: number;
  parentId: string | null;
  z: number;
  data: string;
  createdAt: number;
  updatedAt: number;
}

export async function boardLoadElements(boardId: string): Promise<ElementDto[]> {
  return invoke("board_load_elements", { boardId });
}

export async function boardSaveElements(
  boardId: string,
  elements: ElementDto[]
): Promise<void> {
  return invoke("board_save_elements", { boardId, elements });
}

export async function assetStore(fileName: string, base64Data: string): Promise<string> {
  return invoke("asset_store", { fileName, base64Data });
}

export async function assetData(path: string): Promise<string> {
  return invoke("asset_data", { path });
}

export async function exportWriteFile(path: string, base64Data: string): Promise<void> {
  return invoke("export_write_file", { path, base64Data });
}

export async function boardCreate(projectId: string, name: string): Promise<BoardDto> {
  return invoke("board_create", { projectId, name });
}

export async function boardSave(board: BoardDto): Promise<void> {
  return invoke("board_save", { board });
}

export async function boardDelete(id: string): Promise<void> {
  return invoke("board_delete", { id });
}
