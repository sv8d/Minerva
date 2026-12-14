import { useEffect, useState } from "react";
import { RefreshCw, Save } from "lucide-react";
import { aiRequest } from "../ai/api";
import { docEnsure, docList, docSave, identityGet, type DocDto, type ProjectIdentityDto } from "./api";
import IdentityEditor from "./IdentityEditor";
import { docSectionPrompt } from "./docPrompt";
import { parseDocSection } from "./schemas";
import { exportDocs } from "./exportDocs";

interface Props {
  projectId: string;
}

export default function DocsPanel({ projectId }: Props) {
  const [docs, setDocs] = useState<DocDto[]>([]);
  const [identity, setIdentity] = useState<ProjectIdentityDto | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async (keepSelection = false) => {
    let list = await docList(projectId);
    if (list.length === 0) {
      list = await docEnsure(projectId);
    }
    setDocs(list);
    setSelectedId((current) =>
      keepSelection && current && list.some((d) => d.id === current)
        ? current
        : list.length > 0
          ? list[0].id
          : null
    );
    const identity = await identityGet(projectId);
    setIdentity(identity);
  };

  useEffect(() => {
    void load();
  }, [projectId]);

  const selected = docs.find((d) => d.id === selectedId) ?? null;

  useEffect(() => {
    if (selected) {
      setTitle(selected.title);
      setContent(selected.content);
    }
  }, [selected?.id]);

  const save = async () => {
    if (!selected) return;
    await docSave({ ...selected, title: title.trim() || selected.title, content, updatedAt: Date.now() });
    await load(true);
  };

  const regenerateDoc = async (doc: DocDto) => {
    const { system, user } = docSectionPrompt(doc.kind, doc.title, doc.content);
    const response = await aiRequest(system, user);
    const parsed = parseDocSection(response.content);
    await docSave({ ...doc, content: parsed.content });
  };

  const regenerate = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      await regenerateDoc(selected);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const fillEmptySections = async () => {
    if (busy) return;
    const empty = docs.filter((d) => d.content.trim().length === 0);
    if (empty.length === 0) return;
    setBusy(true);
    setError("");
    try {
      for (const doc of empty) {
        await regenerateDoc(doc);
      }
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      await load(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="d-panel">
      {identity && (
        <IdentityEditor
          projectId={projectId}
          initial={identity}
          onSaved={(updated) => setIdentity(updated)}
        />
      )}
      <div className="d-head">
        <strong>Product brief & blueprint</strong>
        <span>
          <button onClick={() => void fillEmptySections()} disabled={busy} title="AI-generate every empty section">Fill empty</button>
          <button onClick={() => void exportDocs("markdown", projectId)} title="Export as Markdown">MD</button>
          <button onClick={() => void exportDocs("pdf", projectId)} title="Export as PDF">PDF</button>
          <button onClick={() => void load()} title="Refresh"><RefreshCw size={14} /></button>
        </span>
      </div>
      <div className="d-body">
        <div className="d-list">
          {docs.length === 0 && <p className="d-muted">No documents yet.</p>}
          {docs.map((d) => (
            <button key={d.id} className={d.id === selectedId ? "active" : ""} onClick={() => setSelectedId(d.id)}>
              <span>{d.title}</span>
              <span className="d-kind">{d.kind}</span>
            </button>
          ))}
        </div>
        {selected && (
          <div className="d-editor">
            <label>Title
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label>Content (Markdown)
              <textarea rows={12} value={content} onChange={(e) => setContent(e.target.value)} />
            </label>
            <div className="d-actions">
              <button onClick={() => void save()}><Save size={14} /> Save</button>
              <button onClick={() => void regenerate()} disabled={busy}><RefreshCw size={14} /> Regenerate</button>
            </div>
            {error && <p className="d-error">{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
