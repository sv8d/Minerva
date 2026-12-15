use crate::models::{AcceptedDecisionDto, AiResponseDto, AiSettingsDto, AiSuggestionDto};
use crate::{log_commands, AppState};
use keyring::Entry;
use serde_json::{json, Value};
use tauri::{command, State};

const SERVICE: &str = "minerva";

fn entry(provider: &str) -> Result<Entry, String> {
    Entry::new(SERVICE, provider).map_err(|e| e.to_string())
}

async fn load_settings(state: &State<'_, AppState>) -> Result<AiSettingsDto, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let value: Option<(String,)> = sqlx::query_as("SELECT value FROM settings WHERE key = 'ai'")
        .fetch_optional(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if let Some((raw,)) = value {
        return serde_json::from_str(&raw).map_err(|e| e.to_string());
    }
    Ok(AiSettingsDto {
        provider: "openai".to_string(),
        base_url: String::new(),
        model: String::new(),
    })
}

#[command]
pub async fn ai_settings_get(state: State<'_, AppState>) -> Result<AiSettingsDto, String> {
    load_settings(&state).await
}

#[command]
pub async fn ai_settings_set(
    state: State<'_, AppState>,
    settings: AiSettingsDto,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let raw = serde_json::to_string(&settings).map_err(|e| e.to_string())?;
    sqlx::query("INSERT INTO settings (key, value) VALUES ('ai', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind(raw)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn ai_key_set(provider: String, key: String) -> Result<(), String> {
    entry(&provider)?.set_password(&key).map_err(|e| e.to_string())
}

#[command]
pub async fn ai_key_has(provider: String) -> bool {
    match entry(&provider) {
        Ok(e) => e.get_password().map(|k| !k.is_empty()).unwrap_or(false),
        Err(_) => false,
    }
}

#[command]
pub async fn ai_request(
    state: State<'_, AppState>,
    system: String,
    user: String,
) -> Result<AiResponseDto, String> {
    let settings = load_settings(&state).await?;
    let provider = settings.provider.clone();
    log_commands::info(&state, &format!("AI request via {}", provider));
    let key = entry(&provider)?
        .get_password()
        .map_err(|_| format!("No API key stored for {}", provider))?;
    let model = if settings.model.is_empty() {
        match provider.as_str() {
            "anthropic" => "claude-sonnet-4-20250514".to_string(),
            "groq" => "llama-3.3-70b-versatile".to_string(),
            _ => "gpt-4o-mini".to_string(),
        }
    } else {
        settings.model
    };
    let client = reqwest::Client::new();

    let (content, usage) = if provider == "anthropic" {
        let base = if settings.base_url.is_empty() {
            "https://api.anthropic.com/v1".to_string()
        } else {
            settings.base_url.trim_end_matches('/').to_string()
        };
        let body = json!({
            "model": model,
            "max_tokens": 2048,
            "system": system,
            "messages": [{ "role": "user", "content": user }]
        });
        let response = client
            .post(format!("{}/messages", base))
            .header("x-api-key", &key)
            .header("anthropic-version", "2023-06-01")
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let status = response.status();
        let text = response.text().await.map_err(|e| e.to_string())?;
        if !status.is_success() {
            return Err(format_ai_error(status.as_u16(), &text));
        }
        let value: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let content = value
            .get("content")
            .and_then(|c| c.as_array())
            .and_then(|a| a.first())
            .and_then(|b| b.get("text"))
            .and_then(|t| t.as_str())
            .unwrap_or("")
            .to_string();
        let usage = value
            .get("usage")
            .and_then(|u| u.get("input_tokens"))
            .and_then(|v| v.as_i64())
            .or_else(|| value.get("usage").and_then(|u| u.get("output_tokens")).and_then(|v| v.as_i64()));
        (content, usage)
    } else {
        let base = if settings.base_url.is_empty() {
            match provider.as_str() {
                "groq" => "https://api.groq.com/openai/v1".to_string(),
                _ => "https://api.openai.com/v1".to_string(),
            }
        } else {
            settings.base_url.trim_end_matches('/').to_string()
        };
        let body = json!({
            "model": model,
            "messages": [
                { "role": "system", "content": system },
                { "role": "user", "content": user }
            ],
            "response_format": { "type": "json_object" },
            "temperature": 0.7
        });
        let response = client
            .post(format!("{}/chat/completions", base))
            .bearer_auth(&key)
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let status = response.status();
        let text = response.text().await.map_err(|e| e.to_string())?;
        if !status.is_success() {
            return Err(format_ai_error(status.as_u16(), &text));
        }
        let value: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let content = value
            .get("choices")
            .and_then(|c| c.as_array())
            .and_then(|a| a.first())
            .and_then(|m| m.get("message"))
            .and_then(|m| m.get("content"))
            .and_then(|c| c.as_str())
            .unwrap_or("")
            .to_string();
        let usage = value
            .get("usage")
            .and_then(|u| u.get("total_tokens"))
            .and_then(|v| v.as_i64());
        (content, usage)
    };

    if content.is_empty() {
        return Err("The AI returned an empty response".to_string());
    }
    Ok(AiResponseDto {
        content,
        usage_tokens: usage,
    })
}

fn format_ai_error(status: u16, body: &str) -> String {
    let snippet: String = body.chars().take(300).collect();
    if status == 429 {
        return "Rate limit reached. Please retry in a moment.".to_string();
    }
    format!("AI provider returned HTTP {}: {}", status, snippet)
}

#[command]
pub async fn ai_suggestion_list(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<AiSuggestionDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let rows = sqlx::query_as::<_, AiSuggestionDto>(
        "SELECT id, project_id, kind, payload, status, created_at FROM ai_suggestions WHERE project_id = ?1 ORDER BY created_at DESC",
    )
    .bind(&project_id)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[command]
pub async fn ai_suggestion_save(
    state: State<'_, AppState>,
    suggestion: AiSuggestionDto,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO ai_suggestions (id, project_id, kind, payload, status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, status = excluded.status",
    )
    .bind(&suggestion.id)
    .bind(&suggestion.project_id)
    .bind(&suggestion.kind)
    .bind(&suggestion.payload)
    .bind(&suggestion.status)
    .bind(suggestion.created_at)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn ai_suggestion_status(
    state: State<'_, AppState>,
    id: String,
    status: String,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    sqlx::query("UPDATE ai_suggestions SET status = ?1 WHERE id = ?2")
        .bind(status)
        .bind(id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn ai_decision_add(
    state: State<'_, AppState>,
    decision: AcceptedDecisionDto,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO accepted_decisions (id, project_id, kind, payload, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
    )
    .bind(&decision.id)
    .bind(&decision.project_id)
    .bind(&decision.kind)
    .bind(&decision.payload)
    .bind(decision.created_at)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn ai_decision_list(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<AcceptedDecisionDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let rows = sqlx::query_as::<_, AcceptedDecisionDto>(
        "SELECT id, project_id, kind, payload, created_at FROM accepted_decisions WHERE project_id = ?1 ORDER BY created_at DESC",
    )
    .bind(&project_id)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(rows)
}
