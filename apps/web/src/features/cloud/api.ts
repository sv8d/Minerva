import { invoke } from "../../lib/api";
import { isTauriEnvironment } from "../storage/types";
import type { CloudConfigDto, CloudSessionDto } from "../../lib/generated-types";

export type { CloudConfigDto, CloudSessionDto } from "../../lib/generated-types";

export async function cloudSessionGet(): Promise<CloudSessionDto | null> {
  if (!isTauriEnvironment()) return null;
  return invoke("cloud_session_get");
}

export async function cloudSessionSet(session: CloudSessionDto): Promise<void> {
  if (!isTauriEnvironment()) return;
  return invoke("cloud_session_set", { session });
}

export async function cloudSignInDesktop(email: string, password: string): Promise<CloudSessionDto> {
  return invoke("cloud_sign_in", { email, password });
}

export async function cloudRefresh(): Promise<string | null> {
  if (!isTauriEnvironment()) return null;
  return invoke("cloud_refresh");
}

const TOKEN_KEY = "minerva.cloud.token.v1";

const LOCAL_STORAGE_KEY = "minerva.cloud.config.v1";

export async function cloudConfigGet(): Promise<CloudConfigDto | null> {
  if (!isTauriEnvironment()) {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CloudConfigDto) : null;
    } catch {
      return null;
    }
  }
  return invoke("cloud_config_get");
}

export async function cloudConfigSet(config: CloudConfigDto): Promise<void> {
  if (!isTauriEnvironment()) {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(config));
    return;
  }
  return invoke("cloud_config_set", { config });
}

function restBase(url: string): string {
  return url.replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
}

/**
 * Signs in with Supabase Auth (email + password) and returns the access token,
 * which the transport sends as the bearer credential instead of the anon key.
 */
export async function cloudSignIn(
  url: string,
  anonKey: string,
  email: string,
  password: string
): Promise<string> {
  const response = await fetch(`${restBase(url)}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Sign in failed: HTTP ${response.status} ${body}`.slice(0, 300));
  }
  const data = (await response.json()) as { access_token: string };
  if (!data.access_token) throw new Error("Sign in returned no access token");
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(TOKEN_KEY, data.access_token);
  }
  return data.access_token;
}

export function cloudTokenGet(): string | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function cloudSignOut(): void {
  if (typeof localStorage !== "undefined") localStorage.removeItem(TOKEN_KEY);
}

export function hasCloudConfig(config: CloudConfigDto | null): boolean {
  return Boolean(config && config.url.trim() && config.anonKey.trim());
}
