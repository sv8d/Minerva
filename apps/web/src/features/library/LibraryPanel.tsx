import { useEffect, useRef, useState } from "react";
import { Library, Plus, Trash2 } from "lucide-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { screenToWorld } from "../../canvas-engine/geometry";
import { newId, useCanvas } from "../../canvas-engine/store";
import { assetStore } from "../../lib/api";
import {
  deserializeTags,
  libraryAdd,
  libraryDelete,
  libraryList,
  parseTags,
  serializeTags,
  type LibraryItemDto,
  type LibraryKind,
} from "./api";
import { libraryItemToInsert } from "./insert";

interface Props {
  projectId: string;
}

const KIND_LABELS: Record<LibraryKind, string> = {
  image: "Image",
  link: "Link",
  note: "Note",
};

export default function LibraryPanel({ projectId }: Props) {
  const [items, setItems] = useState<LibraryItemDto[]>([]);
  const [kind, setKind] = useState<LibraryKind>("link");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [tags, setTags] = useState("");
  const [projectScoped, setProjectScoped] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const insertCount = useRef(0);

  const load = async () => {
    setItems(await libraryList(projectId));
  };

  useEffect(() => {
    void load();
  }, [projectId]);

  const addItem = async (file: File | null) => {
    if (busy) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Title is required.");
      return;
    }
    if (kind === "link" && !url.trim()) {
      setError("URL is required for link items.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let assetPath: string | null = null;
      if (kind === "image") {
        if (!file) {
          setError("Choose an image file to add an image item.");
          return;
        }
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        assetPath = await assetStore(file.name, base64);
      }
      await libraryAdd({
        id: newId("library"),
        projectId: projectScoped ? projectId : null,
        kind,
        title: trimmedTitle,
        url: kind === "image" ? null : url.trim() || null,
        assetPath,
        tags: serializeTags(parseTags(tags)),
        createdAt: Date.now(),
      });
      setTitle("");
      setUrl("");
      setTags("");
      await load();
      setNotice("Added to the library.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const removeItem = async (id: string) => {
    await libraryDelete(id);
    await load();
  };

  const addToBoard = (item: LibraryItemDto) => {
    const viewport = useCanvas.getState().viewport;
    const center = screenToWorld(viewport, window.innerWidth / 2 - 160, window.innerHeight / 2);
    const offset = (insertCount.current % 5) * 28;
    insertCount.current += 1;
    const insert = libraryItemToInsert(item);
    const data = { ...insert.data };
    if (insert.type === "image" && typeof data.assetPath === "string" && data.assetPath) {
      data.src = convertFileSrc(data.assetPath);
    }
    useCanvas.getState().addElementOfType(
      insert.type,
      { x: center.x + offset, y: center.y + offset },
      data
    );
    setNotice("Added to the board. Review and rearrange as needed.");
  };

  return (
    <div className="d-panel lib-panel">
      <div className="c-head">
        <span className="ai-title"><Library size={16} /> Inspiration library</span>
      </div>
      <p className="c-note">Save references once, drop them onto any board. Items scoped to this project appear here alongside global ones.</p>

      <label>Kind
        <select value={kind} onChange={(e) => setKind(e.target.value as LibraryKind)}>
          <option value="link">Link</option>
          <option value="image">Image</option>
          <option value="note">Note</option>
        </select>
      </label>
      <label>Title
        <input value={title} placeholder="Reference title" onChange={(e) => setTitle(e.target.value)} />
      </label>
      {kind !== "image" && (
        <label>URL (optional for notes)
          <input value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} />
        </label>
      )}
      {kind === "image" && (
        <label>Image file
          <input id="lib-image-file" type="file" accept="image/*" />
        </label>
      )}
      <label>Tags (comma-separated)
        <input value={tags} placeholder="typography, dashboard" onChange={(e) => setTags(e.target.value)} />
      </label>
      <label className="lib-check">
        <input type="checkbox" checked={projectScoped} onChange={(e) => setProjectScoped(e.target.checked)} />
        Save to this project only (otherwise global)
      </label>
      <button
        className="ai-generate"
        disabled={busy}
        onClick={() => {
          const fileInput = document.getElementById("lib-image-file") as HTMLInputElement | null;
          void addItem(kind === "image" ? fileInput?.files?.[0] ?? null : null);
        }}
      >
        <Plus size={13} /> Add to library
      </button>
      {error && <p className="d-error">{error}</p>}
      {notice && <p className="c-status">{notice}</p>}

      <div className="lib-list">
        {items.length === 0 && <p className="c-note">Nothing saved yet.</p>}
        {items.map((item) => (
          <div key={item.id} className="lib-item">
            {item.kind === "image" && item.assetPath && (
              <img className="lib-thumb" src={convertFileSrc(item.assetPath)} alt={item.title} />
            )}
            <div className="lib-item-main">
              <strong>{item.title}</strong>
              <small>
                {KIND_LABELS[item.kind]}
                {item.projectId ? " · this project" : " · global"}
                {deserializeTags(item.tags).length > 0 && ` · ${deserializeTags(item.tags).join(", ")}`}
              </small>
            </div>
            <div className="lib-item-actions">
              <button onClick={() => addToBoard(item)}>Add to board</button>
              <button onClick={() => void removeItem(item.id)} title="Remove"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
