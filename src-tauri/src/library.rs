use crate::models::LibraryItemDto;
use crate::AppState;
use tauri::{command, State};

const KINDS: &[&str] = &["image", "link", "note"];

#[command]
pub async fn library_list(
    state: State<'_, AppState>,
    project_id: Option<String>,
) -> Result<Vec<LibraryItemDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let rows: Vec<LibraryItemDto> = match &project_id {
        Some(project_id) => {
            sqlx::query_as(
                "SELECT id, project_id, kind, title, url, asset_path, tags, created_at
                 FROM library_items
                 WHERE project_id = ?1 OR project_id IS NULL
                 ORDER BY created_at DESC",
            )
            .bind(project_id)
            .fetch_all(&mut *conn)
            .await
            .map_err(|e| e.to_string())?
        }
        None => {
            sqlx::query_as(
                "SELECT id, project_id, kind, title, url, asset_path, tags, created_at
                 FROM library_items ORDER BY created_at DESC",
            )
            .fetch_all(&mut *conn)
            .await
            .map_err(|e| e.to_string())?
        }
    };
    Ok(rows)
}

#[command]
pub async fn library_add(
    state: State<'_, AppState>,
    item: LibraryItemDto,
) -> Result<(), String> {
    if item.title.trim().is_empty() {
        return Err("Library item title is required".to_string());
    }
    if !KINDS.contains(&item.kind.as_str()) {
        return Err(format!("invalid library item kind: {}", item.kind));
    }
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO library_items (id, project_id, kind, title, url, asset_path, tags, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(id) DO UPDATE SET
           project_id = excluded.project_id,
           kind = excluded.kind,
           title = excluded.title,
           url = excluded.url,
           asset_path = excluded.asset_path,
           tags = excluded.tags",
    )
    .bind(&item.id)
    .bind(item.project_id.as_deref())
    .bind(&item.kind)
    .bind(&item.title)
    .bind(item.url.as_deref())
    .bind(item.asset_path.as_deref())
    .bind(&item.tags)
    .bind(item.created_at)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn library_delete(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let result = sqlx::query("DELETE FROM library_items WHERE id = ?1")
        .bind(&id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("library item {} not found", id));
    }
    Ok(())
}
