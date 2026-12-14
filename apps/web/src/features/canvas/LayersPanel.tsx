import { ChevronDown, ChevronUp, Eye, EyeOff } from "lucide-react";
import { useCanvas } from "../../canvas-engine/store";
import type { CanvasElement } from "../../canvas-engine/types";

function label(el: CanvasElement): string {
  const data = el.data;
  for (const key of ["label", "title", "text", "caption", "name"]) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.slice(0, 28);
  }
  return el.type;
}

export default function LayersPanel() {
  const elements = useCanvas((s) => s.elements);
  const selection = useCanvas((s) => s.selection);
  const sorted = [...elements].sort((a, b) => b.z - a.z);

  return (
    <div className="m-layers-panel">
      <div className="m-panel-head">Layers</div>
      <div className="m-layers-list">
        {sorted.map((el) => {
          const hidden = el.data.hidden === "true";
          return (
            <div key={el.id} className={`m-layer-row ${selection.includes(el.id) ? "selected" : ""}`}>
              <button
                className="m-layer-select"
                onClick={() => useCanvas.getState().select([el.id])}
                title={el.type}
              >
                <span className="m-layer-type">{el.type.slice(0, 3)}</span>
                <span>{label(el)}</span>
              </button>
              <button
                onClick={() => {
                  useCanvas.getState().updateElements([{ id: el.id, patch: { data: { hidden: hidden ? "false" : "true" } } }]);
                  useCanvas.getState().commit();
                }}
                title={hidden ? "Show" : "Hide"}
              >
                {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          );
        })}
      </div>
      <div className="m-panel-actions">
        <button onClick={() => { useCanvas.getState().reorder("forward"); }} title="Move up"><ChevronUp size={15} /></button>
        <button onClick={() => { useCanvas.getState().reorder("backward"); }} title="Move down"><ChevronDown size={15} /></button>
      </div>
    </div>
  );
}
