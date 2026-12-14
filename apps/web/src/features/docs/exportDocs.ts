import { save } from "@tauri-apps/plugin-dialog";
import { exportWriteFile } from "../../lib/api";
import { arrayBufferToBase64, utf8ToBase64 } from "../canvas/export";
import type { DocDto, ProjectIdentityDto } from "./api";
import { identityGet, docList } from "./api";

export type DocsExportFormat = "markdown" | "pdf";

export function buildDocsMarkdown(identity: ProjectIdentityDto, docs: DocDto[]): string {
  const lines: string[] = [];
  lines.push(`# ${identity.name}`, "");
  lines.push(`- **Tagline:** ${identity.tagline}`);
  if (identity.description) lines.push(`- **Description:** ${identity.description}`);
  lines.push(`- **Personality:** ${identity.personality}`);
  if (identity.palette.length > 0) {
    lines.push(`- **Palette:** ${identity.palette.map((c) => `${c.name} (${c.hex})`).join(", ")}`);
  }
  lines.push(
    `- **Typography:** Heading: ${identity.typography.headingFont || "—"}; Body: ${identity.typography.bodyFont || "—"}; Personality: ${identity.typography.personality || "—"}; Usage: ${identity.typography.usage || "—"}; Rationale: ${identity.typography.rationale || "—"}`
  );
  if (identity.logoRefs.length > 0) lines.push(`- **Logo refs:** ${identity.logoRefs.join(", ")}`);
  if (identity.visualDirection) lines.push(`- **Visual direction:** ${identity.visualDirection}`);
  lines.push("");

  for (const kind of ["brief", "blueprint"] as const) {
    const kindDocs = docs.filter((d) => d.kind === kind);
    if (kindDocs.length === 0) continue;
    lines.push(kind === "brief" ? "## Product brief" : "## Development blueprint");
    lines.push("");
    for (const doc of kindDocs) {
      lines.push(`### ${doc.title}`);
      if (doc.content.trim()) {
        lines.push(doc.content.trim());
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

function wrapLine(line: string, max = 95): string[] {
  if (line.length <= max) return [line];
  const words = line.split(" ");
  const out: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > max && current) {
      out.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) out.push(current);
  return out;
}

export async function exportDocs(format: DocsExportFormat, projectId: string): Promise<void> {
  const [identity, docs] = await Promise.all([identityGet(projectId), docList(projectId)]);
  const markdown = buildDocsMarkdown(identity, docs);
  if (format === "markdown") {
    const path = await save({
      defaultPath: "minerva-docs.md",
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (!path) return;
    await exportWriteFile(path, utf8ToBase64(markdown));
    return;
  }

  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: [612, 792] });
  const fontSize = 9;
  let y = 40;
  for (const line of markdown.split("\n")) {
    for (const wrapped of wrapLine(line)) {
      if (y > 760) break;
      pdf.text(wrapped, 40, y);
      y += fontSize + 4;
    }
  }
  const path = await save({
    defaultPath: "minerva-docs.pdf",
    filters: [{ name: "PDF document", extensions: ["pdf"] }],
  });
  if (!path) return;
  await exportWriteFile(path, arrayBufferToBase64(pdf.output("arraybuffer")));
}
