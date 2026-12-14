import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowDownToLine, ArrowUpToLine, Copy, Group, Trash2, Ungroup } from "lucide-react";
import { useCanvas } from "../../canvas-engine/store";
import { CONNECTOR_SIDES, normalizeConnectorSide } from "../../canvas-engine/geometry";
import type { CanvasElement } from "../../canvas-engine/types";

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export default function PropertyPanel() {
  const { elements, selection, updateElements, commit, deleteSelection, duplicateSelection, groupSelection, ungroupSelection, reorder, align, presentation } = useCanvas();
  if (presentation || selection.length === 0) return null;

  const selected = elements.filter((e) => selection.includes(e.id));
  const el = selected.length === 1 ? selected[0] : null;
  const patch = (p: Partial<CanvasElement>) => {
    if (el) updateElements([{ id: el.id, patch: p }]);
  };
  const patchData = (key: string, value: string) => {
    if (el) updateElements([{ id: el.id, patch: { data: { [key]: value } } }]);
  };
  const num = (value: string, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };

  return (
    <div className="m-property-panel">
      <div className="m-panel-head">
        <span>{selected.length === 1 ? el?.type : `${selected.length} selected`}</span>
        <button onClick={() => useCanvas.getState().clearSelection()}>×</button>
      </div>

      {el && (
        <>
          <div className="m-grid">
            <label>X<input type="number" value={Math.round(el.x)} onChange={(e) => patch({ x: num(e.target.value, el.x) })} onBlur={commit} /></label>
            <label>Y<input type="number" value={Math.round(el.y)} onChange={(e) => patch({ y: num(e.target.value, el.y) })} onBlur={commit} /></label>
            <label>W<input type="number" value={Math.round(el.w)} onChange={(e) => patch({ w: num(e.target.value, el.w) })} onBlur={commit} /></label>
            <label>H<input type="number" value={Math.round(el.h)} onChange={(e) => patch({ h: num(e.target.value, el.h) })} onBlur={commit} /></label>
            <label>Rotation<input type="number" value={Math.round(el.rotation)} onChange={(e) => patch({ rotation: num(e.target.value, 0) })} onBlur={commit} /></label>
            <label>Opacity<input type="number" min="0.1" max="1" step="0.1" value={el.opacity} onChange={(e) => patch({ opacity: num(e.target.value, 1) })} onBlur={commit} /></label>
          </div>

          {(el.type === "note" || el.type === "text") && (
            <label className="m-full">Text
              <textarea value={str(el.data.text)} onChange={(e) => patchData("text", e.target.value)} onBlur={commit} />
            </label>
          )}
          {(el.type === "note" || el.type === "shape") && (
            <label className="m-full">Color
              <input type="color" value={str(el.data.color, "#c2410c")} onChange={(e) => patchData("color", e.target.value)} onBlur={commit} />
            </label>
          )}
          {el.type === "swatch" && (
            <>
              <label className="m-full">Hex
                <input value={str(el.data.hex, "#C2410C")} onChange={(e) => patchData("hex", e.target.value)} onBlur={commit} />
              </label>
              <label className="m-full">Name
                <input value={str(el.data.name)} onChange={(e) => patchData("name", e.target.value)} onBlur={commit} />
              </label>
            </>
          )}
          {el.type === "shape" && (
            <label className="m-full">Shape
              <select value={str(el.data.shape, "rect")} onChange={(e) => { patchData("shape", e.target.value); commit(); }}>
                <option value="rect">Rectangle</option>
                <option value="ellipse">Ellipse</option>
                <option value="line">Line</option>
              </select>
            </label>
          )}
          {el.type === "link" && (
            <>
              <label className="m-full">Title
                <input value={str(el.data.title)} onChange={(e) => patchData("title", e.target.value)} onBlur={commit} />
              </label>
              <label className="m-full">URL
                <input value={str(el.data.url)} onChange={(e) => patchData("url", e.target.value)} onBlur={commit} />
              </label>
              <label className="m-full">Description
                <textarea value={str(el.data.description)} onChange={(e) => patchData("description", e.target.value)} onBlur={commit} />
              </label>
            </>
          )}
          {el.type === "frame" && (
            <label className="m-full">Label
              <input value={str(el.data.label)} onChange={(e) => patchData("label", e.target.value)} onBlur={commit} />
            </label>
          )}
          {el.type === "image" && (
            <>
              <label className="m-full">Caption
                <input value={str(el.data.caption)} onChange={(e) => patchData("caption", e.target.value)} onBlur={commit} />
              </label>
              <label className="m-full">Annotation
                <textarea
                  placeholder="Why did you save this?"
                  value={str(el.data.annotation)}
                  onChange={(e) => patchData("annotation", e.target.value)}
                  onBlur={commit}
                />
              </label>
            </>
          )}
          {el.type === "connector" && (
            <>
              <label className="m-full">From
                <select value={str(el.data.fromId)} onChange={(e) => { patchData("fromId", e.target.value); commit(); }}>
                  <option value="">Free start</option>
                  {elements.filter((x) => x.id !== el.id).map((x) => (
                    <option key={x.id} value={x.id}>{x.type} · {x.id.slice(-6)}</option>
                  ))}
                </select>
              </label>
              <label className="m-full">To
                <select value={str(el.data.toId)} onChange={(e) => { patchData("toId", e.target.value); commit(); }}>
                  <option value="">Free end</option>
                  {elements.filter((x) => x.id !== el.id).map((x) => (
                    <option key={x.id} value={x.id}>{x.type} · {x.id.slice(-6)}</option>
                  ))}
                </select>
              </label>
              <label className="m-full">From side
                <select value={normalizeConnectorSide(el.data.fromSide)} onChange={(e) => { patchData("fromSide", e.target.value); commit(); }}>
                  {CONNECTOR_SIDES.map((side) => (
                    <option key={side} value={side}>{side}</option>
                  ))}
                </select>
              </label>
              <label className="m-full">To side
                <select value={normalizeConnectorSide(el.data.toSide)} onChange={(e) => { patchData("toSide", e.target.value); commit(); }}>
                  {CONNECTOR_SIDES.map((side) => (
                    <option key={side} value={side}>{side}</option>
                  ))}
                </select>
              </label>
            </>
          )}
        </>
      )}

      {selected.length >= 2 && (
        <div className="m-panel-actions">
          <button onClick={() => align("left")} title="Align left"><AlignStartVertical size={15} /></button>
          <button onClick={() => align("centerH")} title="Align horizontal centers"><AlignCenterVertical size={15} /></button>
          <button onClick={() => align("right")} title="Align right"><AlignEndVertical size={15} /></button>
          <button onClick={() => align("top")} title="Align top"><AlignStartHorizontal size={15} /></button>
          <button onClick={() => align("centerV")} title="Align vertical centers"><AlignCenterHorizontal size={15} /></button>
          <button onClick={() => align("bottom")} title="Align bottom"><AlignEndHorizontal size={15} /></button>
        </div>
      )}

      <div className="m-panel-actions">
        <button onClick={() => reorder("front")} title="Bring to front"><ArrowUpToLine size={15} /></button>
        <button onClick={() => reorder("backward")} title="Send backward">↓</button>
        <button onClick={() => reorder("forward")} title="Bring forward">↑</button>
        <button onClick={() => reorder("back")} title="Send to back"><ArrowDownToLine size={15} /></button>
      </div>
      <div className="m-panel-actions">
        <button onClick={groupSelection} disabled={selected.length < 2} title="Group (G)"><Group size={15} /></button>
        <button onClick={ungroupSelection} title="Ungroup (Shift+G)"><Ungroup size={15} /></button>
        <button onClick={duplicateSelection} title="Duplicate (Ctrl+D)"><Copy size={15} /></button>
        <button onClick={deleteSelection} title="Delete (Del)" className="danger"><Trash2 size={15} /></button>
      </div>
    </div>
  );
}
