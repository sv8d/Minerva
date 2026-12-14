import { IndexedDbAdapter } from "./IndexedDbAdapter";
import { TauriAdapter } from "./TauriAdapter";
import { isTauriEnvironment, type IStorageAdapter } from "./types";

export function createStorageAdapter(): IStorageAdapter {
  return isTauriEnvironment() ? new TauriAdapter() : new IndexedDbAdapter();
}

export type { IStorageAdapter };
