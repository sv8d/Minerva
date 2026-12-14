use crate::models::{BoardDto, NewProjectInput, ProjectDto};
use crate::AppState;
use tauri::{command, State};
use uuid;

fn now_ms() -> i64 {
    crate::now_ms()
}

fn duplicate_project(mut dto: ProjectDto) -> ProjectDto {
    dto.id = uuid::Uuid::new_v4().to_string();
    dto.name = format!("{} (copy)", dto.name);
    dto.updated_at = now_ms();
    dto
}

async fn fetch_project(
    conn: &mut sqlx::SqliteConnection,
    id: &str,
) -> Option<ProjectDto> {
    sqlx::query_as::<_, ProjectDto>(
        "SELECT id, name, description, archived, favorite, created_at, updated_at FROM projects WHERE id = ?1",
    )
    .bind(id)
    .fetch_optional(conn)
    .await
    .ok()
    .flatten()
}

async fn fetch_board(
    conn: &mut sqlx::SqliteConnection,
    id: &str,
) -> Option<BoardDto> {
    sqlx::query_as::<_, BoardDto>(
        "SELECT id, project_id, name, created_at, updated_at FROM boards WHERE id = ?1",
    )
    .bind(id)
    .fetch_optional(conn)
    .await
    .ok()
    .flatten()
}

#[command]
pub async fn project_list(
    state: State<'_, AppState>,
) -> Result<Vec<ProjectDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.expect("db connection");
    let rows: Vec<ProjectDto> = sqlx::query_as(
        "SELECT id, name, description, archived, favorite, created_at, updated_at FROM projects ORDER BY updated_at DESC",
    )
    .fetch_all(&mut *conn)
    .await
    .expect("query projects");
    Ok(rows)
}

#[command]
pub async fn project_create(
    state: State<'_, AppState>,
    input: NewProjectInput,
) -> Result<ProjectDto, String> {
    if input.name.trim().is_empty() {
        return Err("Project name is required".to_string());
    }
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let id = uuid::Uuid::new_v4().to_string();
    let now = now_ms();
    let dto = ProjectDto {
        id: id.clone(),
        name: input.name,
        description: input.description,
        archived: false,
        favorite: false,
        created_at: now,
        updated_at: now,
    };
    sqlx::query(
        "INSERT INTO projects (id, name, description, archived, favorite, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
    .bind(&dto.id)
    .bind(&dto.name)
    .bind(dto.description.as_deref())
    .bind(dto.archived as i64)
    .bind(dto.favorite as i64)
    .bind(dto.created_at)
    .bind(dto.updated_at)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    fetch_project(&mut *conn, &id)
        .await
        .ok_or_else(|| "failed to load created project".to_string())
}

#[command]
pub async fn project_rename(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> Result<ProjectDto, String> {
    if name.trim().is_empty() {
        return Err("Project name is required".to_string());
    }
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let result = sqlx::query("UPDATE projects SET name = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(&id)
        .bind(&name)
        .bind(now_ms())
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("project {} not found", id));
    }
    fetch_project(&mut *conn, &id)
        .await
        .ok_or_else(|| "failed to load project".to_string())
}

#[command]
pub async fn project_set_description(
    state: State<'_, AppState>,
    id: String,
    description: Option<String>,
) -> Result<ProjectDto, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let result = sqlx::query("UPDATE projects SET description = ?2, updated_at = ?3 WHERE id = ?1")
        .bind(&id)
        .bind(&description)
        .bind(now_ms())
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("project {} not found", id));
    }
    fetch_project(&mut *conn, &id)
        .await
        .ok_or_else(|| "failed to load project".to_string())
}

#[command]
pub async fn project_duplicate(
    state: State<'_, AppState>,
    id: String,
) -> Result<ProjectDto, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let original = fetch_project(&mut *conn, &id)
        .await
        .ok_or_else(|| format!("project {} not found", id))?;
    let copy = duplicate_project(original);
    sqlx::query(
        "INSERT INTO projects (id, name, description, archived, favorite, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )
    .bind(&copy.id)
    .bind(&copy.name)
    .bind(copy.description.as_deref())
    .bind(copy.archived as i64)
    .bind(copy.favorite as i64)
    .bind(copy.created_at)
    .bind(copy.updated_at)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;

    // Duplicate boards belonging to the original project.
    let boards: Vec<BoardDto> = sqlx::query_as::<_, BoardDto>(
        "SELECT id, project_id, name, created_at, updated_at FROM boards WHERE project_id = ?1",
    )
    .bind(&id)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    for board in boards {
        sqlx::query(
            "INSERT INTO boards (id, project_id, name, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        )
        .bind(uuid::Uuid::new_v4().to_string())
        .bind(&copy.id)
        .bind(&board.name)
        .bind(board.created_at)
        .bind(board.updated_at)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    }

    Ok(copy)
}

#[command]
pub async fn project_toggle_favorite(
    state: State<'_, AppState>,
    id: String,
) -> Result<ProjectDto, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let result = sqlx::query("UPDATE projects SET favorite = NOT favorite, updated_at = ?1 WHERE id = ?2")
        .bind(now_ms())
        .bind(&id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("project {} not found", id));
    }
    fetch_project(&mut *conn, &id)
        .await
        .ok_or_else(|| "failed to load project".to_string())
}

