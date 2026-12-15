pub mod ai;
pub mod canvas;
pub mod commands;
pub mod cloud;
pub mod docs;
pub mod library;
pub mod logger;
pub mod log_commands;
pub mod models;

pub struct AppState {
    pub db: sqlx::SqlitePool,
    pub logger: std::sync::Arc<logger::Logger>,
}

impl AppState {
    pub fn new(db: sqlx::SqlitePool, logger: std::sync::Arc<logger::Logger>) -> Self {
        Self { db, logger }
    }
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}


#[cfg(test)]
mod tests {
    use crate::models::ProjectDto;

    #[test]
    fn project_dto_uses_camel_case_for_ipc() {
        let dto = ProjectDto {
            id: "id".to_string(),
            name: "Name".to_string(),
            description: None,
            archived: false,
            favorite: false,
            created_at: 1,
            updated_at: 2,
        };
        let value = serde_json::to_value(&dto).unwrap();
        assert!(value.get("createdAt").is_some());
        assert!(value.get("updatedAt").is_some());
        assert!(value.get("id").is_some());
    }

    #[test]
    fn migrations_create_expected_tables() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            let db = sqlx::SqlitePool::connect("sqlite::memory:").await.unwrap();
            sqlx::migrate!("./migrations").run(&db).await.unwrap();
            let (projects,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM projects")
                .fetch_one(&db)
                .await
                .unwrap();
            let (boards,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM boards")
                .fetch_one(&db)
                .await
                .unwrap();
            let (elements,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM elements")
                .fetch_one(&db)
                .await
                .unwrap();
            let (assets,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM assets")
                .fetch_one(&db)
                .await
                .unwrap();
            let (settings,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM settings")
                .fetch_one(&db)
                .await
                .unwrap();
            let (suggestions,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM ai_suggestions")
                .fetch_one(&db)
                .await
                .unwrap();
            let (decisions,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM accepted_decisions")
                .fetch_one(&db)
                .await
                .unwrap();
            let (identity,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM project_identity")
                .fetch_one(&db)
                .await
                .unwrap();
            let (doc_rows,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM docs")
                .fetch_one(&db)
                .await
                .unwrap();
            let (library,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM library_items")
                .fetch_one(&db)
                .await
                .unwrap();
            assert_eq!(projects, 0);
            assert_eq!(boards, 0);
            assert_eq!(elements, 0);
            assert_eq!(assets, 0);
            assert_eq!(settings, 0);
            assert_eq!(suggestions, 0);
            assert_eq!(decisions, 0);
            assert_eq!(identity, 0);
            assert_eq!(doc_rows, 0);
            assert_eq!(library, 0);
        });
    }
}

