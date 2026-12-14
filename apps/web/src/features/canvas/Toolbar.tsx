import { useState } from "react";
import {
  ArrowUpRight,
  CircleHelp,
  Cloud,
  Download,
  Eye,
  FileJson,
  FileText,
  Focus,
  Frame,
  Hand,
  Image as ImageIcon,
  ImagePlus,
  Layers3,
  Library,
  Link2,
  Minus,
  MousePointer2,
  Palette,
  Plus,
  Redo2,
  Scan,
  Shapes,
  Sparkles,
  StickyNote,
  Type,
  Undo2,
} from "lucide-react";
import {
  convertFileSrc,
} from "@tauri-apps/api/core";
import { assetStore } from "../../lib/api";
import { screenToWorld } from "../../canvas-engine/geometry";
import { useCanvas } from "../../canvas-engine/store";
import type { Appearance, Tool } from "../../canvas-engine/types";
import { exportBoard, type ExportFormat } from "./export";

const tools: { id: Tool; label: string; icon: typeof MousePointer2 }[] = [
  { id: "select", label: "Select (V)", icon: MousePointer2 },
  { id: "pan", label: "Pan (H / Space)", icon: Hand },
  { id: "note", label: "Sticky note", icon: StickyNote },
  { id: "text", label: "Text block", icon: Type },
  { id: "swatch", label: "Color swatch", icon: Palette },
  { id: "shape", label: "Shape", icon: Shapes },
  { id: "link", label: "Web reference", icon: Link2 },
  { id: "frame", label: "Frame / group", icon: Frame },
  { id: "connector", label: "Connector", icon: ArrowUpRight },
];

const appearances: { id: Appearance; label: string }[] = [
  { id: "studio", label: "Studio" },
  { id: "canvas", label: "Canvas" },
  { id: "board", label: "Board" },
];

interface Props {
  projectName: string;
  boardName: string;
  onBack: () => void;
  onToggleLayers: () => void;
  onShowHelp: () => void;
  onToggleAI: () => void;
  aiOpen: boolean;
  onToggleDocs: () => void;
  docsOpen: boolean;
  onToggleCloud: () => void;
  cloudOpen: boolean;
  onToggleLibrary: () => void;
  libraryOpen: boolean;
}

export default function Toolbar({ projectName, boardName, onBack, onToggleLayers, onShowHelp, onToggleAI, aiOpen, onToggleDocs, docsOpen, onToggleCloud, cloudOpen, onToggleLibrary, libraryOpen }: Props) {
  const [exportOpen, setExportOpen] = useState(false);
  const [selectionOnly, setSelectionOnly] = useState(false);
  const {
    tool, setTool, appearance, setAppearance, presentation, togglePresentation,
    viewport, zoomAt, zoomToFit, undo, redo, history, historyIndex, addElementOfType,
    focus, toggleFocus, selection, elements,
  } = useCanvas();

  if (presentation) return null;

  const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

  const onUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    const path = await assetStore(file.name, base64);
    const world = screenToWorld(viewport, center.x, center.y);
    addElementOfType("image", world, { src: convertFileSrc(path), assetPath: path, caption: file.name, fileName: file.name });
  };

  const doExport = async (format: ExportFormat) => {
    setExportOpen(false);
    try {
      await exportBoard(format, {
        elements,
        selection,
        appearance,
        projectName,
        boardName,
        selectionOnly: selectionOnly && selection.length > 0,
      });
    } catch (error) {
      console.error(error);
      window.alert(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <>
      <div className="m-topbar">
        <button onClick={onBack} className="m-topback" title="Back to project">←</button>
        <div className="m-titles">
          <span className="m-project-name">{projectName}</span>
          <span className="m-board-name">{boardName}</span>
        </div>
        <div className="m-top-actions">
          <button onClick={undo} disabled={historyIndex <= 0} title="Undo (Ctrl+Z)"><Undo2 size={16} /></button>
          <button onClick={redo} disabled={historyIndex >= history.length - 1} title="Redo (Ctrl+Y)"><Redo2 size={16} /></button>
          <div className="m-divider" />
          <button onClick={() => zoomAt(center, 1 / 1.2)} title="Zoom out"><Minus size={16} /></button>
          <span className="m-zoom">{Math.round(viewport.zoom * 100)}%</span>
          <button onClick={() => zoomAt(center, 1.2)} title="Zoom in"><Plus size={16} /></button>
          <button onClick={() => zoomToFit({ width: window.innerWidth, height: window.innerHeight })} title="Zoom to fit"><Scan size={16} /></button>
          <div className="m-divider" />
          <div className="m-appearance">
            {appearances.map((a) => (
              <button
                key={a.id}
                className={appearance === a.id ? "active" : ""}
                onClick={() => setAppearance(a.id)}
              >
                {a.label}
              </button>
            ))}
          </div>
          <div className="m-divider" />
          <button onClick={onToggleAI} className={aiOpen ? "active" : ""} title="AI Creative Director"><Sparkles size={16} /> AI Director</button>
          <button onClick={toggleFocus} className={focus ? "active" : ""} title="Focus mode (F)"><Focus size={16} /> Focus</button>
          <button onClick={onToggleLayers} title="Layers"><Layers3 size={16} /> Layers</button>
          <button onClick={onToggleDocs} className={docsOpen ? "active" : ""} title="Product brief & blueprint"><FileText size={16} /> Docs</button>
          <button onClick={onToggleCloud} className={cloudOpen ? "active" : ""} title="Cloud sync (Supabase)"><Cloud size={16} /> Cloud</button>
          <button onClick={onToggleLibrary} className={libraryOpen ? "active" : ""} title="Inspiration library"><Library size={16} /> Library</button>
          <button onClick={togglePresentation} title="Presentation mode"><Eye size={16} /> Present</button>
          <button onClick={onShowHelp} title="Keyboard shortcuts"><CircleHelp size={16} /></button>
          <div className="m-export">
            <button onClick={() => setExportOpen(!exportOpen)} title="Export"><Download size={16} /> Export</button>
            {exportOpen && (
              <div className="m-export-menu">
                <label><input type="checkbox" checked={selectionOnly} onChange={(e) => setSelectionOnly(e.target.checked)} /> Selected area only</label>
                <button onClick={() => void doExport("png")}><ImageIcon size={14} /> PNG</button>
                <button onClick={() => void doExport("pdf")}><FileText size={14} /> PDF</button>
                <button onClick={() => void doExport("markdown")}><FileText size={14} /> Markdown</button>
                <button onClick={() => void doExport("json")}><FileJson size={14} /> JSON</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="m-leftbar">
        {tools.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              className={tool === t.id ? "active" : ""}
              onClick={() => setTool(t.id)}
              title={t.label}
            >
              <Icon size={18} />
            </button>
          );
        })}
        <div className="m-divider-vertical" />
        <label className="m-upload" title="Upload an image">
          <ImagePlus size={18} />
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => void onUpload(e.target.files)}
          />
        </label>
      </div>
    </>
  );
}
