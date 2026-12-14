import Dashboard from "./features/dashboard/Dashboard";
import ProjectWorkspace from "./features/project/ProjectWorkspace";
import CanvasWorkspace from "./features/canvas/CanvasWorkspace";
import { useMinerva } from "./state/store";

export default function App() {
  const view = useMinerva((s) => s.view);
  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center gap-3 border-b border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-3">
        <span className="text-lg font-semibold tracking-wide">MINERVA</span>
        <span className="text-sm text-[var(--color-muted)]">Creative workspace</span>
      </header>
      <main className="flex-1 overflow-auto">
        {view.name === "dashboard" && <Dashboard />}
        {view.name === "project" && <ProjectWorkspace projectId={view.projectId} />}
        {view.name === "board" && <CanvasWorkspace projectId={view.projectId} boardId={view.boardId} />}
      </main>
    </div>
  );
}
