import { useEffect, useState } from "react";
import { Cloud, RefreshCw, Save } from "lucide-react";
import { createStorageAdapter } from "../storage";
import { cloudConfigGet, cloudConfigSet, hasCloudConfig, type CloudConfigDto } from "./api";
import {
  createSupabaseTransport,
  loadBaseHashes,
  resolveConflict,
  runSync,
  saveBaseHashes,
  type BaseRecord,
  type Conflict,
} from "./sync";

function summarize(payload: unknown): string {
  try {
    return JSON.stringify(payload).slice(0, 160);
  } catch {
    return String(payload);
  }
}

export default function CloudPanel() {
  const [url, setUrl] = useState("");
  const [anonKey, setAnonKey] = useState("");
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [baseHashes, setBaseHashes] = useState<Map<string, BaseRecord>>(new Map());

  useEffect(() => {
    void (async () => {
      try {
        const config = await cloudConfigGet();
        if (config) {
          setUrl(config.url);
          setAnonKey(config.anonKey);
          setConfigured(hasCloudConfig(config));
        }
        setBaseHashes(loadBaseHashes());
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  const persistBase = (hashes: Map<string, BaseRecord>) => {
    setBaseHashes(hashes);
    saveBaseHashes(hashes);
  };

  const saveConfig = async () => {
    const config: CloudConfigDto = { url: url.trim(), anonKey: anonKey.trim() };
    await cloudConfigSet(config);
    setConfigured(hasCloudConfig(config));
    setStatus("Cloud settings saved.");
  };

  const syncNow = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const adapter = createStorageAdapter();
      const transport = createSupabaseTransport({ url: url.trim(), anonKey: anonKey.trim() });
      const outcome = await runSync(adapter, transport, baseHashes);
      persistBase(outcome.baseHashes);
      setConflicts(outcome.conflicts);
      setStatus(
        `Sync complete: pushed ${outcome.pushed}, pulled ${outcome.pulled}, deleted ${outcome.pushedDeletes + outcome.pulledDeletes}, conflicts ${outcome.conflicts.length}.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (conflict: Conflict, choice: "local" | "remote") => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const adapter = createStorageAdapter();
      const transport = createSupabaseTransport({ url: url.trim(), anonKey: anonKey.trim() });
      const nextBase = await resolveConflict(adapter, transport, conflict, choice, baseHashes);
      persistBase(nextBase);
      setConflicts((list) => list.filter((c) => c.key !== conflict.key));
      setStatus(`Conflict on ${conflict.table}/${conflict.id} resolved (${choice} kept).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="d-panel c-panel">
      <div className="c-head">
        <span className="ai-title"><Cloud size={16} /> Cloud sync (Supabase)</span>
      </div>

      <label>Project URL
        <input value={url} placeholder="https://your-project.supabase.co" onChange={(e) => setUrl(e.target.value)} />
      </label>
      <label>Anon key
        <input type="password" value={anonKey} placeholder="eyJ…" onChange={(e) => setAnonKey(e.target.value)} />
      </label>
      <button className="ai-generate" onClick={() => void saveConfig()}><Save size={13} /> Save settings</button>
      <p className="c-note">
        The anon key is a public client key — protect rows with Row Level Security policies.
        Create the tables with <code>supabase/schema.sql</code> from the repo. Deletions propagate
        (tombstones); conflicts always ask you.
      </p>

      <button className={busy ? "ai-generate is-busy" : "ai-generate"} disabled={!configured || busy} onClick={() => void syncNow()}>
        {busy ? "Syncing…" : "Sync now"}
      </button>
      {!configured && <p className="c-note">Save a project URL and anon key to enable sync.</p>}
      {status && <p className="c-status">{status}</p>}
      {error && (
        <div className="ai-error">
          <span>{error}</span>
          <button onClick={() => void syncNow()} disabled={busy}><RefreshCw size={13} /> Retry</button>
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="c-conflicts">
          <strong>Conflicts ({conflicts.length}) — both sides changed</strong>
          {conflicts.map((conflict) => (
            <div key={conflict.key} className="c-conflict">
              <strong>{conflict.table} · {conflict.id}</strong>
              <small>Local: {conflict.local ? summarize(conflict.local.payload) : "(deleted locally)"}</small>
              <small>Remote: {conflict.remote ? summarize(conflict.remote.payload) : "(deleted remotely)"}</small>
              <div className="ai-actions">
                <button disabled={busy} onClick={() => void choose(conflict, "local")}>Use local</button>
                <button disabled={busy} onClick={() => void choose(conflict, "remote")}>Use remote</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
