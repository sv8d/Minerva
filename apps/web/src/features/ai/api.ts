import { invoke } from "@tauri-apps/api/core";

export interface AiSettingsDto {
  provider: string;
  baseUrl: string;
  model: string;
}

export interface AiResponseDto {
  content: string;
  usageTokens: number | null;
}

export type SuggestionStatus = "pending" | "accepted" | "rejected" | "modified" | "saved";

export interface AiSuggestionDto {
  id: string;
  projectId: string;
  kind: string;
  payload: string;
  status: SuggestionStatus;
  createdAt: number;
}

export interface AcceptedDecisionDto {
  id: string;
  projectId: string;
  kind: string;
  payload: string;
  createdAt: number;
}

export async function aiSettingsGet(): Promise<AiSettingsDto> {
  return invoke("ai_settings_get");
}

export async function aiSettingsSet(settings: AiSettingsDto): Promise<void> {
  return invoke("ai_settings_set", { settings });
}

export async function aiKeySet(provider: string, key: string): Promise<void> {
  return invoke("ai_key_set", { provider, key });
}

export async function aiKeyHas(provider: string): Promise<boolean> {
  return invoke("ai_key_has", { provider });
}

export async function aiRequest(system: string, user: string): Promise<AiResponseDto> {
  return invoke("ai_request", { system, user });
}

export async function aiSuggestionList(projectId: string): Promise<AiSuggestionDto[]> {
  return invoke("ai_suggestion_list", { projectId });
}

export async function aiSuggestionSave(suggestion: AiSuggestionDto): Promise<void> {
  return invoke("ai_suggestion_save", { suggestion });
}

export async function aiSuggestionStatus(id: string, status: SuggestionStatus): Promise<void> {
  return invoke("ai_suggestion_status", { id, status });
}

export async function aiDecisionAdd(decision: AcceptedDecisionDto): Promise<void> {
  return invoke("ai_decision_add", { decision });
}

export async function aiDecisionList(projectId: string): Promise<AcceptedDecisionDto[]> {
  return invoke("ai_decision_list", { projectId });
}
