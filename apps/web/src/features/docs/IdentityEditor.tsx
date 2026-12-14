import { useState } from "react";
import { ImagePlus, Plus, Save, Trash2 } from "lucide-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { assetStore } from "../../lib/api";
import { identitySet } from "./api";
import type { ProjectIdentityDto } from "./api";
import { parseIdentity } from "./schemas";

interface Props {
  projectId: string;
  initial: ProjectIdentityDto;
  onSaved: (identity: ProjectIdentityDto) => void;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isLocalImageRef(ref: string): boolean {
  return !/^https?:\/\//i.test(ref) && /\.(png|jpe?g|webp|gif|svg|bmp|ico)$/i.test(ref);
}

function LogoThumb({ refValue }: { refValue: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || !isLocalImageRef(refValue)) return null;
  return (
    <img
      className="lib-thumb"
      src={convertFileSrc(refValue)}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

export default function IdentityEditor({ projectId, initial, onSaved }: Props) {
  const [draft, setDraft] = useState<ProjectIdentityDto>(() => structuredClone(initial));
  const [error, setError] = useState("");

  const update = (patch: Partial<ProjectIdentityDto>) => {
    setDraft((d) => ({ ...d, ...patch }));
  };

  const updateTypography = (patch: Partial<ProjectIdentityDto["typography"]>) => {
    setDraft((d) => ({ ...d, typography: { ...d.typography, ...patch } }));
  };

  const addColor = () => {
    update({ palette: [...draft.palette, { name: "", hex: "#000000" }] });
  };

  const removeColor = (index: number) => {
    update({ palette: draft.palette.filter((_, i) => i !== index) });
  };

  const addLogoRef = () => {
    update({ logoRefs: [...draft.logoRefs, ""] });
  };

  const removeLogoRef = (index: number) => {
    update({ logoRefs: draft.logoRefs.filter((_, i) => i !== index) });
  };

  const uploadLogo = async (file: File | null) => {
    if (!file) return;
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const path = await assetStore(file.name, base64);
      update({ logoRefs: [...draft.logoRefs, path] });
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const save = async () => {
    try {
      const identity = parseIdentity(draft);
      await identitySet(projectId, identity);
      onSaved(identity);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="d-identity">
      <h3>Project identity</h3>
      <label>Name
        <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      </label>
      <label>Tagline
        <input value={draft.tagline} onChange={(e) => setDraft({ ...draft, tagline: e.target.value })} />
      </label>
      <label>Description
        <textarea rows={3} value={str(draft.description)} onChange={(e) => update({ description: e.target.value })} />
      </label>
      <label>Personality
        <input value={draft.personality} onChange={(e) => update({ personality: e.target.value })} />
      </label>
      <div className="d-identity-row">
        <label>Visual direction
          <textarea rows={2} value={draft.visualDirection} onChange={(e) => update({ visualDirection: e.target.value })} />
        </label>
      </div>

      <strong>Palette</strong>
      {draft.palette.map((c, i) => (
        <div key={i} className="d-identity-row">
          <input value={c.name} placeholder="Name" onChange={(e) => {
            const palette = [...draft.palette];
            palette[i] = { ...c, name: e.target.value };
            update({ palette });
          }} />
          <input value={c.hex} placeholder="#hex" onChange={(e) => {
            const palette = [...draft.palette];
            palette[i] = { ...c, hex: e.target.value };
            update({ palette });
          }} />
          <button onClick={() => removeColor(i)} title="Remove color"><Trash2 size={14} /></button>
        </div>
      ))}
      <button onClick={addColor}><Plus size={14} /> Add color</button>

      <strong>Typography</strong>
      <div className="d-identity-row">
        <label>Heading font
          <input value={draft.typography.headingFont} onChange={(e) => updateTypography({ headingFont: e.target.value })} />
        </label>
      </div>
      <div className="d-identity-row">
        <label>Body font
          <input value={draft.typography.bodyFont} onChange={(e) => updateTypography({ bodyFont: e.target.value })} />
        </label>
      </div>
      <div className="d-identity-row">
        <label>Personality
          <input value={draft.typography.personality} onChange={(e) => updateTypography({ personality: e.target.value })} />
        </label>
      </div>
      <label>Usage
        <textarea rows={2} value={draft.typography.usage} onChange={(e) => updateTypography({ usage: e.target.value })} />
      </label>
      <label>Rationale
        <textarea rows={2} value={draft.typography.rationale} onChange={(e) => updateTypography({ rationale: e.target.value })} />
      </label>

      <strong>Logo refs</strong>
      {draft.logoRefs.map((r, i) => (
        <div key={i} className="d-identity-row">
          <LogoThumb refValue={r} />
          <input value={r} placeholder="Path or URL" onChange={(e) => {
            const logoRefs = [...draft.logoRefs];
            logoRefs[i] = e.target.value;
            update({ logoRefs });
          }} />
          <button onClick={() => removeLogoRef(i)} title="Remove"><Trash2 size={14} /></button>
        </div>
      ))}
      <button onClick={addLogoRef}><Plus size={14} /> Add logo ref</button>
      <label className="d-identity-row" title="Upload a logo image">
        <ImagePlus size={14} /> Upload logo
        <input
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => void uploadLogo(e.target.files?.[0] ?? null)}
        />
      </label>

      <button onClick={() => void save()}><Save size={14} /> Save identity</button>
      {error && <p className="d-error">{error}</p>}
    </div>
  );
}
