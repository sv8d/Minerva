import { create } from "zustand";
import { unionBounds } from "./geometry";
import type {
  Appearance,
  CanvasElement,
  ElementType,
  Point,
  Tool,
  Viewport,
} from "./types";

let counter = 0;
export function newId(prefix = "el"): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}

function cloneElements(elements: CanvasElement[]): CanvasElement[] {
  return elements.map((e) => ({ ...e, data: { ...e.data } }));
}

const defaults: Record<ElementType, { w: number; h: number; data: Record<string, unknown> }> = {
  note: { w: 200, h: 160, data: { text: "New note", color: "#f2dfa8" } },
  text: { w: 260, h: 100, data: { text: "Text" } },
  image: { w: 280, h: 200, data: { src: "", caption: "", annotation: "", fileName: "" } },
  swatch: { w: 150, h: 100, data: { color: "#c2410c", name: "Accent", hex: "#C2410C" } },
  link: { w: 240, h: 140, data: { url: "", title: "Web reference", description: "" } },
  shape: { w: 160, h: 120, data: { shape: "rect", color: "#292524" } },
  frame: { w: 520, h: 360, data: { label: "Frame" } },
  connector: { w: 200, h: 0, data: { label: "", color: "#292524" } },
};

interface Patch {
  id: string;
  patch: Partial<CanvasElement>;
}

interface CanvasState {
  boardId: string | null;
  elements: CanvasElement[];
  viewport: Viewport;
  selection: string[];
  tool: Tool;
  appearance: Appearance;
  presentation: boolean;
  focus: boolean;
  clipboard: CanvasElement[];
  history: CanvasElement[][];
  historyIndex: number;
  dirty: boolean;
  saving: boolean;
  editingId: string | null;

  loadBoard: (boardId: string, elements: CanvasElement[]) => void;
  setTool: (tool: Tool) => void;
  setAppearance: (appearance: Appearance) => void;
  togglePresentation: () => void;
  toggleFocus: () => void;
  setViewport: (v: Viewport) => void;
  panBy: (dx: number, dy: number) => void;
  zoomAt: (screen: Point, factor: number) => void;
  zoomToFit: (size: { width: number; height: number }, selectionOnly?: boolean) => void;
  addElementOfType: (type: ElementType, at: Point, data?: Record<string, unknown>) => string;
  addElement: (element: CanvasElement) => void;
  updateElements: (patches: Patch[]) => void;
  commit: () => void;
  undo: () => void;
  redo: () => void;
  select: (ids: string[], additive?: boolean) => void;
  clearSelection: () => void;
  deleteSelection: () => void;
  duplicateSelection: () => void;
  copySelection: () => void;
  cutSelection: () => void;
  paste: (at?: Point) => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  reorder: (direction: "front" | "back" | "forward" | "backward") => void;
  align: (direction: "left" | "centerH" | "right" | "top" | "centerV" | "bottom") => void;
  setSaving: (saving: boolean) => void;
  markSaved: () => void;
  setEditingId: (id: string | null) => void;
}

