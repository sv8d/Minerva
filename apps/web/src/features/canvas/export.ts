import { save } from "@tauri-apps/plugin-dialog";
import { connectorAnchor, unionBounds } from "../../canvas-engine/geometry";
import type { Appearance, CanvasElement } from "../../canvas-engine/types";
import { assetData, exportWriteFile } from "../../lib/api";

export type ExportFormat = "png" | "pdf" | "markdown" | "json";

interface Options {
  elements: CanvasElement[];
  selection: string[];
  appearance: Appearance;
  projectName: string;
  boardName: string;
  selectionOnly?: boolean;
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function s(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function background(appearance: Appearance): string {
  if (appearance === "studio") return "#e6dac6";
  if (appearance === "canvas") return "#ffffff";
  return "#faf9f7";
}

async function svgFor(el: CanvasElement): Promise<string> {
  const d = el.data;
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const open = `<g transform="rotate(${el.rotation} ${cx} ${cy})" opacity="${el.opacity}">`;
  const box = `x="${el.x}" y="${el.y}" width="${Math.max(1, el.w)}" height="${Math.max(1, el.h)}"`;
  const wrap = (content: string) =>
    `${open}<foreignObject ${box}><div xmlns="http://www.w3.org/1999/xhtml" style="box-sizing:border-box;width:100%;height:100%;padding:14px;font-family:Arial,sans-serif;font-size:14px;line-height:1.45;white-space:pre-wrap;color:#292524">${esc(content)}</div></foreignObject></g>`;

  switch (el.type) {
    case "note":
      return `${open}<rect ${box} rx="2" fill="${s(d.color, "#f2dfa8")}" stroke="rgba(0,0,0,0.12)"/>${wrap(s(d.text, "New note"))}</g>`;
    case "text":
      return wrap(s(d.text));
    case "image": {
      const path = s(d.assetPath);
      const src = s(d.src);
      let image = "";
      if (path) {
        try {
          const base64 = await assetData(path);
          const ext = path.split(".").pop()?.toLowerCase() ?? "png";
          const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
          image = `<image href="data:${mime};base64,${base64}" ${box} preserveAspectRatio="xMidYMid slice"/>`;
        } catch {
          image = `<rect ${box} fill="#e7e5e4"/>`;
        }
      } else if (src.startsWith("data:")) {
        // Images created before asset storage (or pasted as data URLs) are embedded directly.
        image = `<image href="${esc(src)}" ${box} preserveAspectRatio="xMidYMid slice"/>`;
      } else if (src) {
        // Remote URLs: try to inline via fetch; fall back to a live href.
        try {
          const response = await fetch(src);
          if (!response.ok) throw new Error("fetch failed");
          const blob = await response.blob();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
          image = `<image href="${esc(dataUrl)}" ${box} preserveAspectRatio="xMidYMid slice"/>`;
        } catch {
          image = `<image href="${esc(src)}" ${box} preserveAspectRatio="xMidYMid slice"/>`;
        }
      } else {
        image = `<rect ${box} fill="#e7e5e4"/>`;
      }
      const caption = s(d.caption);
      const captionHeight = caption ? 24 : 0;
      const captionSvg = caption
        ? `<text x="${el.x + 6}" y="${el.y + el.h - 7}" font-family="Arial" font-size="11" fill="#57534e">${esc(caption.slice(0, 60))}</text>`
        : "";
      return `${open}${image}${captionSvg}${captionHeight ? "" : ""}</g>`;
    }
    case "swatch": {
      const hex = s(d.hex, s(d.color, "#C2410C"));
      return `${open}<rect ${box} fill="#ffffff" stroke="#e7e5e4"/><rect x="${el.x}" y="${el.y}" width="${el.w}" height="${Math.max(20, el.h - 28)}" fill="${hex}"/><text x="${el.x + 8}" y="${el.y + el.h - 8}" font-family="Arial" font-size="11" fill="#57534e">${esc(s(d.name, "Color"))} ${esc(hex)}</text></g>`;
    }
    case "link": {
      const title = s(d.title, "Web reference");
      const url = s(d.url);
      return `${open}<rect ${box} fill="#ffffff" stroke="#e7e5e4"/><text x="${el.x + 12}" y="${el.y + 24}" font-family="Arial" font-size="14" font-weight="bold" fill="#1c1917">${esc(title.slice(0, 32))}</text><text x="${el.x + 12}" y="${el.y + 46}" font-family="Arial" font-size="11" fill="#78716c">${esc(s(d.description).slice(0, 46))}</text><text x="${el.x + 12}" y="${el.y + el.h - 12}" font-family="Arial" font-size="10" fill="#c2410c">${esc(url.slice(0, 46))}</text></g>`;
    }
    case "shape": {
      const shape = s(d.shape, "rect");
      const color = s(d.color, "#292524");
      if (shape === "ellipse") {
        return `${open}<ellipse cx="${cx}" cy="${cy}" rx="${Math.abs(el.w) / 2}" ry="${Math.abs(el.h) / 2}" fill="none" stroke="${color}" stroke-width="2"/></g>`;
      }
      if (shape === "line") {
        return `${open}<line x1="${el.x}" y1="${el.y}" x2="${el.x + el.w}" y2="${el.y}" stroke="${color}" stroke-width="2"/></g>`;
      }
      return `${open}<rect ${box} fill="${color}"/></g>`;
    }
    case "frame":
      return `${open}<rect ${box} fill="none" stroke="#a8a29e" stroke-dasharray="6 4"/><text x="${el.x}" y="${el.y - 6}" font-family="Arial" font-size="12" fill="#78716c">${esc(s(d.label, "Frame"))}</text></g>`;
    case "connector": {
      const fromId = s(d.fromId);
      const toId = s(d.toId);
      return `${open}<line data-from="${esc(fromId)}" data-to="${esc(toId)}" x1="FROM_X" y1="FROM_Y" x2="TO_X" y2="TO_Y" stroke="#57534e" stroke-width="2" marker-end="url(#arrow)"/></g>`;
    }
    default:
      return "";
  }
}

export async function buildSvg(opts: Options): Promise<{ svg: string; width: number; height: number }> {
  let elements = opts.elements.filter((e) => s(e.data.hidden) !== "true");
  if (opts.selectionOnly && opts.selection.length > 0) {
    const ids = new Set(opts.selection);
    for (const el of opts.elements) if (el.parentId && ids.has(el.parentId)) ids.add(el.id);
    elements = opts.elements.filter((e) => ids.has(e.id));
  }
  const bounds = unionBounds(elements);
  if (!bounds) throw new Error("Nothing to export");
  const pad = 40;
  const maxSize = 8000;
  const scale = Math.min(1, maxSize / Math.max(bounds.w + pad * 2, bounds.h + pad * 2));
  const width = Math.ceil((bounds.w + pad * 2) * scale);
  const height = Math.ceil((bounds.h + pad * 2) * scale);

  const byId = new Map(opts.elements.map((e) => [e.id, e]));
  const parts = await Promise.all(
    elements.map(async (el) => {
      const rendered = await svgFor(el);
      if (el.type !== "connector") return rendered;
      const fromId = s(el.data.fromId);
      const toId = s(el.data.toId);
      const fromEl = byId.get(fromId);
      const toEl = byId.get(toId);
      const from = fromEl ? connectorAnchor(fromEl, el.data.fromSide) : { x: el.x, y: el.y };
      const to = toEl ? connectorAnchor(toEl, el.data.toSide) : { x: el.x + el.w, y: el.y + el.h };
      return rendered
        .replace("FROM_X", String(from.x))
        .replace("FROM_Y", String(from.y))
        .replace("TO_X", String(to.x))
        .replace("TO_Y", String(to.y));
    })
  );

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><marker id="arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto"><polygon points="0 0, 10 3.5, 0 7" fill="#57534e"/></marker></defs>
<rect width="100%" height="100%" fill="${background(opts.appearance)}"/>
<g transform="translate(${(-bounds.x + pad) * scale} ${(-bounds.y + pad) * scale}) scale(${scale})">${parts.join("")}</g>
</svg>`;
  return { svg, width, height };
}

async function svgToPng(svg: string, width: number, height: number): Promise<string> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to render board image"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.fillStyle = background("canvas");
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL("image/png").split(",")[1] ?? "";
  } finally {
    URL.revokeObjectURL(url);
  }
}

function buildMarkdown(opts: Options): string {
  const lines = [`# ${opts.projectName} — ${opts.boardName}`, ""];
  for (const el of opts.elements) {
    switch (el.type) {
      case "note": lines.push(`- **Note:** ${s(el.data.text)}`); break;
      case "text": lines.push(s(el.data.text), ""); break;
      case "image": lines.push(`- **Image:** ${s(el.data.caption)}${s(el.data.annotation) ? ` — ${s(el.data.annotation)}` : ""}`); break;
      case "swatch": lines.push(`- **Color:** ${s(el.data.name)} — ${s(el.data.hex, s(el.data.color))}`); break;
      case "link": lines.push(`- **Reference:** [${s(el.data.title, "Link")}](${s(el.data.url)}) — ${s(el.data.description)}`); break;
      case "frame": lines.push(`## ${s(el.data.label, "Frame")}`); break;
      default: break;
    }
  }
  return lines.join("\n");
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "minerva-board";
}

export async function exportBoard(format: ExportFormat, opts: Options): Promise<void> {
  const base = slug(`${opts.projectName}-${opts.boardName}`);
  if (format === "markdown" || format === "json") {
    const content = format === "markdown"
      ? buildMarkdown(opts)
      : JSON.stringify(opts.elements, null, 2);
    const path = await save({
      defaultPath: `${base}.${format === "markdown" ? "md" : "json"}`,
      filters: [{ name: format === "markdown" ? "Markdown" : "JSON", extensions: [format === "markdown" ? "md" : "json"] }],
    });
    if (!path) return;
    await exportWriteFile(path, utf8ToBase64(content));
    return;
  }

  const { svg, width, height } = await buildSvg(opts);
  const png = await svgToPng(svg, width, height);

  if (format === "png") {
    const path = await save({
      defaultPath: `${base}.png`,
      filters: [{ name: "PNG image", extensions: ["png"] }],
    });
    if (!path) return;
    await exportWriteFile(path, png);
    return;
  }

  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({
    unit: "px",
    format: [width, height],
    orientation: width >= height ? "landscape" : "portrait",
  });
  pdf.addImage(`data:image/png;base64,${png}`, "PNG", 0, 0, width, height);
  const path = await save({
    defaultPath: `${base}.pdf`,
    filters: [{ name: "PDF document", extensions: ["pdf"] }],
  });
  if (!path) return;
  await exportWriteFile(path, arrayBufferToBase64(pdf.output("arraybuffer")));
}
