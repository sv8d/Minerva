import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import CanvasSurface from "../../canvas-engine/CanvasSurface";
import { useCanvas } from "../../canvas-engine/store";
import type { CanvasElement, ElementType } from "../../canvas-engine/types";
import { boardList, boardLoadElements, boardSaveElements, type ElementDto } from "../../lib/api";
import { useMinerva } from "../../state/store";
import AIPanel from "../ai/AIPanel";
import CloudPanel from "../cloud/CloudPanel";
import DocsPanel from "../docs/DocsPanel";
import LibraryPanel from "../library/LibraryPanel";
import LayersPanel from "./LayersPanel";
import Minimap from "./Minimap";
import PropertyPanel from "./PropertyPanel";
import Toolbar from "./Toolbar";

interface Props {
  projectId: string;
  boardId: string;
}

function dtoToElement(dto: ElementDto): CanvasElement {
  let data: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(dto.data);
    if (parsed && typeof parsed === "object") data = parsed;
  } catch {
    data = {};
  }
  return {
    id: dto.id,
    boardId: dto.boardId,
    type: dto.type as ElementType,
    x: dto.x,
    y: dto.y,
    w: dto.w,
    h: dto.h,
    rotation: dto.rotation,
    opacity: dto.opacity,
    parentId: dto.parentId,
    z: dto.z,
    data,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

function elementToDto(el: CanvasElement): ElementDto {
  return {
    id: el.id,
    boardId: el.boardId,
    type: el.type,
    x: el.x,
    y: el.y,
    w: el.w,
    h: el.h,
    rotation: el.rotation,
    opacity: el.opacity,
    parentId: el.parentId,
    z: el.z,
    data: JSON.stringify(el.data),
    createdAt: el.createdAt,
    updatedAt: el.updatedAt,
  };
}

export default function CanvasWorkspace({ projectId, boardId }: Props) {
  const projects = useMinerva((s) => s.projects);
  const setView = useMinerva((s) => s.setView);
  const [boardName, setBoardName] = useState("Board");
  const [showLayers, setShowLayers] = useState(false);
  const [showDocs, setShowDocs] = useState(false);
  const [showCloud, setShowCloud] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const saveTimer = useRef<number | null>(null);
  const presentation = useCanvas((s) => s.presentation);
  const elements = useCanvas((s) => s.elements);
  const saving = useCanvas((s) => s.saving);
  const dirty = useCanvas((s) => s.dirty);

  useEffect(() => {
    let cancelled = false;
    void boardList(projectId).then((boards) => {
      const board = boards.find((b) => b.id === boardId);
      if (!cancelled && board) setBoardName(board.name);
    });
    void boardLoadElements(boardId).then((dtos) => {
      if (!cancelled) useCanvas.getState().loadBoard(boardId, dtos.map(dtoToElement));
    });
    return () => {
      cancelled = true;
    };
  }, [projectId, boardId]);

  useEffect(() => {
    const unsub = useCanvas.subscribe((state, prev) => {
      if (!state.dirty || state.saving || state.elements === prev.elements) return;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(async () => {
        const current = useCanvas.getState();
        if (!current.dirty || !current.boardId) return;
        current.setSaving(true);
        try {
          await boardSaveElements(current.boardId, current.elements.map(elementToDto));
          current.markSaved();
        } catch (error) {
          console.error("Autosave failed", error);
        } finally {
          current.setSaving(false);
        }
      }, 600);
    });
    return () => {
      unsub();
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      const state = useCanvas.getState();
      if (state.dirty && state.boardId) {
        void boardSaveElements(state.boardId, state.elements.map(elementToDto)).catch((e) =>
          console.error("Final save failed", e)
        );
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) return;
      const s = useCanvas.getState();
      if (s.editingId) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === "z") { e.preventDefault(); e.shiftKey ? s.redo() : s.undo(); }
      else if (mod && key === "y") { e.preventDefault(); s.redo(); }
      else if (mod && key === "c") { e.preventDefault(); s.copySelection(); }
      else if (mod && key === "x") { e.preventDefault(); s.cutSelection(); }
      else if (mod && key === "v") { e.preventDefault(); s.paste(); }
      else if (mod && key === "d") { e.preventDefault(); s.duplicateSelection(); }
      else if (mod && key === "a") { e.preventDefault(); s.select(s.elements.map((el) => el.id)); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); s.deleteSelection(); }
      else if (e.key === "Escape") { setShowHelp(false); setShowLayers(false); s.clearSelection(); s.setTool("select"); }
      else if (key === "v") s.setTool("select");
      else if (key === "h") s.setTool("pan");
      else if (key === "f") s.toggleFocus();
      else if (key === "g") { if (e.shiftKey) s.ungroupSelection(); else s.groupSelection(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const projectName = projects.find((p) => p.id === projectId)?.name ?? "Project";
  const frames = elements.filter((el) => el.type === "frame");

  return (
    <div className="m-workspace">
      <Toolbar
        projectName={projectName}
        boardName={boardName}
        onBack={() => setView({ name: "project", projectId })}
        onToggleLayers={() => setShowLayers((v) => !v)}
        onShowHelp={() => setShowHelp(true)}
        onToggleAI={() => setShowAI((v) => !v)}
        aiOpen={showAI}
        onToggleDocs={() => setShowDocs((v) => !v)}
        docsOpen={showDocs}
        onToggleCloud={() => setShowCloud((v) => !v)}
        cloudOpen={showCloud}
        onToggleLibrary={() => setShowLibrary((v) => !v)}
        libraryOpen={showLibrary}
      />
      <CanvasSurface />
      {!showAI && <PropertyPanel />}
      {showAI && <AIPanel projectId={projectId} onClose={() => setShowAI(false)} />}
      {showLayers && <LayersPanel />}
      {showDocs && <DocsPanel projectId={projectId} />}
      {showCloud && <CloudPanel />}
      {showLibrary && <LibraryPanel projectId={projectId} />}
      <Minimap />

      {showHelp && (
        <div className="m-help-overlay" onClick={() => setShowHelp(false)}>
          <div className="m-help-card" onClick={(e) => e.stopPropagation()}>
            <div className="m-panel-head">
              <span>Keyboard shortcuts</span>
              <button onClick={() => setShowHelp(false)}>×</button>
            </div>
            <dl>
              <dt>V / H</dt><dd>Select / Pan tool</dd>
              <dt>Space + drag</dt><dd>Pan the canvas</dd>
              <dt>Wheel / Ctrl+wheel</dt><dd>Pan / Zoom</dd>
              <dt>Double-click</dt><dd>Edit note or text</dd>
              <dt>Ctrl+Z / Ctrl+Y</dt><dd>Undo / Redo</dd>
              <dt>Ctrl+C / X / V</dt><dd>Copy / Cut / Paste</dd>
              <dt>Ctrl+D</dt><dd>Duplicate selection</dd>
              <dt>Ctrl+A</dt><dd>Select all</dd>
              <dt>Shift+drag</dt><dd>Add to selection</dd>
              <dt>Shift while rotating</dt><dd>Snap to 15°</dd>
              <dt>Delete</dt><dd>Delete selection</dd>
              <dt>G / Shift+G</dt><dd>Group / Ungroup</dd>
              <dt>F</dt><dd>Focus mode</dd>
              <dt>Esc</dt><dd>Clear selection / Close panels</dd>
            </dl>
          </div>
        </div>
      )}

      {presentation && (
        <div className="m-presentation-bar">
          <button onClick={() => useCanvas.getState().togglePresentation()}><X size={16} /> Exit</button>
          <span>{projectName} — {boardName}</span>
          <div>
            {frames.length === 0 ? (
              <span className="m-presentation-hint">Add frames to navigate between areas</span>
            ) : (
              frames.map((frame) => (
                <button
                  key={frame.id}
                  onClick={() => {
                    const s = useCanvas.getState();
                    s.select([frame.id]);
                    s.zoomToFit({ width: window.innerWidth, height: window.innerHeight }, true);
                  }}
                >
                  {String(frame.data.label ?? "Frame")}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      <div className="m-save-status">{saving ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}</div>
    </div>
  );
}
