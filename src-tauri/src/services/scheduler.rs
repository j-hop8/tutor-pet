use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Emitter, Manager};
use tokio::time;

use crate::db::queries;
use crate::{AppState, SchedulerState};

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn start_scheduler(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            // Poll at 1s so sub-second nonstop delays (e.g. 0.1s) feel responsive
            time::sleep(Duration::from_secs(1)).await;

            let (mode, interval_secs, nonstop_delay_secs, session_end) = {
                let state = app.state::<Arc<Mutex<AppState>>>();
                let state = state.lock().unwrap();
                let mode = queries::get_setting(&state.conn, "interval_mode")
                    .unwrap_or(None)
                    .unwrap_or_else(|| "timed".to_string());
                // f64 → u64 truncates sub-second intervals to 0, so "0.1s" fires on the next poll
                let interval = queries::get_setting(&state.conn, "timed_interval_secs")
                    .unwrap_or(None)
                    .unwrap_or_else(|| "300".to_string())
                    .parse::<f64>()
                    .unwrap_or(300.0)
                    .max(0.0) as u64;
                // f64 → u64 truncates sub-second delays to 0, so "0.1s" fires on the next poll
                let nonstop_delay = queries::get_setting(&state.conn, "nonstop_delay_secs")
                    .unwrap_or(None)
                    .unwrap_or_else(|| "1".to_string())
                    .parse::<f64>()
                    .unwrap_or(1.0)
                    .max(0.0) as u64;
                let end = queries::get_setting(&state.conn, "timed_session_end_at")
                    .unwrap_or(None)
                    .unwrap_or_else(|| "0".to_string())
                    .parse::<u64>()
                    .unwrap_or(0);
                (mode, interval, nonstop_delay, end)
            };

            let sched = app.state::<Arc<SchedulerState>>();
            let next_at = sched.next_card_at.load(Ordering::SeqCst);
            let now = now_secs();

            let should_show = match mode.as_str() {
                "pause" => false,
                "nonstop" => now >= next_at,
                _ => {
                    // timed
                    if session_end == 0 || now >= session_end {
                        false
                    } else {
                        now >= next_at
                    }
                }
            };

            if !should_show {
                continue;
            }

            // Set next popup time before showing (so tray reset takes effect)
            let next_interval = if mode == "nonstop" { nonstop_delay_secs } else { interval_secs };
            sched.next_card_at.store(now + next_interval, Ordering::SeqCst);

            // Scheduled popups don't force focus: if the card is already on screen,
            // we don't want to keep yanking focus away from the user every tick.
            show_card(&app, false);
        }
    });
}

/// Show the next card. `force_front` raises the window and grabs focus even when
/// it's already visible — used for explicit user actions (tray "Show Card"). The
/// scheduler passes `false` so it never steals focus from a card already on screen.
pub fn show_card(app: &AppHandle, force_front: bool) {
    let card = {
        let state = app.state::<Arc<Mutex<AppState>>>();
        let state = state.lock().unwrap();
        queries::get_next_card(&state.conn).ok().flatten()
    };

    let Some(card) = card else { return };

    let _ = app.emit("vocab-card-ready", &card);

    let Some(window) = app.get_webview_window("card") else { return };

    // Only reposition, raise to front, and grab focus on a *fresh* popup — i.e.
    // when the card is transitioning from hidden to visible (or when the user
    // explicitly asked for it via the tray). If it's already on screen, the event
    // above refreshes its content silently. Re-focusing on every scheduler tick
    // (e.g. in nonstop mode) would keep yanking focus back from whatever else the
    // user is doing, making other apps effectively unusable.
    if !force_front && window.is_visible().unwrap_or(false) {
        return;
    }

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

#[tauri::command]
pub fn reset_countdown(app: AppHandle) -> Result<(), String> {
    let secs = {
        let state = app.state::<Arc<Mutex<AppState>>>();
        let state = state.lock().unwrap();
        let mode = queries::get_setting(&state.conn, "interval_mode")
            .ok().flatten().unwrap_or_else(|| "timed".into());
        match mode.as_str() {
            "pause" => return Ok(()),
            "nonstop" => queries::get_setting(&state.conn, "nonstop_delay_secs")
                .ok().flatten().and_then(|v| v.parse::<f64>().ok()).unwrap_or(1.0).max(0.0) as u64,
            _ => queries::get_setting(&state.conn, "timed_interval_secs")
                .ok().flatten().and_then(|v| v.parse::<f64>().ok()).unwrap_or(300.0).max(0.0) as u64,
        }
    };
    let sched = app.state::<Arc<SchedulerState>>();
    sched.next_card_at.store(now_secs() + secs, Ordering::SeqCst);
    Ok(())
}
