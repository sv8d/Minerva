import type { Appearance, CanvasElement } from "./types";
import { connectorAnchor } from "./geometry";

interface Props {
  elements: CanvasElement[];
  allElements: CanvasElement[];
  selection: string[];
  appearance: Appearance;
  onSelect: (id: string, additive: boolean) => void;
}

export default function ConnectorLayer({ elements, allElements, selection, appearance, onSelect }: Props) {
  const byId = new Map(allElements.map((e) => [e.id, e]));
  const connectors = elements.filter((e) => e.type === "connector");
  if (connectors.length === 0) return null;

  return (
    <svg
      className="m-connector-layer"
      style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, overflow: "visible", zIndex: 1 }}
    >
      <defs>
        <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
          <polygon points="0 0, 10 3.5, 0 7" fill="#57534e" />
        </marker>
      </defs>
      {connectors.map((c) => {
        const fromId = typeof c.data.fromId === "string" ? c.data.fromId : null;
        const toId = typeof c.data.toId === "string" ? c.data.toId : null;
        const from = fromId && byId.has(fromId) ? connectorAnchor(byId.get(fromId)!, c.data.fromSide) : { x: c.x, y: c.y };
        const to = toId && byId.has(toId) ? connectorAnchor(byId.get(toId)!, c.data.toSide) : { x: c.x + c.w, y: c.y + c.h };
        const selected = selection.includes(c.id);
        return (
          <g key={c.id} onPointerDown={(e) => { e.stopPropagation(); onSelect(c.id, e.shiftKey); }}>
            <line
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke="transparent"
              strokeWidth={16}
              style={{ cursor: "pointer" }}
            />
            <line
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={selected ? "#c2410c" : appearance === "studio" ? "#57534e" : "#292524"}
              strokeWidth={selected ? 3 : 2}
              markerEnd="url(#arrowhead)"
              pointerEvents="none"
            />
          </g>
        );
      })}
    </svg>
  );
}
