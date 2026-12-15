use crate::models::{DocDto, ProjectDto, ProjectIdentityDto, TypographyDto};
use crate::AppState;
use tauri::{command, State};
use uuid;

fn now_ms() -> i64 {
    crate::now_ms()
}

const BRIEF_SECTIONS: &[&str] = &[
    "Overview",
    "Problem Statement",
    "Goals",
    "Non-Goals",
    "Target Users",
    "Success Metrics",
    "Scope",
    "Constraints",
    "Risks",
    "Open Questions",
    "Dependencies",
    "Assumptions",
    "Timeline",
    "Glossary",
];

const BLUEPRINT_SECTIONS: &[&str] = &[
    "Overview",
    "Functional and Non-Functional Requirements",
    "Feature Breakdown",
    "User Stories",
    "Flows",
    "UI/UX Guidance",
    "Design System",
    "Data Models",
    "Architecture",
    "Stack",
    "API",
    "Security",
    "Milestones",
    "Acceptance Criteria",
];

fn default_identity(name: &str) -> ProjectIdentityDto {
    ProjectIdentityDto {
        name: name.to_string(),
        tagline: String::new(),
        description: None,
        personality: String::new(),
        palette: Vec::new(),
        typography: TypographyDto {
            heading_font: String::new(),
            body_font: String::new(),
            personality: String::new(),
            usage: String::new(),
            rationale: String::new(),
        },
        logo_refs: Vec::new(),
        visual_direction: String::new(),
        updated_at: 0,
    }
}

