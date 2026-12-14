import { create } from "zustand";
import {
  projectList,
  projectCreate,
  projectRename,
  projectSetDescription,
  projectDuplicate,
  projectToggleFavorite,
  projectArchive,
  projectUnarchive,
  projectDelete,
  type ProjectDto,
} from "../lib/api";

export type View =
  | { name: "dashboard" }
  | { name: "project"; projectId: string }
  | { name: "board"; projectId: string; boardId: string };

interface MinervaState {
  view: View;
  projects: ProjectDto[];
  loading: boolean;
  error: string | null;
  setView: (view: View) => void;
  refresh: () => Promise<void>;
  createProject: (input: { name: string; description?: string | null }) => Promise<ProjectDto>;
  renameProject: (id: string, name: string) => Promise<void>;
  setProjectDescription: (id: string, description: string | null) => Promise<void>;
  duplicateProject: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  toggleArchive: (id: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
}

export const useMinerva = create<MinervaState>((set, get) => ({
  view: { name: "dashboard" },
  projects: [],
  loading: false,
  error: null,

  setView: (view) => set({ view }),

  refresh: async () => {
    set({ loading: true, error: null });
    try {
      const projects = await projectList();
      set({ projects, loading: false });
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e), loading: false });
    }
  },

  createProject: async (input) => {
    const p = await projectCreate(input);
    await get().refresh();
    return p;
  },

  renameProject: async (id, name) => {
    await projectRename(id, name);
    await get().refresh();
  },

  setProjectDescription: async (id, description) => {
    await projectSetDescription(id, description);
    await get().refresh();
  },

  duplicateProject: async (id) => {
    await projectDuplicate(id);
    await get().refresh();
  },

  toggleFavorite: async (id) => {
    await projectToggleFavorite(id);
    await get().refresh();
  },

  toggleArchive: async (id) => {
    const p = get().projects.find((x) => x.id === id);
    if (!p) return;
    await (p.archived ? projectUnarchive(id) : projectArchive(id));
    await get().refresh();
  },

  deleteProject: async (id) => {
    await projectDelete(id);
    await get().refresh();
  },
}));
