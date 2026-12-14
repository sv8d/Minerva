import { invoke } from "@tauri-apps/api/core";

export type LibraryKind = "image" | "link" | "note";

export interface LibraryItemDto {
  id: string;
  projectId: string | null;
  kind: LibraryKind;
  title: string;
  url: string | null;
  assetPath: string | null;
  tags: string;
  createdAt: number;
}

export async function libraryList(projectId: string | null): Promise<LibraryItemDto[]> {
  return invoke("library_list", { projectId });
}

export async function libraryAdd(item: LibraryItemDto): Promise<void> {
  return invoke("library_add", { item });
}

export async function libraryDelete(id: string): Promise<void> {
  return invoke("library_delete", { id });
}

export function parseTags(tags: string): string[] {
  return tags
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

export function serializeTags(tags: string[]): string {
  return JSON.stringify(tags);
}

export function deserializeTags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((t): t is string => typeof t === "string");
    }
  } catch {
    return [];
  }
  return [];
}
