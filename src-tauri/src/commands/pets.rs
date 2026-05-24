use std::time::SystemTime;
use base64::{Engine as _, engine::general_purpose::STANDARD};

#[tauri::command]
pub fn get_random_pet_image(folder: String) -> Option<String> {
    let dir = std::fs::read_dir(&folder).ok()?;
    let mut images: Vec<_> = dir
        .filter_map(|e| e.ok())
        .filter(|e| {
            let p = e.path();
            p.is_file()
                && matches!(
                    p.extension().and_then(|ext| ext.to_str()),
                    Some("png" | "jpg" | "jpeg" | "gif" | "webp")
                )
        })
        .collect();

    if images.is_empty() {
        return None;
    }

    images.sort_by_key(|e| e.path());

    let nanos = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.subsec_nanos() as usize)
        .unwrap_or(0);
    let path = images[nanos % images.len()].path();

    let bytes = std::fs::read(&path).ok()?;
    let mime = match path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "gif"          => "image/gif",
        "webp"         => "image/webp",
        _              => "image/png",
    };
    Some(format!("data:{};base64,{}", mime, STANDARD.encode(&bytes)))
}
