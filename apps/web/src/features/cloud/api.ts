import { invoke } from "@tauri-apps/api/core";
import { isTauriEnvironment } from "../storage/types";

export interface CloudConfigDto {
  url: string;
  anonKey: string;
}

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

export function hasCloudConfig(config: CloudConfigDto | null): boolean {
  return Boolean(config && config.url.trim() && config.anonKey.trim());
}
