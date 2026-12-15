use crate::models::CloudConfigDto;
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
