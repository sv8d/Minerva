import { invoke } from "../../lib/api";
import type { AcceptedDecisionDto, AiResponseDto, AiSettingsDto, AiSuggestionDto as GenAiSuggestionDto } from "../../lib/generated-types";

export type { AcceptedDecisionDto, AiResponseDto, AiSettingsDto } from "../../lib/generated-types";

export type SuggestionStatus = "pending" | "accepted" | "rejected" | "modified" | "saved";
export interface AiSuggestionDto extends Omit<GenAiSuggestionDto, "status"> { status: SuggestionStatus; }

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
