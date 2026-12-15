import { useEffect, useRef, useState } from "react";
import { Check, CopyPlus, RefreshCw, Save, Sparkles, X } from "lucide-react";
import { screenToWorld } from "../../canvas-engine/geometry";
import { newId, useCanvas } from "../../canvas-engine/store";
import { useMinerva } from "../../state/store";
import {
  aiDecisionAdd,
  aiDecisionList,
  aiKeyHas,
  aiKeySet,
  aiRequest,
  aiSettingsGet,
  aiSettingsSet,
  aiSuggestionList,
  aiSuggestionSave,
  aiSuggestionStatus,
  type AcceptedDecisionDto,
  type AiSettingsDto,
  type AiSuggestionDto,
  type SuggestionStatus,
} from "./api";
import { buildProjectContext } from "./context";
import { mergeDirections, type DirectionItem } from "./directions";
import { SYSTEM_PROMPT, TASKS, userPrompt } from "./prompts";
import { parseSuggestion, type SuggestionKind } from "./schemas";

interface Props {
  projectId: string;
  onClose: () => void;
}

interface Current {
  suggestion: AiSuggestionDto;
  value: unknown;
}

const kinds = Object.keys(TASKS) as SuggestionKind[];

const PROVIDER_DEFAULTS: Record<string, { baseUrl: string; model: string; keyHint: string }> = {
  openai: { baseUrl: "", model: "", keyHint: "sk-…" },
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", keyHint: "gsk_…" },
  anthropic: { baseUrl: "", model: "", keyHint: "sk-ant-…" },
};