export const useCanvas = create<CanvasState>((set, get) => {
  const pushHistory = (elements: CanvasElement[]) => {
    const history = get().history.slice(0, get().historyIndex + 1);
    history.push(cloneElements(elements));
    set({ history, historyIndex: history.length - 1, dirty: true });
  };

  const selectedElements = () => {
    const s = new Set(get().selection);
    return get().elements.filter((e) => s.has(e.id));
  };

  return {
    boardId: null,
    elements: [],
    viewport: { x: 80, y: 80, zoom: 1 },
    selection: [],
    tool: "select",
    appearance: "studio",
    presentation: false,
    focus: false,
    clipboard: [],
    history: [],
    historyIndex: -1,
    dirty: false,
    saving: false,
    editingId: null,

    loadBoard: (boardId, elements) => {
      const loaded = cloneElements(elements);
      set({
        boardId,
        elements: loaded,
        history: [cloneElements(loaded)],
        historyIndex: 0,
        selection: [],
        editingId: null,
        tool: "select",
        dirty: false,
        viewport: { x: 80, y: 80, zoom: 1 },
      });
    },

    setTool: (tool) => set({ tool }),
    setAppearance: (appearance) => set({ appearance }),
    togglePresentation: () => set((s) => ({ presentation: !s.presentation, selection: [] })),
    toggleFocus: () => set((s) => ({ focus: !s.focus })),
    setViewport: (viewport) => set({ viewport }),
    panBy: (dx, dy) =>
      set((s) => ({ viewport: { ...s.viewport, x: s.viewport.x + dx, y: s.viewport.y + dy } })),

    zoomAt: (screen, factor) => {
      const v = get().viewport;
      const zoom = Math.min(4, Math.max(0.15, v.zoom * factor));
      const wx = (screen.x - v.x) / v.zoom;
      const wy = (screen.y - v.y) / v.zoom;
      set({ viewport: { zoom, x: screen.x - wx * zoom, y: screen.y - wy * zoom } });
    },

    zoomToFit: (size, selectionOnly = false) => {
      const source = selectionOnly ? selectedElements() : get().elements;
      const bounds = unionBounds(source);
      if (!bounds || bounds.w <= 0 || bounds.h <= 0) {
        set({ viewport: { x: size.width / 2, y: size.height / 2, zoom: 1 } });
        return;
      }
      const padding = 100;
      const zoom = Math.min(
        2,
        Math.max(0.15, Math.min((size.width - padding * 2) / bounds.w, (size.height - padding * 2) / bounds.h))
      );
      set({
        viewport: {
          zoom,
          x: size.width / 2 - (bounds.x + bounds.w / 2) * zoom,
          y: size.height / 2 - (bounds.y + bounds.h / 2) * zoom,
        },
      });
    },

    addElementOfType: (type, at, data) => {
      const template = defaults[type];
      const id = newId(type);
      const now = Date.now();
      const z = get().elements.reduce((max, e) => Math.max(max, e.z), 0) + 1;
      const element: CanvasElement = {
        id,
        boardId: get().boardId ?? "",
        type,
        x: at.x - template.w / 2,
        y: at.y - template.h / 2,
        w: template.w,
        h: template.h,
        rotation: 0,
        opacity: 1,
        parentId: null,
        z,
        data: { ...template.data, ...(data ?? {}) },
        createdAt: now,
        updatedAt: now,
      };
      const elements = [...get().elements, element];
      set({ elements, selection: [id], tool: "select" });
      pushHistory(elements);
      return id;
    },

    addElement: (element) => {
      const elements = [...get().elements, element];
      set({ elements, selection: [element.id] });
      pushHistory(elements);
    },

    updateElements: (patches) => {
      const map = new Map(patches.map((p) => [p.id, p.patch]));
      const elements = get().elements.map((e) => {
        const patch = map.get(e.id);
        if (!patch) return e;
        return {
          ...e,
          ...patch,
          data: patch.data ? { ...e.data, ...patch.data } : e.data,
          updatedAt: Date.now(),
        };
      });
      set({ elements, dirty: true });
    },

    commit: () => pushHistory(get().elements),

    undo: () => {
      const { history, historyIndex } = get();
      if (historyIndex <= 0) return;
      const index = historyIndex - 1;
      set({
        elements: cloneElements(history[index]),
        historyIndex: index,
        selection: [],
        dirty: true,
      });
    },

    redo: () => {
      const { history, historyIndex } = get();
      if (historyIndex >= history.length - 1) return;
      const index = historyIndex + 1;
      set({
        elements: cloneElements(history[index]),
        historyIndex: index,
        selection: [],
        dirty: true,
      });
    },

    select: (ids, additive = false) => {
      const current = get().selection;
      set({ selection: additive ? Array.from(new Set([...current, ...ids])) : ids });
    },

    clearSelection: () => set({ selection: [] }),

    deleteSelection: () => {
      const selected = new Set(get().selection);
      const editingId = get().editingId;
      const elements = get().elements.filter(
        (e) => !selected.has(e.id) && !(e.parentId && selected.has(e.parentId))
      );
      set({
        elements,
        selection: [],
        editingId: editingId && selected.has(editingId) ? null : editingId,
      });
      pushHistory(elements);
    },

    duplicateSelection: () => {
      const selected = selectedElements();
      if (selected.length === 0) return;
      const idMap = new Map<string, string>();
      const clones = selected.map((e) => {
        const id = newId(e.type);
        idMap.set(e.id, id);
        return {
          ...e,
          id,
          x: e.x + 28,
          y: e.y + 28,
          parentId: e.parentId ? idMap.get(e.parentId) ?? null : null,
          data: { ...e.data },
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
      });
      const elements = [...get().elements, ...clones];
      set({ elements, selection: clones.map((c) => c.id) });
      pushHistory(elements);
    },

    copySelection: () => set({ clipboard: cloneElements(selectedElements()) }),

    cutSelection: () => {
      get().copySelection();
      get().deleteSelection();
    },

    paste: (at) => {
      const clipboard = get().clipboard;
      if (clipboard.length === 0) return;
      const first = clipboard[0];
      const dx = at ? at.x - first.x : 28;
      const dy = at ? at.y - first.y : 28;
      const clones = clipboard.map((e) => ({
        ...e,
        id: newId(e.type),
        x: e.x + dx,
        y: e.y + dy,
        data: { ...e.data },
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }));
      const elements = [...get().elements, ...clones];
      set({ elements, selection: clones.map((c) => c.id) });
      pushHistory(elements);
    },

    groupSelection: () => {
      const selected = selectedElements();
      if (selected.length < 2) return;
      const bounds = unionBounds(selected);
      if (!bounds) return;
      const now = Date.now();
      const frame: CanvasElement = {
        id: newId("group"),
        boardId: get().boardId ?? "",
        type: "frame",
        x: bounds.x - 20,
        y: bounds.y - 20,
        w: bounds.w + 40,
        h: bounds.h + 40,
        rotation: 0,
        opacity: 1,
        parentId: null,
        z: Math.min(...selected.map((e) => e.z)) - 1,
        data: { label: "Group" },
        createdAt: now,
        updatedAt: now,
      };
      const ids = new Set(selected.map((e) => e.id));
      const elements = [
        ...get().elements.map((e) => (ids.has(e.id) ? { ...e, parentId: frame.id } : e)),
        frame,
      ];
      set({ elements, selection: [frame.id] });
      pushHistory(elements);
    },

    ungroupSelection: () => {
      const selected = selectedElements();
      const frames = selected.filter((e) => e.type === "frame");
      if (frames.length === 0) return;
      const frameIds = new Set(frames.map((f) => f.id));
      const elements = get()
        .elements.filter((e) => !frameIds.has(e.id))
        .map((e) => (e.parentId && frameIds.has(e.parentId) ? { ...e, parentId: null } : e));
      set({ elements, selection: [] });
      pushHistory(elements);
    },

    reorder: (direction) => {
      const selected = new Set(get().selection);
      const zValues = get().elements.map((e) => e.z);
      const min = Math.min(...zValues, 0) - 1;
      const max = Math.max(...zValues, 0) + 1;
      const elements = get().elements.map((e) => {
        if (!selected.has(e.id)) return e;
        switch (direction) {
          case "front": return { ...e, z: max };
          case "back": return { ...e, z: min };
          case "forward": return { ...e, z: e.z + 1 };
          case "backward": return { ...e, z: e.z - 1 };
        }
      });
      set({ elements });
      pushHistory(elements);
    },

    align: (direction) => {
      const selected = selectedElements();
      const bounds = unionBounds(selected);
      if (selected.length < 2 || !bounds) return;
      const updates = selected.map((e) => {
        switch (direction) {
          case "left": return { id: e.id, patch: { x: bounds.x } };
          case "centerH": return { id: e.id, patch: { x: bounds.x + (bounds.w - e.w) / 2 } };
          case "right": return { id: e.id, patch: { x: bounds.x + bounds.w - e.w } };
          case "top": return { id: e.id, patch: { y: bounds.y } };
          case "centerV": return { id: e.id, patch: { y: bounds.y + (bounds.h - e.h) / 2 } };
          case "bottom": return { id: e.id, patch: { y: bounds.y + bounds.h - e.h } };
        }
      });
      get().updateElements(updates);
      pushHistory(get().elements);
    },

    setSaving: (saving) => set({ saving }),
    markSaved: () => set({ dirty: false }),
    setEditingId: (editingId) => set({ editingId }),
  };
});
