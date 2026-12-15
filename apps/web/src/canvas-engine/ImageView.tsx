import { useEffect, useState } from "react";
import { assetData } from "../lib/api";

interface Props {
  src: string;
  assetPath: string;
  alt: string;
}

/** Image that falls back to the asset_data IPC command if the asset:// URL fails. */
export default function ImageView({ src, assetPath, alt }: Props) {
  const [fallback, setFallback] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const current = fallback ?? src;

  useEffect(() => {
    setFallback(null);
    setFailed(false);
  }, [src, assetPath]);

  useEffect(() => () => {
    if (fallback) URL.revokeObjectURL(fallback);
  }, [fallback]);

  const loadViaIpc = async () => {
    if (!assetPath || failed || fallback) return;
    setFailed(true);
    try {
      const base64 = await assetData(assetPath);
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const ext = assetPath.split(".").pop()?.toLowerCase() ?? "png";
      const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
      setFallback(URL.createObjectURL(new Blob([bytes], { type: mime })));
    } catch (error) {
      console.error("Could not load image asset", error);
    }
  };

  return <img src={current} alt={alt} draggable={false} onError={() => void loadViaIpc()} />;
}