function providerDefaults(provider: string) {
  return PROVIDER_DEFAULTS[provider] ?? PROVIDER_DEFAULTS.openai;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function SuggestionView({
  kind,
  value,
  onCompare,
  onCombine,
  comparePair,
  combined,
}: {
  kind: SuggestionKind;
  value: unknown;
  onCompare?: (i: number) => void;
  onCombine?: (i: number) => void;
  comparePair?: { a: DirectionItem; b: DirectionItem } | null;
  combined?: DirectionItem | null;
}) {
  const data = obj(value);
  if (kind === "palette") {
    return (
      <div className="ai-palette">
        {asArray(data.colors).map((c, i) => {
          const color = obj(c);
          return (
            <div key={i} className="ai-color">
              <span className="ai-swatch" style={{ background: str(color.hex) }} />
              <div>
                <strong>{str(color.name)}</strong>
                <code>{str(color.hex)}</code>
                <small>{str(color.rationale)}</small>
              </div>
            </div>
          );
        })}
        <p>{str(data.contrastNotes)}</p>
        <p className="ai-muted">{str(data.rationale)}</p>
      </div>
    );
  }
  if (kind === "naming") {
    return (
      <div className="ai-list">
        {asArray(data.names).map((n, i) => {
          const name = obj(n);
          return (
            <div key={i} className="ai-item">
              <strong>{str(name.name)}</strong>
              <p>{str(name.meaning)}</p>
              <small>{str(name.rationale)}</small>
              {str(name.tagline) && <em>“{str(name.tagline)}”</em>}
            </div>
          );
        })}
      </div>
    );
  }
  if (kind === "directions") {
    const dirs = asArray(obj(value).directions).map((d) => obj(d) as unknown as DirectionItem);
    return (
      <div>
        <div className="ai-list">
          {dirs.map((dir, i) => (
            <div key={i} className="ai-item">
              <strong>{dir.name}</strong>
              <p>{dir.description}</p>
              <small>Personality: {dir.personality}</small>
              <small>Palette: {dir.palette.join(", ")}</small>
              <small>Type: {dir.typography}</small>
              <small>UI: {dir.uiDirection}</small>
              <div className="ai-actions">
                <button onClick={() => onCompare?.(i)}>Compare</button>
                <button onClick={() => onCombine?.(i)}>Combine</button>
              </div>
            </div>
          ))}
        </div>
        {comparePair && (
          <div className="ai-compare">
            {[comparePair.a, comparePair.b].map((d, i) => (
              <div key={i} className="ai-compare-col">
                <strong>{d.name}</strong>
                <p>{d.description}</p>
                <small>Personality: {d.personality}</small>
                <small>Palette: {d.palette.join(", ")}</small>
                <small>Type: {d.typography}</small>
                <small>UI: {d.uiDirection}</small>
              </div>
            ))}
          </div>
        )}
        {combined && (
          <div className="ai-item">
            <strong>Combined: {combined.name}</strong>
            <p>{combined.description}</p>
            <small>Personality: {combined.personality}</small>
            <small>Palette: {combined.palette.join(", ")}</small>
            <small>Type: {combined.typography}</small>
            <small>UI: {combined.uiDirection}</small>
            <small>Rationale: {combined.rationale}</small>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="ai-list">
      {Object.entries(data).map(([key, val]) => (
        <div key={key} className="ai-item">
          <strong>{key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}</strong>
          {Array.isArray(val) ? (
            <ul>{val.map((v, i) => <li key={i}>{str(v)}</li>)}</ul>
          ) : (
            <p>{str(val)}</p>
          )}
        </div>
      ))}
    </div>
  );
}

export default function AIPanel({ projectId, onClose }: Props) {
  const projects = useMinerva((s) => s.projects);
  const [draft, setDraft] = useState<AiSettingsDto>({ provider: "openai", baseUrl: "", model: "" });
  const [keyInput, setKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [kind, setKind] = useState<SuggestionKind>("analysis");
  const [suggestions, setSuggestions] = useState<AiSuggestionDto[]>([]);
  const [decisions, setDecisions] = useState<AcceptedDecisionDto[]>([]);
  const [current, setCurrent] = useState<Current | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [usage, setUsage] = useState<number | null>(null);
  const [modifyText, setModifyText] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [comparePair, setComparePair] = useState<{ a: DirectionItem; b: DirectionItem } | null>(null);
  const [combined, setCombined] = useState<DirectionItem | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    void (async () => {
      const [s, list, accepted] = await Promise.all([
        aiSettingsGet(),
        aiSuggestionList(projectId),
        aiDecisionList(projectId),
      ]);
      setDraft(s);
      setSuggestions(list);
      setDecisions(accepted);
      setHasKey(await aiKeyHas(s.provider));
    })();
  }, [projectId]);

  useEffect(() => {
    void aiKeyHas(draft.provider).then(setHasKey);
  }, [draft.provider]);

  const project = projects.find((p) => p.id === projectId);

  const directionsOfValue = (value: unknown): DirectionItem[] =>
    asArray(obj(value).directions).map((d) => obj(d) as unknown as DirectionItem);

  const handleCompare = (i: number) => {
    if (!current) return;
    const dirs = directionsOfValue(current.value);
    if (dirs.length < 2) return;
    const [a, b] = i === 0 ? [dirs[0], dirs[1]] : [dirs[0], dirs[i]];
    setComparePair({ a, b });
  };

  const handleCombine = (i: number) => {
    if (!current) return;
    const dirs = directionsOfValue(current.value);
    if (dirs.length < 2) return;
    const [a, b] = i === 0 ? [dirs[0], dirs[1]] : [dirs[i], dirs[0]];
    setCombined(mergeDirections(a, b));
  };

  const generate = async (selectedKind: SuggestionKind) => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    setNotice("");
    setModifyText(null);
    try {
      const context = buildProjectContext(project, useCanvas.getState().elements, decisions);
      const response = await aiRequest(SYSTEM_PROMPT, userPrompt(selectedKind, context));
      if (id !== requestId.current) return;
      const value = parseSuggestion(selectedKind, response.content);
      const suggestion: AiSuggestionDto = {
        id: newId("suggestion"),
        projectId,
        kind: selectedKind,
        payload: JSON.stringify(value),
        status: "pending",
        createdAt: Date.now(),
      };
      await aiSuggestionSave(suggestion);
      setCurrent({ suggestion, value });
      setSuggestions(await aiSuggestionList(projectId));
      setUsage(response.usageTokens);
    } catch (e) {
      if (id === requestId.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  };

  const setStatus = async (status: SuggestionStatus) => {
    if (!current) return;
    await aiSuggestionStatus(current.suggestion.id, status);
    const updated = { ...current.suggestion, status };
    setCurrent({ ...current, suggestion: updated });
    setSuggestions(await aiSuggestionList(projectId));
    if (status === "accepted") {
      await aiDecisionAdd({
        id: newId("decision"),
        projectId,
        kind: current.suggestion.kind,
        payload: current.suggestion.payload,
        createdAt: Date.now(),
      });
      setDecisions(await aiDecisionList(projectId));
      setNotice("Accepted — this decision is now part of the project context.");
    }
  };

  const addToBoard = () => {
    if (!current) return;
    const viewport = useCanvas.getState().viewport;
    const center = screenToWorld(viewport, window.innerWidth / 2 - 160, window.innerHeight / 2);
    const data = obj(current.value);
    if (current.suggestion.kind === "palette") {
      asArray(data.colors).forEach((c, i) => {
        const color = obj(c);
        useCanvas.getState().addElementOfType(
          "swatch",
          { x: center.x + (i % 4) * 170, y: center.y + Math.floor(i / 4) * 120 },
          { color: str(color.hex), hex: str(color.hex), name: str(color.name) }
        );
      });
    } else if (current.suggestion.kind === "naming") {
      const first = obj(asArray(data.names)[0]);
      useCanvas.getState().addElementOfType("text", center, {
        text: `${str(first.name)}\n${str(first.tagline)}`,
      });
    } else if (current.suggestion.kind === "directions") {
      asArray(data.directions).forEach((d, i) => {
        const dir = obj(d);
        useCanvas.getState().addElementOfType(
          "note",
          { x: center.x + (i % 3) * 230, y: center.y + Math.floor(i / 3) * 190 },
          { text: `${str(dir.name)} — ${str(dir.description)}` }
        );
      });
    } else {
      useCanvas.getState().addElementOfType("note", center, {
        text: Object.entries(data)
          .slice(0, 4)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.slice(0, 3).join("; ") : str(v)}`)
          .join("\n"),
      });
    }
    setNotice("Added to the board. Review and rearrange as needed.");
  };

  const saveSettings = async () => {
    await aiSettingsSet(draft);
    if (keyInput.trim()) await aiKeySet(draft.provider, keyInput.trim());
    setHasKey(await aiKeyHas(draft.provider));
    setKeyInput("");
    setNotice("AI settings saved. The API key is stored in the OS credential store.");
  };

  return (
    <div className="ai-panel">
      <div className="ai-head">
        <div className="ai-title"><Sparkles size={16} /> AI Creative Director</div>
        <button onClick={onClose} title="Close"><X size={16} /></button>
      </div>

      <details className="ai-settings">
        <summary>Provider & API key</summary>
        <label>Provider
          <select
            value={draft.provider}
            onChange={(e) => {
              const provider = e.target.value;
              const defaults = providerDefaults(provider);
              setDraft({ ...draft, provider, baseUrl: defaults.baseUrl, model: defaults.model });
            }}
          >
            <option value="openai">OpenAI-compatible</option>
            <option value="groq">Groq</option>
            <option value="anthropic">Anthropic-compatible</option>
          </select>
        </label>
        <label>Base URL (optional)
          <input value={draft.baseUrl} placeholder={providerDefaults(draft.provider).baseUrl || "https://api.openai.com/v1"}
            onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} />
        </label>
        <label>Model (optional)
          <input value={draft.model} placeholder={providerDefaults(draft.provider).model || "gpt-4o-mini"}
            onChange={(e) => setDraft({ ...draft, model: e.target.value })} />
        </label>
        <label>API key {hasKey && <span className="ai-key-set">stored</span>}
          <input type="password" value={keyInput} placeholder={providerDefaults(draft.provider).keyHint}
            onChange={(e) => setKeyInput(e.target.value)} />
        </label>
        <button onClick={() => void saveSettings()}>Save settings</button>
        <small>Keys never leave the OS credential store; the frontend never reads them.</small>
      </details>

      <div className="ai-tabs">
        {kinds.map((k) => (
          <button key={k} className={kind === k ? "active" : ""} onClick={() => setKind(k)}>
            {TASKS[k].label}
          </button>
        ))}
      </div>

      <button className={loading ? "ai-generate is-busy" : "ai-generate"} disabled={loading || !hasKey} onClick={() => void generate(kind)}>
        {loading ? "Thinking…" : kind === "analysis" ? "Analyze Board" : `Generate ${TASKS[kind].label.toLowerCase()}`}
      </button>
      {!hasKey && <p className="ai-hint">Add an API key in Provider & API key to enable AI.</p>}
      {loading && <button className="ai-cancel" onClick={() => { requestId.current += 1; setLoading(false); }}>Cancel</button>}
      {usage !== null && <small className="ai-muted">Last request: {usage} tokens</small>}
      {error && (
        <div className="ai-error">
          <span>{error}</span>
          <button onClick={() => void generate(kind)}><RefreshCw size={13} /> Retry</button>
        </div>
      )}
      {notice && <p className="ai-notice">{notice}</p>}

      {current && (
        <div className="ai-result">
          <div className="ai-result-head">
            <span>{TASKS[current.suggestion.kind as SuggestionKind]?.label ?? current.suggestion.kind}</span>
            <span className={`ai-status ${current.suggestion.status}`}>{current.suggestion.status}</span>
          </div>
          {modifyText !== null ? (
            <>
              <textarea className="ai-modify" value={modifyText} onChange={(e) => setModifyText(e.target.value)} />
              <div className="ai-actions">
                <button onClick={() => {
                  try {
                    const value = parseSuggestion(current.suggestion.kind, modifyText);
                    const updated = { ...current.suggestion, payload: JSON.stringify(value), status: "modified" as SuggestionStatus };
                    void aiSuggestionSave(updated).then(() => {
                      setCurrent({ suggestion: updated, value });
                      setModifyText(null);
                      void aiSuggestionList(projectId).then(setSuggestions);
                    });
                  } catch (e) {
                    setError(e instanceof Error ? e.message : String(e));
                  }
                }}>Save changes</button>
                <button onClick={() => setModifyText(null)}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              <SuggestionView
                kind={current.suggestion.kind as SuggestionKind}
                value={current.value}
                onCompare={handleCompare}
                onCombine={handleCombine}
                comparePair={comparePair}
                combined={combined}
              />
              <div className="ai-actions">
                <button onClick={() => void setStatus("accepted")}><Check size={13} /> Accept</button>
                <button onClick={() => void setStatus("rejected")}><X size={13} /> Reject</button>
                <button onClick={() => void setStatus("saved")}><Save size={13} /> Save</button>
                <button onClick={() => setModifyText(JSON.stringify(current.value, null, 2))}>Modify</button>
                <button onClick={addToBoard}><CopyPlus size={13} /> Add to board</button>
                <button onClick={() => void generate(current.suggestion.kind as SuggestionKind)}><RefreshCw size={13} /> Alternative</button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="ai-history">
        <strong>Suggestions</strong>
        {suggestions.length === 0 && <p className="ai-muted">Nothing generated yet.</p>}
        {suggestions.map((s) => (
          <button key={s.id} onClick={() => {
            try {
              setCurrent({ suggestion: s, value: JSON.parse(s.payload) });
            } catch {
              setError("Stored suggestion is invalid");
            }
          }}>
            <span>{TASKS[s.kind as SuggestionKind]?.label ?? s.kind}</span>
            <span className={`ai-status ${s.status}`}>{s.status}</span>
          </button>
        ))}
      </div>

      <div className="ai-decisions">
        <strong>Accepted decisions ({decisions.length})</strong>
        {decisions.slice(0, 5).map((d) => <span key={d.id}>{d.kind}</span>)}
      </div>
    </div>
  );
}
