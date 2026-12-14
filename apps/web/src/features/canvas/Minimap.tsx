import type { PointerEvent as ReactPointerEvent } from "react";
import { unionBounds } from "../../canvas-engine/geometry";
import { useCanvas } from "../../canvas-engine/store";
import type { Bounds } from "../../canvas-engine/types";

const WIDTH = 180;
const HEIGHT = 120;

export default function Minimap() {
  const elements = useCanvas((s) => s.elements);
  const viewport = useCanvas((s) => s.viewport);
  const presentation = useCanvas((s) => s.presentation);
  if (presentation || elements.length === 0) return null;

  const worldView: Bounds = {
    x: -viewport.x / viewport.zoom,
    y: -viewport.y / viewport.zoom,
    w: window.innerWidth / viewport.zoom,
    h: window.innerHeight / viewport.zoom,
  };
  const board = unionBounds(elements);
  if (!board) return null;
  const x = Math.min(board.x, worldView.x) - 80;
  const y = Math.min(board.y, worldView.y) - 80;
  const right = Math.max(board.x + board.w, worldView.x + worldView.w) + 80;
  const bottom = Math.max(board.y + board.h, worldView.y + worldView.h) + 80;
  const bounds: Bounds = { x, y, w: Math.max(right - x, 1), h: Math.max(bottom - y, 1) };
  const scale = Math.min(WIDTH / bounds.w, HEIGHT / bounds.h);
  const ox = (WIDTH - bounds.w * scale) / 2;
  const oy = (HEIGHT - bounds.h * scale) / 2;
  const px = (wx: number) => ox + (wx - bounds.x) * scale;
  const py = (wy: number) => oy + (wy - bounds.y) * scale;

  const jump = (e: ReactPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const wx = bounds.x + ((e.clientX - rect.left) - ox) / scale;
    const wy = bounds.y + ((e.clientY - rect.top) - oy) / scale;
    const v = useCanvas.getState().viewport;
    useCanvas.getState().setViewport({
      ...v,
      x: window.innerWidth / 2 - wx * v.zoom,
      y: window.innerHeight / 2 - wy * v.zoom,
    });
  };

  return (
    <div className="m-minimap" title="Click to navigate">
      <svg width={WIDTH} height={HEIGHT} onPointerDown={jump}>
        <rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="#faf9f7" />
        {elements.map((el) => (
          <rect
            key={el.id}
            x={px(Math.min(el.x, el.x + el.w))}
            y={py(Math.min(el.y, el.y + el.h))}
            width={Math.max(2, Math.abs(el.w) * scale)}
            height={Math.max(2, Math.abs(el.h) * scale)}
            fill={el.type === "note" ? "#e8c86a" : el.type === "image" ? "#a8a29e" : "#c2410c"}
            opacity={0.55}
          />
        ))}
        <rect
          x={px(worldView.x)}
          y={py(worldView.y)}
          width={Math.max(4, worldView.w * scale)}
          height={Math.max(4, worldView.h * scale)}
          fill="none"
          stroke="#c2410c"
          strokeWidth={1.5}
        />
      </svg>
    </div>
  );
}
