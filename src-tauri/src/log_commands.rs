use crate::{logger::Level, AppState};
use tauri::{command, State};

#[command]
pub async fn log_tail(state: State<'_, AppState>, lines: Option<usize>) -> Result<Vec<String>, String> {
    Ok(state.logger.tail(lines.unwrap_or(100).min(500)))
}

pub fn info(state: &State<'_, AppState>, message: &str) {
    state.logger.log(Level::Info, message);
}

pub fn warn(state: &State<'_, AppState>, message: &str) {
    state.logger.log(Level::Warn, message);
}

pub fn error(state: &State<'_, AppState>, message: &str) {
    state.logger.log(Level::Error, message);
}
