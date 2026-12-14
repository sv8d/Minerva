import type { ElementType } from "../../canvas-engine/types";
import { deserializeTags, type LibraryItemDto } from "./api";

export interface LibraryInsert {
  type: ElementType;
  data: Record<string, unknown>;
}

export function libraryItemToInsert(item: LibraryItemDto): LibraryInsert {
  switch (item.kind) {
    case "image":
      return {
        type: "image",
        data: {
          assetPath: item.assetPath ?? "",
          caption: item.title,
          fileName: item.title,
        },
      };
    case "link":
      return {
        type: "link",
        data: {
          title: item.title,
          url: item.url ?? "",
          description: deserializeTags(item.tags).join(", "),
        },
      };
    case "note":
    default:
      return {
        type: "note",
        data: {
          text: item.url ? `${item.title}\n${item.url}` : item.title,
        },
      };
  }
}
