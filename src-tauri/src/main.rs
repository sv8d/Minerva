#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use minerva::{ai::*, canvas::*, commands::*, cloud::*, docs::*, library::*, log_commands::*, logger::Level, AppState};
use tauri::Manager;

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let data_dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&data_dir)?;
    let db_path = data_dir.join("minerva.db");
    let logger = std::sync::Arc::new(minerva::logger::Logger::init(&data_dir)?);
    logger.log(Level::Info, &format!("Database: {}", db_path.display()));

    let rt = tokio::runtime::Runtime::new()?;
    let options = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(&db_path)
        .create_if_missing(true);
    let db = rt.block_on(sqlx::SqlitePool::connect_with(options))?;
    let migrator = sqlx::migrate!("./migrations");
    rt.block_on(migrator.run(&db))?;

    logger.log(Level::Info, "Migrations complete");
    app.manage(AppState::new(db, logger));
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(setup)
        .invoke_handler(tauri::generate_handler![
            project_list,
            project_create,
            project_rename,
            project_set_description,
            project_duplicate,
            project_toggle_favorite,
            project_archive,
            project_unarchive,
            project_delete,
            project_save,
            board_list,
            board_create,
            board_save,
            board_delete,
            board_load_elements,
            board_save_elements,
            asset_store,
            asset_data,
            export_write_file,
            ai_settings_get,
            ai_settings_set,
            ai_key_set,
            ai_key_has,
            ai_request,
            ai_suggestion_list,
            ai_suggestion_save,
            ai_suggestion_status,
            ai_decision_add,
            ai_decision_list,
            identity_get,
            identity_set,
            identity_delete,
            doc_list,
            doc_get,
            doc_save,
            doc_delete,
            doc_ensure,
            cloud_config_get,
            cloud_config_set,
            cloud_session_get,
            cloud_session_set,
            cloud_sign_in,
            cloud_refresh,
            library_list,
            library_add,
            library_delete,
            log_tail
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
