use crate::models::ElementDto;
use crate::AppState;
use std::io::Cursor;
use tauri::{command, AppHandle, Manager, State};

pub const MAX_IMAGE_DIM: u32 = 2048;

/// Downscales images whose longest edge exceeds `max_dim`, re-encoding in the
/// same format. Undecodable or already-small inputs are returned unchanged.
fn process_image(bytes: Vec<u8>, ext: &str, max_dim: u32) -> Vec<u8> {
    let img = match image::load_from_memory(&bytes) {
        Ok(img) => img,
        Err(_) => return bytes,
    };
    if img.width().max(img.height()) <= max_dim {
        return bytes;
    }
    let resized = img.thumbnail(max_dim, max_dim);
    let mut out: Vec<u8> = Vec::new();
    let format = match ext.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => image::ImageFormat::Jpeg,
        "webp" => image::ImageFormat::WebP,
        _ => image::ImageFormat::Png,
    };
    match resized.write_to(&mut Cursor::new(&mut out), format) {
        Ok(()) => out,
        Err(_) => bytes,
    }
}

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
    let bytes = process_image(bytes, &safe_ext, MAX_IMAGE_DIM);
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

#[cfg(test)]
mod tests {
    use super::*;

    fn encode_png(width: u32, height: u32) -> Vec<u8> {
        let img = image::DynamicImage::new_rgb8(width, height);
        let mut out = Vec::new();
        img.write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png)
            .unwrap();
        out
    }

    fn encode_jpeg(width: u32, height: u32) -> Vec<u8> {
        let img = image::DynamicImage::new_rgb8(width, height);
        let mut out = Vec::new();
        img.write_to(&mut Cursor::new(&mut out), image::ImageFormat::Jpeg)
            .unwrap();
        out
    }

    #[test]
    fn small_images_are_left_unchanged() {
        let bytes = encode_png(100, 50);
        assert_eq!(process_image(bytes.clone(), "png", 2048), bytes);
    }

    #[test]
    fn large_images_are_downscaled_to_max_dim() {
        let bytes = encode_png(3000, 100);
        let out = process_image(bytes, "png", 2048);
        let decoded = image::load_from_memory(&out).unwrap();
        assert_eq!(decoded.width(), 2048);
        assert!(decoded.height() < 100);
    }

    #[test]
    fn large_jpegs_are_downscaled() {
        let bytes = encode_jpeg(2600, 2600);
        let out = process_image(bytes, "jpg", 2048);
        let decoded = image::load_from_memory(&out).unwrap();
        assert_eq!(decoded.width(), 2048);
        assert_eq!(decoded.height(), 2048);
    }

    #[test]
    fn undecodable_bytes_are_left_unchanged() {
        let bytes = vec![1, 2, 3, 4, 5];
        assert_eq!(process_image(bytes.clone(), "png", 2048), bytes);
    }
}