#[command]
pub async fn project_archive(
    state: State<'_, AppState>,
    id: String,
) -> Result<ProjectDto, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let result = sqlx::query("UPDATE projects SET archived = 1, updated_at = ?1 WHERE id = ?2")
        .bind(now_ms())
        .bind(&id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("project {} not found", id));
    }
    fetch_project(&mut *conn, &id)
        .await
        .ok_or_else(|| "failed to load project".to_string())
}

#[command]
pub async fn project_unarchive(
    state: State<'_, AppState>,
    id: String,
) -> Result<ProjectDto, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let result = sqlx::query("UPDATE projects SET archived = 0, updated_at = ?1 WHERE id = ?2")
        .bind(now_ms())
        .bind(&id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("project {} not found", id));
    }
    fetch_project(&mut *conn, &id)
        .await
        .ok_or_else(|| "failed to load project".to_string())
}

#[command]
pub async fn project_save(
    state: State<'_, AppState>,
    project: ProjectDto,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO projects (id, name, description, archived, favorite, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           description = excluded.description,
           archived = excluded.archived,
           favorite = excluded.favorite,
           updated_at = excluded.updated_at",
    )
    .bind(&project.id)
    .bind(&project.name)
    .bind(project.description.as_deref())
    .bind(project.archived as i64)
    .bind(project.favorite as i64)
    .bind(project.created_at)
    .bind(project.updated_at)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn project_delete(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let result = sqlx::query("DELETE FROM projects WHERE id = ?1")
        .bind(&id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("project {} not found", id));
    }
    Ok(())
}

#[command]
pub async fn board_list(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<BoardDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.expect("db connection");
    let rows: Vec<BoardDto> = sqlx::query_as::<_, BoardDto>(
        "SELECT id, project_id, name, created_at, updated_at FROM boards WHERE project_id = ?1 ORDER BY created_at ASC",
    )
    .bind(&project_id)
    .fetch_all(&mut *conn)
    .await
    .expect("query boards");
    Ok(rows)
}

#[command]
pub async fn board_save(
    state: State<'_, AppState>,
    board: BoardDto,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO boards (id, project_id, name, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET
           project_id = excluded.project_id,
           name = excluded.name,
           updated_at = excluded.updated_at",
    )
    .bind(&board.id)
    .bind(&board.project_id)
    .bind(&board.name)
    .bind(board.created_at)
    .bind(board.updated_at)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn board_delete(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let result = sqlx::query("DELETE FROM boards WHERE id = ?1")
        .bind(&id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("board {} not found", id));
    }
    Ok(())
}

#[command]
pub async fn board_create(
    state: State<'_, AppState>,
    project_id: String,
    name: String,
) -> Result<BoardDto, String> {
    if name.trim().is_empty() {
        return Err("Board name is required".to_string());
    }
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    let id = uuid::Uuid::new_v4().to_string();
    let now = now_ms();
    sqlx::query(
        "INSERT INTO boards (id, project_id, name, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?4)",
    )
    .bind(&id)
    .bind(&project_id)
    .bind(&name)
    .bind(now)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    fetch_board(&mut *conn, &id)
        .await
        .ok_or_else(|| "failed to load created board".to_string())
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn duplicate_changes_identity_but_keeps_content() {
        let original = ProjectDto {
            id: "original-id".to_string(),
            name: "Draft".to_string(),
            description: Some("hello".to_string()),
            archived: false,
            favorite: true,
            created_at: 100,
            updated_at: 200,
        };
        let copy = duplicate_project(original);
        assert_ne!(copy.id, "original-id");
        assert_eq!(copy.name, "Draft (copy)");
        assert_eq!(copy.description.as_deref(), Some("hello"));
        assert!(copy.favorite);
        assert!(copy.updated_at >= 200);
    }
}

