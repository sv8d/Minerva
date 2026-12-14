use crate::models::ElementDto;
use crate::AppState;
use tauri::{command, AppHandle, Manager, State};

#[command]
pub async fn board_load_elements(
    state: State<'_, AppState>,
    board_id: String,
) -> Result<Vec<ElementDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let rows: Vec<ElementDto> = sqlx::query_as::<_, ElementDto>(
        "SELECT id, board_id, type AS element_type, x, y, w, h, rotation, opacity, parent_id, z, data, created_at, updated_at
         FROM elements WHERE board_id = ?1 ORDER BY z ASC, created_at ASC",
    )
    .bind(&board_id)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[command]
pub async fn board_save_elements(
    state: State<'_, AppState>,
    board_id: String,
    elements: Vec<ElementDto>,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut tx = db.begin().await.map_err(|e| e.to_string())?;
    sqlx::query("DELETE FROM elements WHERE board_id = ?1")
        .bind(&board_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
    for el in &elements {
        sqlx::query(
            "INSERT INTO elements (id, board_id, type, x, y, w, h, rotation, opacity, parent_id, z, data, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        )
        .bind(&el.id)
        .bind(&board_id)
        .bind(&el.element_type)
        .bind(el.x)
        .bind(el.y)
        .bind(el.w)
        .bind(el.h)
        .bind(el.rotation)
        .bind(el.opacity)
        .bind(&el.parent_id)
        .bind(el.z)
        .bind(&el.data)
        .bind(el.created_at)
        .bind(el.updated_at)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
    }
    tx.commit().await.map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn asset_store(
    app: AppHandle,
    file_name: String,
    base64_data: String,
) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data)
        .map_err(|e| e.to_string())?;
    let ext = std::path::Path::new(&file_name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png");
    let safe_ext: String = ext.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
    let assets_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("assets");
    std::fs::create_dir_all(&assets_dir).map_err(|e| e.to_string())?;
    let id = uuid::Uuid::new_v4().to_string();
    let stored = format!("{}.{}", id, safe_ext);
    let path = assets_dir.join(&stored);
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}


#[command]
pub async fn asset_data(path: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[command]
pub async fn export_write_file(path: String, base64_data: String) -> Result<(), String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data)
        .map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| e.to_string())
}

