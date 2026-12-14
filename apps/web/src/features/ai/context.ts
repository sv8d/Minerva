import type { CanvasElement } from "../../canvas-engine/types";
import type { ProjectDto } from "../../lib/api";
import type { AcceptedDecisionDto } from "./api";

function text(value: unknown, max = 400): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

export function buildProjectContext(
  project: ProjectDto | undefined,
  elements: CanvasElement[],
  decisions: AcceptedDecisionDto[]
): string {
  const compact = elements.slice(0, 80).map((el) => ({
    type: el.type,
    text: text(el.data.text),
    caption: text(el.data.caption),
    annotation: text(el.data.annotation),
    color: text(el.data.color),
    hex: text(el.data.hex),
    url: text(el.data.url),
    title: text(el.data.title),
    description: text(el.data.description),
    label: text(el.data.label),
    group: el.parentId ?? null,
  }));
  const accepted = decisions.slice(0, 30).map((d) => {
    try {
      return { kind: d.kind, payload: JSON.parse(d.payload) };
    } catch {
      return { kind: d.kind, payload: d.payload };
    }
  });
  return JSON.stringify(
    {
      project: {
        name: project?.name ?? "Untitled",
        description: text(project?.description ?? "", 1200),
      },
      board: {
        elementCount: elements.length,
        elements: compact,
        frames: elements.filter((e) => e.type === "frame").map((e) => text(e.data.label, 80)),
      },
      acceptedDecisions: accepted,
    },
    null,
    2
  );
}
