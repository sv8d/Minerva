#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use minerva::{canvas::*, commands::*, AppState};
use tauri::Manager;

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let data_dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&data_dir)?;
    let db_path = data_dir.join("minerva.db");
    eprintln!("MINERVA database: {:?}", db_path);

    let rt = tokio::runtime::Runtime::new()?;
    let options = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(&db_path)
        .create_if_missing(true);
    let db = rt.block_on(sqlx::SqlitePool::connect_with(options))?;
    let migrator = sqlx::migrate!("./migrations");
    rt.block_on(migrator.run(&db))?;

    app.manage(AppState::new(db));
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
            board_list,
            board_create,
            board_load_elements,
            board_save_elements,
            asset_store,
            asset_data,
            export_write_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
