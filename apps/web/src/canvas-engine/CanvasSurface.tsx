import { memo, useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import ConnectorLayer from "./ConnectorLayer";
import ElementView from "./ElementView";
import { screenToWorld, unionBoundsOf, rotatedBounds, connectorLineBounds, toScreenRect, rectsIntersect, resizeElement, visibleElements } from "./geometry";
import { useCanvas } from "./store";
import type { Appearance, Bounds, CanvasElement, Point } from "./types";
import { assetStore } from "../lib/api";

type Interaction =
  | { kind: "none" }
  | { kind: "pan"; startX: number; startY: number; vx: number; vy: number }
  | { kind: "drag"; start: Point; originals: Map<string, Point>; moved: boolean }
  | { kind: "resize"; handle: string; original: CanvasElement }
  | { kind: "rotate"; original: CanvasElement; startAngle: number }
  | { kind: "marquee"; start: Point; current: Point; additive: boolean };

const handles = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

function descendants(ids: string[], elements: CanvasElement[]): Set<string> {
  const result = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const el of elements) {
      if (el.parentId && result.has(el.parentId) && !result.has(el.id)) {
        result.add(el.id);
        changed = true;
      }
    }
  }
  return result;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

interface RowProps {
  el: CanvasElement;
  appearance: Appearance;
  selected: boolean;
  editing: boolean;
  onDown: (e: ReactPointerEvent, el: CanvasElement) => void;
  onEdit: (id: string) => void;
  onEditEnd: () => void;
}

const ElementRow = memo(function ElementRow({ el, appearance, selected, editing, onDown, onEdit, onEditEnd }: RowProps) {
  const onUpdate = useCallback(
    (patch: Partial<CanvasElement>) => useCanvas.getState().updateElements([{ id: el.id, patch }]),
    [el.id]
  );
  return (
    <div
      className={`m-element-row ${selected ? "is-selected" : ""}`}
      onPointerDown={(e) => onDown(e, el)}
      style={{ position: "absolute", left: 0, top: 0 }}
    >
      <ElementView
        element={el}
        appearance={appearance}
        editing={editing}
        onUpdate={onUpdate}
        onEditStart={() => onEdit(el.id)}
        onEditEnd={onEditEnd}
      />
    </div>
  );
});

