import { invoke } from "../../lib/api";

export type {
  DocDto,
  IdentityColorDto,
  ProjectIdentityDto,
  TypographyDto,
} from "../../lib/generated-types";
import type { DocDto, ProjectIdentityDto } from "../../lib/generated-types";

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
