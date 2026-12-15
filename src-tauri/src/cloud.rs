use crate::models::{CloudConfigDto, CloudSessionDto};
use crate::{log_commands, AppState};
use tauri::{command, State};

async fn load_config(state: &State<'_, AppState>) -> Result<Option<CloudConfigDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let row: Option<(String,)> = sqlx::query_as::<_, (String,)>("SELECT value FROM settings WHERE key = 'cloud'")
        .fetch_optional(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    match row {
        Some((raw,)) => serde_json::from_str(&raw).map_err(|e| e.to_string()),
        None => Ok(None),
    }
}

#[command]
pub async fn cloud_config_get(state: State<'_, AppState>) -> Result<Option<CloudConfigDto>, String> {
    load_config(&state).await
}

#[command]
pub async fn cloud_config_set(
    state: State<'_, AppState>,
    config: CloudConfigDto,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let raw = serde_json::to_string(&config).map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO settings (key, value) VALUES ('cloud', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .bind(raw)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    log_commands::info(&state, &format!("Cloud config saved (url: {})", config.url));
    Ok(())
}

async fn load_session(state: &State<'_, AppState>) -> Result<Option<CloudSessionDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let row: Option<(String,)> = sqlx::query_as::<_, (String,)>(
        "SELECT value FROM settings WHERE key = 'cloud_session'",
    )
    .fetch_optional(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    match row {
        Some((raw,)) => serde_json::from_str(&raw).map_err(|e| e.to_string()),
        None => Ok(None),
    }
}

#[command]
pub async fn cloud_session_get(state: State<'_, AppState>) -> Result<Option<CloudSessionDto>, String> {
    load_session(&state).await
}

async fn save_session(state: &State<'_, AppState>, session: &CloudSessionDto) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let raw = serde_json::to_string(session).map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO settings (key, value) VALUES ('cloud_session', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .bind(raw)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn cloud_session_set(
    state: State<'_, AppState>,
    session: CloudSessionDto,
) -> Result<(), String> {
    save_session(&state, &session).await
}

/// Signs in with Supabase Auth and stores the access/refresh tokens.
#[command]
pub async fn cloud_sign_in(
    state: State<'_, AppState>,
    email: String,
    password: String,
) -> Result<CloudSessionDto, String> {
    let config = load_config(&state).await?.ok_or_else(|| "Cloud is not configured".to_string())?;
    let base = config.url.trim_end_matches('/').replace("/rest/v1", "");
    let client = reqwest::Client::new();
    let response = client
        .post(format!("{}/auth/v1/token?grant_type=password", base))
        .header("apikey", &config.anon_key)
        .json(&serde_json::json!({ "email": email, "password": password }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("Sign in failed: HTTP {}: {}", status, &text[..text.len().min(200)]));
    }
    let value: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let session = CloudSessionDto {
        access_token: value.get("access_token").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        refresh_token: value.get("refresh_token").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        expires_at: crate::now_ms() + (value.get("expires_in").and_then(|v| v.as_i64()).unwrap_or(3600) - 60) * 1000,
    };
    if session.access_token.is_empty() {
        return Err("Sign in returned no access token".to_string());
    }
    save_session(&state, &session).await?;
    Ok(session)
}

/// Refreshes the access token using the stored refresh token.
#[command]
pub async fn cloud_refresh(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let config = match load_config(&state).await? {
        Some(c) => c,
        None => return Ok(None),
    };
    let session = match load_session(&state).await? {
        Some(s) => s,
        None => return Ok(None),
    };
    if crate::now_ms() < session.expires_at && !session.access_token.is_empty() {
        return Ok(Some(session.access_token));
    }
    let base = config.url.trim_end_matches('/').replace("/rest/v1", "");
    let client = reqwest::Client::new();
    let response = client
        .post(format!("{}/auth/v1/token?grant_type=refresh_token", base))
        .header("apikey", &config.anon_key)
        .json(&serde_json::json!({ "refresh_token": session.refresh_token }))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = response.status();
    let text = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("Token refresh failed: HTTP {}: {}", status, &text[..text.len().min(200)]));
    }
    let value: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let session = CloudSessionDto {
        access_token: value.get("access_token").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        refresh_token: value.get("refresh_token").and_then(|v| v.as_str()).unwrap_or("").to_string(),
        expires_at: crate::now_ms() + (value.get("expires_in").and_then(|v| v.as_i64()).unwrap_or(3600) - 60) * 1000,
    };
    save_session(&state, &session).await?;
    Ok(Some(session.access_token))
}
