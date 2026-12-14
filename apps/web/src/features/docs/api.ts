import { invoke } from "@tauri-apps/api/core";

export interface IdentityColorDto {
  name: string;
  hex: string;
}

export interface TypographyDto {
  headingFont: string;
  bodyFont: string;
  personality: string;
  usage: string;
  rationale: string;
}

export interface ProjectIdentityDto {
  name: string;
  tagline: string;
  description: string | null;
  personality: string;
  palette: IdentityColorDto[];
  typography: TypographyDto;
  logoRefs: string[];
  visualDirection: string;
}

export interface DocDto {
  id: string;
  projectId: string;
  kind: string;
  title: string;
  content: string;
  updatedAt: number;
}

export async function identityGet(projectId: string): Promise<ProjectIdentityDto> {
  return invoke("identity_get", { projectId });
}

export async function identitySet(projectId: string, identity: ProjectIdentityDto): Promise<void> {
  return invoke("identity_set", { projectId, identity });
}

export async function identityDelete(projectId: string): Promise<void> {
  return invoke("identity_delete", { projectId });
}

export async function docList(projectId: string): Promise<DocDto[]> {
  return invoke("doc_list", { projectId });
}

export async function docGet(projectId: string, id: string): Promise<DocDto> {
  return invoke("doc_get", { projectId, id });
}

export async function docSave(doc: DocDto): Promise<void> {
  return invoke("doc_save", { doc });
}

export async function docDelete(projectId: string, id: string): Promise<void> {
  return invoke("doc_delete", { projectId, id });
}

export async function docEnsure(projectId: string): Promise<DocDto[]> {
  return invoke("doc_ensure", { projectId });
}
