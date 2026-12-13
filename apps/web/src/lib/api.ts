import { invoke } from "@tauri-apps/api/core";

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

export async function boardList(projectId: string): Promise<BoardDto[]> {
  return invoke("board_list", { projectId });
}

export async function boardCreate(projectId: string, name: string): Promise<BoardDto> {
  return invoke("board_create", { projectId, name });
}
