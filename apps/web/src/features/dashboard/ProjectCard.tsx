import { useState } from "react";
import { Archive, ArchiveRestore, Copy, Pencil, Star, Trash2 } from "lucide-react";
import { projectDuplicate } from "../../lib/api";
import { useMinerva } from "../../state/store";
import type { ProjectDto } from "../../lib/api";

interface Props {
  project: ProjectDto;
  onOpen: () => void;
  onDelete: (p: ProjectDto) => void;
}

export default function ProjectCard({ project, onOpen, onDelete }: Props) {
  const { renameProject, setProjectDescription, toggleFavorite, toggleArchive } = useMinerva();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(project.name);
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState(project.description ?? "");

  const commitRename = async () => {
    const name = draft.trim();
    if (name && name !== project.name) await renameProject(project.id, name);
    setEditing(false);
  };

  const commitDesc = async () => {
    const d = descDraft.trim() ? descDraft.trim() : null;
    if ((d ?? null) !== (project.description ?? null)) {
      await setProjectDescription(project.id, d);
    }
    setEditingDesc(false);
  };

  const duplicate = async () => {
    await projectDuplicate(project.id);
  };

  return (
    <div
      className="flex cursor-pointer flex-col gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]"
      onClick={onOpen}
    >
      <div className="flex items-start justify-between gap-2">
        {editing ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") void commitRename();
              if (e.key === "Escape") setEditing(false);
            }}
            className="w-full rounded-md border border-[var(--color-accent)] px-2 py-1 text-sm font-medium"
          />
        ) : (
          <h3 className="text-sm font-semibold">{project.name}</h3>
        )}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setEditing(!editing);
            setDraft(project.name);
          }}
          className="text-[var(--color-muted)] hover:text-ink"
          title="Rename"
        >
          <Pencil className="h-4 w-4" />
        </button>
      </div>

      {editingDesc ? (
        <textarea
          autoFocus
          value={descDraft}
          onChange={(e) => setDescDraft(e.target.value)}
          onBlur={commitDesc}
          className="w-full rounded-md border border-[var(--color-line)] p-2 text-xs"
        />
      ) : (
        <p
          className="line-clamp-2 text-xs text-[var(--color-muted)]"
          onDoubleClick={() => {
            setEditingDesc(true);
            setDescDraft(project.description ?? "");
          }}
        >
          {project.description ?? "No description"}
        </p>
      )}

      <div className="mt-1 flex items-center justify-between text-xs text-[var(--color-muted)]">
        <span>
          {new Date(project.createdAt).toLocaleDateString()} –{" "}
          {new Date(project.updatedAt).toLocaleDateString()}
        </span>
        <span className="flex gap-1">
          <button
            onClick={(e) => {
              e.stopPropagation();
              void toggleFavorite(project.id);
            }}
            title={project.favorite ? "Unfavorite" : "Favorite"}
            className="rounded p-1 hover:bg-[var(--color-accent-soft)]"
          >
            <Star
              className={`h-4 w-4 ${project.favorite ? "fill-[var(--color-accent)] text-[var(--color-accent)]" : ""}`}
            />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              void toggleArchive(project.id);
            }}
            title={project.archived ? "Unarchive" : "Archive"}
            className="rounded p-1 hover:bg-[var(--color-accent-soft)]"
          >
            {project.archived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              void duplicate();
            }}
            title="Duplicate"
            className="rounded p-1 hover:bg-[var(--color-accent-soft)]"
          >
            <Copy className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onDelete(project);
            }}
            title="Delete"
            className="rounded p-1 text-red-600 hover:bg-red-50"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </span>
      </div>
    </div>
  );
}