export default function CanvasSurface() {
  const containerRef = useRef<HTMLDivElement>(null);
  const interaction = useRef<Interaction>({ kind: "none" });
  const spaceDown = useRef(false);
  const [marquee, setMarquee] = useState<Bounds | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 1600, height: 900 });
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const {
    elements,
    viewport,
    selection,
    tool,
    appearance,
    presentation,
    focus,
    addElementOfType,
    updateElements,
    select,
    clearSelection,
    commit,
    setTool,
    zoomAt,
    panBy,
    zoomToFit,
    editingId,
    setEditingId,
  } = useCanvas();

  const editingRef = useRef<string | null>(null);
  useEffect(() => { editingRef.current = editingId; }, [editingId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setViewportSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement)) {
        spaceDown.current = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") spaceDown.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const onEdit = useCallback((id: string) => setEditingId(id), [setEditingId]);
  const onEditEnd = useCallback(() => setEditingId(null), [setEditingId]);

  // Type-to-edit: with a single note/text selected, pressing a printable key
  // starts inline editing with that character (Escape/blur commits).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1 || e.key === " ") return;
      const t = e.target as HTMLElement | null;
      if (t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable)) return;
      const s = useCanvas.getState();
      if (s.presentation || s.tool !== "select" || s.selection.length !== 1) return;
      const el = s.elements.find((x) => x.id === s.selection[0]);
      if (!el || (el.type !== "note" && el.type !== "text")) return;
      const current = typeof el.data.text === "string" ? el.data.text : "";
      s.updateElements([{ id: el.id, patch: { data: { ...el.data, text: current + e.key } } }]);
      s.setEditingId(el.id);
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const localPoint = (e: { clientX: number; clientY: number }): Point => {
    const rect = containerRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onBackgroundPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    setEditingId(null);
    setContextMenu(null);
    if (e.button === 1 || tool === "pan" || spaceDown.current) {
      interaction.current = { kind: "pan", startX: e.clientX, startY: e.clientY, vx: viewport.x, vy: viewport.y };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const screen = localPoint(e);
    const world = screenToWorld(viewport, screen.x, screen.y);

    if (tool !== "select") {
      addElementOfType(tool, world);
      return;
    }

    if (!e.shiftKey) clearSelection();
    interaction.current = { kind: "marquee", start: screen, current: screen, additive: e.shiftKey };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onElementPointerDown = useCallback((e: ReactPointerEvent, el: CanvasElement) => {
    const state = useCanvas.getState();
    if (state.presentation) return;
    e.stopPropagation();
    if (e.button !== 0) return;
    const ids0 = state.selection;
    const additive = e.shiftKey;
    let ids = ids0;
    if (additive) {
      ids = ids0.includes(el.id) ? ids0.filter((id) => id !== el.id) : [...ids0, el.id];
    } else if (!ids0.includes(el.id)) {
      ids = [el.id];
    }
    state.select(ids);
    if (editingRef.current === el.id) return;

    const rect = containerRef.current!.getBoundingClientRect();
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const start = screenToWorld(state.viewport, screen.x, screen.y);
    const dragged = descendants(ids, state.elements);
    const originals = new Map<string, Point>();
    for (const element of state.elements) {
      if (dragged.has(element.id)) originals.set(element.id, { x: element.x, y: element.y });
    }
    interaction.current = { kind: "drag", start, originals, moved: false };
    containerRef.current?.setPointerCapture(e.pointerId);
  }, []);

  const onHandlePointerDown = (e: ReactPointerEvent, handle: string, el: CanvasElement) => {
    e.stopPropagation();
    interaction.current = { kind: "resize", handle, original: { ...el, data: { ...el.data } } };
    containerRef.current?.setPointerCapture(e.pointerId);
  };

  const onRotatePointerDown = (e: ReactPointerEvent, el: CanvasElement) => {
    e.stopPropagation();
    const screen = localPoint(e);
    const world = screenToWorld(viewport, screen.x, screen.y);
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    const angle = (Math.atan2(world.y - cy, world.x - cx) * 180) / Math.PI;
    interaction.current = { kind: "rotate", original: { ...el, data: { ...el.data } }, startAngle: angle };
    containerRef.current?.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const current = interaction.current;
    if (current.kind === "none") return;
    const screen = localPoint(e);
    const vp = useCanvas.getState().viewport;

    if (current.kind === "pan") {
      const { setViewport } = useCanvas.getState();
      setViewport({
        ...vp,
        x: current.vx + (e.clientX - current.startX),
        y: current.vy + (e.clientY - current.startY),
      });
      return;
    }

    const world = screenToWorld(vp, screen.x, screen.y);

    if (current.kind === "drag") {
      const dx = world.x - current.start.x;
      const dy = world.y - current.start.y;
      current.moved = true;
      updateElements(
        [...current.originals].map(([id, p]) => ({
          id,
          patch: { x: p.x + dx, y: p.y + dy },
        }))
      );
      return;
    }

    if (current.kind === "resize") {
      const o = current.original;
      updateElements([{ id: o.id, patch: resizeElement(o, current.handle, world) }]);
      return;
    }

    if (current.kind === "rotate") {
      const cx = current.original.x + current.original.w / 2;
      const cy = current.original.y + current.original.h / 2;
      const angle = (Math.atan2(world.y - cy, world.x - cx) * 180) / Math.PI;
      let rotation = current.original.rotation + (angle - current.startAngle);
      if (e.shiftKey) rotation = Math.round(rotation / 15) * 15;
      updateElements([{ id: current.original.id, patch: { rotation } }]);
      return;
    }

    if (current.kind === "marquee") {
      current.current = screen;
      setMarquee({
        x: Math.min(current.start.x, screen.x),
        y: Math.min(current.start.y, screen.y),
        w: Math.abs(screen.x - current.start.x),
        h: Math.abs(screen.y - current.start.y),
      });
    }
  };

  const onPointerUp = () => {
    const current = interaction.current;
    if (current.kind === "drag" && current.moved) commit();
    if (current.kind === "resize" || current.kind === "rotate") commit();
    if (current.kind === "marquee") {
      if (marquee && marquee.w > 3 && marquee.h > 3) {
        const a = screenToWorld(viewport, current.start.x, current.start.y);
        const b = screenToWorld(viewport, current.current.x, current.current.y);
        const rect: Bounds = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
        const hits = useCanvas
          .getState()
          .elements.filter((el) => rectsIntersect(rotatedBounds(el), rect))
          .map((el) => el.id);
        select(hits, current.additive);
      }
      setMarquee(null);
    }
    interaction.current = { kind: "none" };
  };

  const onWheel = (e: ReactWheelEvent) => {
    e.preventDefault();
    const screen = localPoint(e);
    const isZoom = e.ctrlKey || e.metaKey || (Math.abs(e.deltaY) >= 100 && Math.abs(e.deltaX) < 1);
    if (isZoom) zoomAt(screen, Math.exp(-e.deltaY * 0.002));
    else panBy(-e.deltaX, -e.deltaY);
  };

  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (presentation) return;
    const screen = localPoint(e);
    setContextMenu({ x: screen.x, y: screen.y });
  };

  const onDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const screen = localPoint(e);
    const world = screenToWorld(viewport, screen.x, screen.y);
    for (const file of Array.from(e.dataTransfer.files)) {
      if (!file.type.startsWith("image/")) continue;
      const base64 = await readFileAsBase64(file);
      const path = await assetStore(file.name, base64);
      addElementOfType("image", world, { src: convertFileSrc(path), assetPath: path, fileName: file.name, caption: file.name });
    }
  };

  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable)) return;
      if (editingId) return;
      const items = Array.from(e.clipboardData?.items ?? []);
      const image = items.find((i) => i.type.startsWith("image/"));
      if (image) {
        const file = image.getAsFile();
        if (!file) return;
        e.preventDefault();
        try {
          const base64 = await readFileAsBase64(file);
          const path = await assetStore(`pasted-${Date.now()}.png`, base64);
          const rect = containerRef.current?.getBoundingClientRect();
          const world = screenToWorld(viewport, (rect?.width ?? 800) / 2, (rect?.height ?? 600) / 2);
          addElementOfType("image", world, { src: convertFileSrc(path), assetPath: path, caption: "Pasted image" });
        } catch (error) {
          console.error("Image paste failed", error);
        }
        return;
      }
      // No image on the clipboard: Ctrl+V pastes canvas elements from the internal clipboard.
      e.preventDefault();
      useCanvas.getState().paste();
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [viewport, editingId, addElementOfType]);

  const renderElements = visibleElements(elements, viewport, viewportSize);
  const selected = selection.length === 1 ? elements.find((e) => e.id === selection[0]) : undefined;
  const selBounds = unionBoundsOf(
    elements.filter((e) => selection.includes(e.id)),
    (el) => (el.type === "connector" ? connectorLineBounds(el, elements) : rotatedBounds(el))
  );
  const screenRect = selBounds ? toScreenRect(viewport, selBounds) : null;

  const showChrome = !presentation;

  return (
    <div
      ref={containerRef}
      data-surface
      className={`m-surface appearance-${appearance} ${tool === "pan" || spaceDown.current ? "is-panning" : ""} ${focus ? "is-focused" : ""}`}
      onPointerDown={onBackgroundPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onContextMenu={onContextMenu}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <div
        className="m-world"
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        }}
      >
        <ConnectorLayer
          elements={renderElements}
          allElements={elements}
          selection={selection}
          appearance={appearance}
          onSelect={(id, additive) => select([id], additive)}
        />
        {renderElements.map((el) => (
          <ElementRow
            key={el.id}
            el={el}
            appearance={appearance}
            selected={selection.includes(el.id)}
            editing={editingId === el.id}
            onDown={onElementPointerDown}
            onEdit={onEdit}
            onEditEnd={onEditEnd}
          />
        ))}
      </div>

      {showChrome && screenRect && (
        <div className="m-selection" style={{ ...screenRect, pointerEvents: "none" }}>
          {selected && selected.type !== "connector" && (
            <>
              <div
                className="m-rotate-handle"
                style={{ left: screenRect.width / 2, top: -28, pointerEvents: "auto" }}
                onPointerDown={(e) => onRotatePointerDown(e, selected)}
              />
              {handles.map((handle) => {
                const hx = handle.includes("w") ? 0 : handle.includes("e") ? screenRect.width : screenRect.width / 2;
                const hy = handle.includes("n") ? 0 : handle.includes("s") ? screenRect.height : screenRect.height / 2;
                return (
                  <div
                    key={handle}
                    className={`m-handle m-handle-${handle}`}
                    style={{ left: hx, top: hy, pointerEvents: "auto" }}
                    onPointerDown={(e) => onHandlePointerDown(e, handle, selected)}
                  />
                );
              })}
            </>
          )}
        </div>
      )}

      {marquee && (
        <div
          className="m-marquee"
          style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
        />
      )}

      {contextMenu && !presentation && (
        <div
          className="m-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button onClick={() => {
            const s = useCanvas.getState();
            s.paste(screenToWorld(viewport, contextMenu.x, contextMenu.y));
            setContextMenu(null);
          }}>Paste</button>
          <button onClick={() => { useCanvas.getState().duplicateSelection(); setContextMenu(null); }}>Duplicate</button>
          <button onClick={() => { useCanvas.getState().groupSelection(); setContextMenu(null); }}>Group</button>
          <button onClick={() => { useCanvas.getState().ungroupSelection(); setContextMenu(null); }}>Ungroup</button>
          <button onClick={() => { useCanvas.getState().reorder("front"); setContextMenu(null); }}>Bring to front</button>
          <button onClick={() => { useCanvas.getState().reorder("back"); setContextMenu(null); }}>Send to back</button>
          <button onClick={() => {
            zoomToFit({ width: window.innerWidth, height: window.innerHeight }, true);
            setContextMenu(null);
          }}>Zoom to selection</button>
          <button className="danger" onClick={() => { useCanvas.getState().deleteSelection(); setContextMenu(null); }}>Delete</button>
        </div>
      )}

      {elements.length === 0 && (
        <div className="m-empty-state">
          <h2>Start with a thought.</h2>
          <p>Pick a tool on the left and click anywhere to place it.</p>
          <button onClick={() => { setTool("note"); }}>Add a sticky note</button>
        </div>
      )}
    </div>
  );
}
