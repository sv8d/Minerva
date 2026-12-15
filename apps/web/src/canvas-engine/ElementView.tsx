import type { MouseEvent, ReactNode } from "react";
import ImageView from "./ImageView";
import type { Appearance, CanvasElement } from "./types";

interface Props {
  element: CanvasElement;
  appearance: Appearance;
  editing: boolean;
  onUpdate: (patch: Partial<CanvasElement>) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export default function ElementView({ element, appearance, editing, onUpdate, onEditStart, onEditEnd }: Props) {
  const d = element.data;
  if (asString(d.hidden) === "true") return null;
  const text = asString(d.text);
  const color = asString(d.color, "#292524");

  const startEdit = (e: MouseEvent) => {
    e.stopPropagation();
    onEditStart();
  };

  const commitText = (value: string) => {
    onUpdate({ data: { ...d, text: value } });
    onEditEnd();
  };

  const focusEnd = (node: HTMLTextAreaElement | null) => {
    if (!node) return;
    node.focus();
    const end = node.value.length;
    node.setSelectionRange(end, end);
  };

  const editorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.currentTarget.blur();
    }
  };

  let body: ReactNode = null;

  switch (element.type) {
    case "note":
      body = editing ? (
        <textarea
          ref={focusEnd}
          className="m-element-textarea"
          defaultValue={text}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={editorKeyDown}
          onBlur={(e) => commitText(e.currentTarget.value)}
        />
      ) : (
        <div className="m-element-text" onDoubleClick={startEdit}>
          {text || "Double-click to edit"}
        </div>
      );
      break;
    case "text":
      body = editing ? (
        <textarea
          ref={focusEnd}
          className="m-element-textarea"
          defaultValue={text}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={editorKeyDown}
          onBlur={(e) => commitText(e.currentTarget.value)}
        />
      ) : (
        <div className="m-element-text m-text-block" onDoubleClick={startEdit}>
          {text || "Double-click to edit"}
        </div>
      );
      break;
    case "image": {
      const src = asString(d.src);
      body = (
        <div className="m-image-card">
          {src ? (
            <ImageView src={src} assetPath={asString(d.assetPath)} alt={asString(d.caption, "Image reference")} />
          ) : (
            <div className="m-image-empty">Drop an image</div>
          )}
          <div className="m-image-caption">{asString(d.caption)}</div>
        </div>
      );
      break;
    }
    case "swatch": {
      const hex = asString(d.hex, asString(d.color, "#C2410C"));
      body = (
        <div className="m-swatch">
          <div className="m-swatch-chip" style={{ background: hex }} />
          <div className="m-swatch-meta">
            <strong>{asString(d.name, "Color")}</strong>
            <span>{hex}</span>
          </div>
        </div>
      );
      break;
    }
    case "link": {
      const url = asString(d.url);
      body = (
        <div className="m-link-card">
          <strong>{asString(d.title, "Web reference")}</strong>
          <span>{asString(d.description)}</span>
          {url && (
            <a href={url} target="_blank" rel="noreferrer" onPointerDown={(e) => e.stopPropagation()}>
              {url}
            </a>
          )}
        </div>
      );
      break;
    }
    case "shape": {
      const shape = asString(d.shape, "rect");
      body = (
        <div
          className={`m-shape m-shape-${shape}`}
          style={
            shape === "line"
              ? { borderTopColor: color }
              : { background: shape === "rect" ? color : "transparent", borderColor: color }
          }
        />
      );
      break;
    }
    case "frame":
      body = <div className="m-frame-label">{asString(d.label, "Frame")}</div>;
      break;
    default:
      body = null;
  }

  return (
    <div
      className={`m-element m-element-${element.type} appearance-${appearance}`}
      style={{
        left: element.x,
        top: element.y,
        width: element.w,
        height: element.h,
        opacity: element.opacity,
        transform: `rotate(${element.rotation}deg)`,
        zIndex: element.z,
        animationDelay: `${Math.min(Math.max(element.z, 0) * 6, 240)}ms`,
        background: element.type === "note" ? color : undefined,
      }}
    >
      {body}
    </div>
  );
}
