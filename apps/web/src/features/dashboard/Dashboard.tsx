import { useEffect, useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { useMinerva } from "../../state/store";
import type { ProjectDto } from "../../lib/api";
import ProjectCard from "./ProjectCard";

export default function Dashboard() {
  const { projects, loading, error, refresh, createProject, deleteProject, setView } = useMinerva();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<ProjectDto | null>(null);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description ?? "").toLowerCase().includes(q)
    );
  }, [projects, query]);

  const submitCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    await createProject({ name, description: newDesc.trim() ? newDesc.trim() : null });
    setCreating(false);
    setNewName("");
    setNewDesc("");
  };

  return (
    <div className="mx-auto max-w-5xl p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Projects</h1>
        <button
          onClick={() => setCreating(true)}
          className="flex items-center gap-2 rounded-md bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> New project
        </button>
      </div>

      <div className="relative mb-6 w-72">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-muted)]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search projects…"
          className="w-full rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--color-accent)]"
        />
      </div>

      {loading && <p className="text-sm text-[var(--color-muted)]">Loading…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!loading && !error && filtered.length === 0 && (
        <p className="text-sm text-[var(--color-muted)]">No projects found.</p>
      )}

      <div className="m-card-grid grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((p) => (
          <ProjectCard
            key={p.id}
            project={p}
            onOpen={() => setView({ name: "project", projectId: p.id })}
            onDelete={setConfirmDelete}
          />
        ))}
      </div>

      {confirmDelete && (
        <div className="m-modal-backdrop fixed inset-0 z-10 flex items-center justify-center bg-black/40">
          <div className="m-modal-card w-full max-w-sm rounded-lg bg-[var(--color-surface)] p-6 shadow-xl">
            <h2 className="mb-2 text-lg font-semibold">Delete project?</h2>
            <p className="mb-4 text-sm text-[var(--color-muted)]">
              “{confirmDelete.name}” will be permanently deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDelete(null)}
                className="rounded-md border border-[var(--color-line)] px-3 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await deleteProject(confirmDelete.id);
                  setConfirmDelete(null);
                }}
                className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {creating && (
        <div className="m-modal-backdrop fixed inset-0 z-10 flex items-center justify-center bg-black/40">
          <div className="m-modal-card w-full max-w-md rounded-lg bg-[var(--color-surface)] p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-semibold">New project</h2>
            <label className="mb-1 block text-sm text-[var(--color-muted)]">Name</label>
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitCreate()}
              className="mb-3 w-full rounded-md border border-[var(--color-line)] px-3 py-2 text-sm"
            />
            <label className="mb-1 block text-sm text-[var(--color-muted)]">Description (optional)</label>
            <textarea
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="mb-4 w-full rounded-md border border-[var(--color-line)] px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setCreating(false)}
                className="rounded-md border border-[var(--color-line)] px-3 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                onClick={submitCreate}
                disabled={!newName.trim()}
                className="rounded-md bg-[var(--color-accent)] px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
