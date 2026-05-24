use std::sync::{Arc, Mutex};
use tauri::{Manager, State};
use crate::{db::queries, AppState};

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    std::process::Command::new("open")
        .arg(&url)
        .spawn()
        .map_err(|e| format!("Failed to open URL: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn show_card_window(
    app: tauri::AppHandle,
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("card") {
        let (saved_x, saved_y) = {
            let s = state.lock().map_err(|e| e.to_string())?;
            let x = queries::get_setting(&s.conn, "window_pos_x")
                .ok().flatten().and_then(|v| v.parse::<i32>().ok()).unwrap_or(50);
            let y = queries::get_setting(&s.conn, "window_pos_y")
                .ok().flatten().and_then(|v| v.parse::<i32>().ok()).unwrap_or(100);
            (x, y)
        };

        let scale = w.scale_factor().unwrap_or(1.0);
        let card_w = (420.0 * scale) as i32;
        let card_h = (320.0 * scale) as i32;
        let monitor = w.current_monitor().ok().flatten()
            .or_else(|| w.primary_monitor().ok().flatten());
        let (cx, cy) = if let Some(m) = monitor {
            let p = m.position();
            let s = m.size();
            let max_x = p.x + s.width as i32 - card_w;
            let max_y = p.y + s.height as i32 - card_h;
            (saved_x.max(p.x).min(max_x), saved_y.max(p.y).min(max_y))
        } else {
            (saved_x, saved_y)
        };

        let _ = w.set_position(tauri::PhysicalPosition::new(cx, cy));
        w.show().map_err(|e| e.to_string())?;
        w.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn hide_card_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("card") {
        w.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn open_settings_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("settings") {
        w.show().map_err(|e| e.to_string())?;
        w.set_focus().map_err(|e| e.to_string())?;
    }
    Ok(())
}
