import { useEffect, useState } from "react";
import { Cloud, RefreshCw, Save } from "lucide-react";
import { isTauriEnvironment } from "../storage/types";
import { createStorageAdapter } from "../storage";
import { cloudConfigGet, cloudConfigSet, cloudRefresh, cloudSessionGet, cloudSessionSet, cloudSignIn, cloudSignInDesktop, cloudSignOut, cloudTokenGet, hasCloudConfig, type CloudConfigDto } from "./api";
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
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState<string | null>(null);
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
        const session = await cloudSessionGet();
        setToken(session?.accessToken ?? cloudTokenGet());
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

  const signIn = async () => {
    setBusy(true);
    setError("");
    try {
      let value: string;
      if (isTauriEnvironment()) {
        const session = await cloudSignInDesktop(email.trim(), password);
        value = session.accessToken;
      } else {
        value = await cloudSignIn(url.trim(), anonKey.trim(), email.trim(), password);
      }
      setToken(value);
      setPassword("");
      setStatus("Signed in. Sync is now scoped to your account.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const signOut = () => {
    cloudSignOut();
    if (isTauriEnvironment()) void cloudSessionSet({ accessToken: "", refreshToken: "", expiresAt: 0 });
    setToken(null);
    setStatus("Signed out.");
  };

  const syncNow = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const adapter = createStorageAdapter();
      const freshToken = (await cloudRefresh()) || token;
      if (freshToken && freshToken !== token) setToken(freshToken);
      const transport = createSupabaseTransport({ url: url.trim(), anonKey: anonKey.trim() }, freshToken);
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
      const freshToken = (await cloudRefresh()) || token;
      const transport = createSupabaseTransport({ url: url.trim(), anonKey: anonKey.trim() }, freshToken);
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

      <div className="c-auth">
        <strong>{token ? "Signed in" : "Sign in to sync"}</strong>
        {!token ? (
          <>
            <label>Email
              <input type="email" value={email} placeholder="you@example.com" onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label>Password
              <input type="password" value={password} placeholder="••••••••" onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button disabled={!configured || busy || !email.trim() || !password} onClick={() => void signIn()}>Sign in</button>
          </>
        ) : (
          <>
            <small>Access token stored locally. Rows are scoped to your account (RLS).</small>
            <button onClick={signOut}>Sign out</button>
          </>
        )}
      </div>

      <button className={busy ? "ai-generate is-busy" : "ai-generate"} disabled={!configured || !token || busy} onClick={() => void syncNow()}>
        {busy ? "Syncing…" : "Sync now"}
      </button>
      {!configured && <p className="c-note">Save a project URL and anon key to enable sign-in/sync.</p>}
      {configured && !token && <p className="c-note">Sign in with a Supabase account before syncing.</p>}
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
