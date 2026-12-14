import { useEffect, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { boardCreate, boardList } from "../../lib/api";
import { useMinerva } from "../../state/store";
import type { BoardDto } from "../../lib/api";

interface Props {
  projectId: string;
}

export default function ProjectWorkspace({ projectId }: Props) {
  const { setView } = useMinerva();
  const [boards, setBoards] = useState<BoardDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        setBoards(await boardList(projectId));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [projectId]);

  const submitCreate = async () => {
    const n = name.trim();
    if (!n) return;
    await boardCreate(projectId, n);
    setCreating(false);
    setName("");
    setBoards(await boardList(projectId));
  };

  return (
    <div className="mx-auto max-w-3xl p-8">
      <div className="mb-6 flex items-center justify-between">
        <button
          onClick={() => setView({ name: "dashboard" })}
          className="flex items-center gap-2 text-sm text-[var(--color-muted)] hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> Projects
        </button>
        <h1 className="text-2xl font-semibold">Project</h1>
      </div>

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      <div className="mb-6">
        <button
          onClick={() => setCreating(true)}
          className="flex items-center gap-2 rounded-md bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> New board
        </button>
      </div>

      {boards.length === 0 && <p className="text-sm text-[var(--color-muted)]">No boards yet.</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        {boards.map((b) => (
          <div
            key={b.id}
            className="cursor-pointer rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-4 shadow-sm transition hover:shadow-md"
            onClick={() => setView({ name: "board", projectId, boardId: b.id })}
          >
            <h3 className="text-sm font-semibold">{b.name}</h3>
            <p className="text-xs text-[var(--color-muted)]">
              {new Date(b.createdAt).toLocaleDateString()}
            </p>
          </div>
        ))}
      </div>

      {creating && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-md rounded-lg bg-[var(--color-surface)] p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-semibold">New board</h2>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitCreate()}
              placeholder="Board name"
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
                disabled={!name.trim()}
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