async fn ensure_project_exists(
    conn: &mut sqlx::SqliteConnection,
    project_id: &str,
) -> Result<(), String> {
    let (count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM projects WHERE id = ?1")
        .bind(project_id)
        .fetch_one(conn)
        .await
        .map_err(|e| e.to_string())?;
    if count == 0 {
        return Err(format!("project {} not found", project_id));
    }
    Ok(())
}

async fn fetch_project_by_id(
    conn: &mut sqlx::SqliteConnection,
    id: &str,
) -> Result<ProjectDto, String> {
    sqlx::query_as::<_, ProjectDto>(
        "SELECT id, name, description, archived, favorite, created_at, updated_at FROM projects WHERE id = ?1",
    )
    .bind(id)
    .fetch_optional(conn)
    .await
    .map_err(|e| e.to_string())?
    .ok_or_else(|| format!("project {} not found", id))
}

async fn fetch_identity(
    conn: &mut sqlx::SqliteConnection,
    project_id: &str,
) -> Result<ProjectIdentityDto, String> {
    let row: Option<(String, i64)> = sqlx::query_as::<_, (String, i64)>(
        "SELECT kv, updated_at FROM project_identity WHERE project_id = ?1",
    )
    .bind(project_id)
    .fetch_optional(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    if let Some((kv, updated_at)) = row {
        let mut identity: ProjectIdentityDto = serde_json::from_str(&kv).map_err(|e| e.to_string())?;
        if identity.updated_at == 0 && updated_at > 0 {
            identity.updated_at = updated_at;
        }
        return Ok(identity);
    }
    let project = fetch_project_by_id(conn, project_id).await?;
    Ok(default_identity(&project.name))
}

async fn fetch_doc_by_id(
    conn: &mut sqlx::SqliteConnection,
    id: &str,
) -> Result<DocDto, String> {
    sqlx::query_as::<_, DocDto>(
        "SELECT id, project_id, kind, title, content, updated_at FROM docs WHERE id = ?1",
    )
    .bind(id)
    .fetch_optional(conn)
    .await
    .map_err(|e| e.to_string())?
    .ok_or_else(|| format!("doc {} not found", id))
}

#[command]
pub async fn identity_get(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<ProjectIdentityDto, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    fetch_identity(&mut *conn, &project_id).await
}

#[command]
pub async fn identity_set(
    state: State<'_, AppState>,
    project_id: String,
    identity: ProjectIdentityDto,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    ensure_project_exists(&mut *conn, &project_id).await?;
    let now = now_ms();
    let identity = ProjectIdentityDto { updated_at: now, ..identity };
    let raw = serde_json::to_string(&identity).map_err(|e| e.to_string())?;
    sqlx::query(
        "INSERT INTO project_identity (project_id, kv, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(project_id) DO UPDATE SET kv = excluded.kv, updated_at = excluded.updated_at",
    )
    .bind(&project_id)
    .bind(raw)
    .bind(now)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn identity_delete(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    ensure_project_exists(&mut *conn, &project_id).await?;
    sqlx::query("DELETE FROM project_identity WHERE project_id = ?1")
        .bind(&project_id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn doc_list(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<DocDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    ensure_project_exists(&mut *conn, &project_id).await?;
    let rows: Vec<DocDto> = sqlx::query_as(
        "SELECT id, project_id, kind, title, content, updated_at FROM docs WHERE project_id = ?1 ORDER BY kind ASC, title ASC",
    )
    .bind(&project_id)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[command]
pub async fn doc_get(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> Result<DocDto, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    ensure_project_exists(&mut *conn, &project_id).await?;
    let doc = fetch_doc_by_id(&mut *conn, &id).await?;
    if doc.project_id != project_id {
        return Err(format!("doc {} does not belong to project {}", id, project_id));
    }
    Ok(doc)
}

#[command]
pub async fn doc_save(
    state: State<'_, AppState>,
    doc: DocDto,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    ensure_project_exists(&mut *conn, &doc.project_id).await?;
    let now = now_ms();
    sqlx::query(
        "INSERT INTO docs (id, project_id, kind, title, content, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, title = excluded.title, content = excluded.content, updated_at = excluded.updated_at",
    )
    .bind(&doc.id)
    .bind(&doc.project_id)
    .bind(&doc.kind)
    .bind(&doc.title)
    .bind(&doc.content)
    .bind(now)
    .execute(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn doc_delete(
    state: State<'_, AppState>,
    project_id: String,
    id: String,
) -> Result<(), String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    ensure_project_exists(&mut *conn, &project_id).await?;
    let result = sqlx::query("DELETE FROM docs WHERE id = ?1 AND project_id = ?2")
        .bind(&id)
        .bind(&project_id)
        .execute(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if result.rows_affected() == 0 {
        return Err(format!("doc {} not found", id));
    }
    Ok(())
}

#[command]
pub async fn doc_ensure(
    state: State<'_, AppState>,
    project_id: String,
) -> Result<Vec<DocDto>, String> {
    let db = state.db.clone();
    let mut conn = db.acquire().await.map_err(|e| e.to_string())?;
    ensure_project_exists(&mut *conn, &project_id).await?;
    let (count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM docs WHERE project_id = ?1")
        .bind(&project_id)
        .fetch_one(&mut *conn)
        .await
        .map_err(|e| e.to_string())?;
    if count == 0 {
        let now = now_ms();
        let sections: Vec<(&str, &str)> = BRIEF_SECTIONS
            .iter()
            .map(|t| ("brief", *t))
            .chain(BLUEPRINT_SECTIONS.iter().map(|t| ("blueprint", *t)))
            .collect();
        for (kind, title) in sections {
            let id = uuid::Uuid::new_v4().to_string();
            sqlx::query(
                "INSERT INTO docs (id, project_id, kind, title, content, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            )
            .bind(&id)
            .bind(&project_id)
            .bind(kind)
            .bind(title)
            .bind("")
            .bind(now)
            .execute(&mut *conn)
            .await
            .map_err(|e| e.to_string())?;
        }
    }
    let rows: Vec<DocDto> = sqlx::query_as(
        "SELECT id, project_id, kind, title, content, updated_at FROM docs WHERE project_id = ?1 ORDER BY kind ASC, title ASC",
    )
    .bind(&project_id)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| e.to_string())?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn brief_has_14_sections() {
        assert_eq!(BRIEF_SECTIONS.len(), 14);
    }

    #[test]
    fn blueprint_has_14_sections() {
        assert_eq!(BLUEPRINT_SECTIONS.len(), 14);
    }

    #[test]
    fn default_identity_uses_project_name() {
        let identity = default_identity("Aurora");
        assert_eq!(identity.name, "Aurora");
        assert!(identity.tagline.is_empty());
        assert!(identity.description.is_none());
        assert!(identity.palette.is_empty());
        assert!(identity.logo_refs.is_empty());
        assert!(identity.visual_direction.is_empty());
        assert_eq!(identity.typography.heading_font, "");
    }
}
