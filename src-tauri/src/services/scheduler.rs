use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter, Manager};
use tokio::time;

use crate::db::queries;
use crate::AppState;

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn start_scheduler(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            let (mode, interval_secs, session_end) = {
                let state = app.state::<Arc<Mutex<AppState>>>();
                let state = state.lock().unwrap();
                let mode = queries::get_setting(&state.conn, "interval_mode")
                    .unwrap_or(None)
                    .unwrap_or_else(|| "timed".to_string());
                let interval = queries::get_setting(&state.conn, "timed_interval_secs")
                    .unwrap_or(None)
                    .unwrap_or_else(|| "300".to_string())
                    .parse::<u64>()
                    .unwrap_or(300);
                let end = queries::get_setting(&state.conn, "timed_session_end_at")
                    .unwrap_or(None)
                    .unwrap_or_else(|| "0".to_string())
                    .parse::<u64>()
                    .unwrap_or(0);
                (mode, interval, end)
            };

            match mode.as_str() {
                "pause" => {
                    time::sleep(Duration::from_secs(30)).await;
                    continue;
                }
                "nonstop" => {
                    // Nonstop: frontend drives card flow after correct answers.
                    // Scheduler just idles — no periodic card delivery needed.
                    time::sleep(Duration::from_secs(30)).await;
                    continue;
                }
                _ => {
                    // "timed" session mode
                    if session_end == 0 || now_secs() >= session_end {
                        // No active session — poll until one starts
                        time::sleep(Duration::from_secs(30)).await;
                        continue;
                    }

                    // Sleep the card interval (capped to remaining session time)
                    let remaining = session_end.saturating_sub(now_secs());
                    let sleep = interval_secs.min(remaining);
                    time::sleep(Duration::from_secs(sleep)).await;

                    // Only show card if session is still active after the sleep
                    if now_secs() >= session_end {
                        continue;
                    }
                }
            }

            // Fetch and show the next card
            let card = {
                let state = app.state::<Arc<Mutex<AppState>>>();
                let state = state.lock().unwrap();
                queries::get_next_card(&state.conn).ok().flatten()
            };

            if let Some(card) = card {
                let _ = app.emit("vocab-card-ready", &card);

                if let Some(window) = app.get_webview_window("card") {
                    let (saved_x, saved_y) = {
                        let state = app.state::<Arc<Mutex<AppState>>>();
                        let state = state.lock().unwrap();
                        let x = queries::get_setting(&state.conn, "window_pos_x")
                            .ok().flatten().and_then(|v| v.parse::<i32>().ok()).unwrap_or(50);
                        let y = queries::get_setting(&state.conn, "window_pos_y")
                            .ok().flatten().and_then(|v| v.parse::<i32>().ok()).unwrap_or(100);
                        (x, y)
                    };

                    let scale = window.scale_factor().unwrap_or(1.0);
                    let card_w = (420.0 * scale) as i32;
                    let card_h = (320.0 * scale) as i32;
                    let monitor = window.current_monitor().ok().flatten()
                        .or_else(|| window.primary_monitor().ok().flatten());
                    let (cx, cy) = if let Some(m) = monitor {
                        let p = m.position();
                        let s = m.size();
                        let max_x = p.x + s.width as i32 - card_w;
                        let max_y = p.y + s.height as i32 - card_h;
                        (saved_x.max(p.x).min(max_x), saved_y.max(p.y).min(max_y))
                    } else {
                        (saved_x, saved_y)
                    };

                    let _ = window.set_position(tauri::PhysicalPosition::new(cx, cy));
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
        }
    });
}
