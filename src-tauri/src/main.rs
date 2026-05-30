#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager,
};
use tutor_pet_lib::{
    commands::{audio::*, import::*, pets::*, settings::*, vocab::*},
    db::{queries, schema},
    services::scheduler,
    AppState, SchedulerState,
};

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn main() {
    tauri::Builder::default()
        // Plugins
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_log::Builder::default().build())
        // App setup
        .setup(|app| {
            // ── 1. Open / create SQLite DB ──────────────────────────────
            let db_path = app
                .path()
                .app_data_dir()
                .expect("no app data dir")
                .join("tutor_pet.db");

            std::fs::create_dir_all(db_path.parent().unwrap()).ok();

            let conn = rusqlite::Connection::open(&db_path)
                .expect("Failed to open SQLite database");

            schema::run_migrations(&conn).expect("DB migration failed");

            // Auto-expire old vocabulary if enabled
            {
                let enabled = queries::get_setting(&conn, &format!(
                    "{}_auto_expire_enabled",
                    queries::get_setting(&conn, "active_language").ok().flatten().unwrap_or_else(|| "japanese".to_string())
                )).ok().flatten().unwrap_or_default();
                if enabled == "true" {
                    let lang = queries::get_setting(&conn, "active_language").ok().flatten().unwrap_or_else(|| "japanese".to_string());
                    let months_key = format!("{}_auto_expire_months", lang);
                    let months = queries::get_setting(&conn, &months_key).ok().flatten()
                        .and_then(|v| v.parse::<i64>().ok())
                        .unwrap_or(6);
                    let _ = queries::delete_expired_vocab(&conn, months);
                }
            }

            let state = Arc::new(Mutex::new(AppState { conn }));
            app.manage(state);

            // Scheduler state: tracks when to fire the next popup
            let sched_state = Arc::new(SchedulerState {
                next_card_at: AtomicU64::new(0),
            });
            app.manage(sched_state);

            // ── 2. System tray ──────────────────────────────────────────
            let show_card = MenuItem::with_id(app, "show_card", "Show Card", true, None::<&str>)?;
            let settings  = MenuItem::with_id(app, "settings",  "Settings…", true, None::<&str>)?;
            let separator = tauri::menu::PredefinedMenuItem::separator(app)?;
            let quit      = MenuItem::with_id(app, "quit",      "Quit",      true, None::<&str>)?;

            let menu = Menu::with_items(app, &[&show_card, &settings, &separator, &quit])?;

            // Load tray icon from embedded bytes
            let tray_icon = tauri::image::Image::from_bytes(
                include_bytes!("../../assets/tray_icon.png")
            ).unwrap_or_else(|_| tauri::image::Image::new(
                &[0u8; 4], 1, 1
            ));

            let _tray = TrayIconBuilder::new()
                .icon(tray_icon)
                .icon_as_template(true)   // macOS: respects dark/light mode
                .tooltip("Tutor Pet")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show_card" => {
                        // Resume from pause: if user paused via VocabCard ✕, restore the prior mode
                        {
                            let state = app.state::<Arc<Mutex<AppState>>>();
                            let state = state.lock().unwrap();
                            let current = queries::get_setting(&state.conn, "interval_mode")
                                .unwrap_or(None).unwrap_or_else(|| "timed".to_string());
                            if current == "pause" {
                                let prev = queries::get_setting(&state.conn, "previous_mode")
                                    .unwrap_or(None).unwrap_or_else(|| "timed".to_string());
                                let _ = queries::set_setting(&state.conn, "interval_mode", &prev);
                            }
                        }

                        // Reset the schedule based on current settings, then show card immediately
                        let (mode, interval_secs, nonstop_delay_secs, session_mins) = {
                            let state = app.state::<Arc<Mutex<AppState>>>();
                            let state = state.lock().unwrap();
                            let mode = queries::get_setting(&state.conn, "interval_mode")
                                .unwrap_or(None).unwrap_or_else(|| "timed".to_string());
                            let interval = queries::get_setting(&state.conn, "timed_interval_secs")
                                .unwrap_or(None).unwrap_or_else(|| "300".to_string())
                                .parse::<f64>().unwrap_or(300.0).max(0.0) as u64;
                            let nonstop_delay = queries::get_setting(&state.conn, "nonstop_delay_secs")
                                .unwrap_or(None).unwrap_or_else(|| "1".to_string())
                                .parse::<f64>().unwrap_or(1.0).max(0.0) as u64;
                            let session_mins = queries::get_setting(&state.conn, "timed_session_mins")
                                .unwrap_or(None).unwrap_or_else(|| "60".to_string())
                                .parse::<u64>().unwrap_or(60);
                            (mode, interval, nonstop_delay, session_mins)
                        };

                        let now = now_secs();
                        let sched = app.state::<Arc<SchedulerState>>();

                        if mode == "timed" {
                            // Restart the session from now
                            let new_end = now + session_mins * 60;
                            let state = app.state::<Arc<Mutex<AppState>>>();
                            let state = state.lock().unwrap();
                            let _ = queries::set_setting(&state.conn, "timed_session_end_at", &new_end.to_string());
                            // Next auto-popup is one full interval from now
                            sched.next_card_at.store(now + interval_secs, Ordering::SeqCst);
                        } else if mode == "nonstop" {
                            sched.next_card_at.store(now + nonstop_delay_secs, Ordering::SeqCst);
                        }

                        // Explicit user action: always bring the card to the front.
                        scheduler::show_card(app, true);
                    }
                    "settings" => {
                        if let Some(w) = app.get_webview_window("settings") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;

            // ── 3. Hide from Dock on macOS ──────────────────────────────
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            // ── 4. Hide instead of destroy on close ──
            if let Some(w) = app.get_webview_window("settings") {
                let win_clone = w.clone();
                w.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = win_clone.hide();
                    }
                });
            }

            // ── 5. Start scheduler ──────────────────────────────────────
            let app_handle = app.handle().clone();
            scheduler::start_scheduler(app_handle);

            Ok(())
        })
        // Commands
        .invoke_handler(tauri::generate_handler![
            // vocab
            get_next_card,
            mark_reviewed,
            get_all_vocab,
            delete_vocab,
            get_vocab_stats,
            get_article_groups,
            start_article_practice,
            start_random_article_practice,
            stop_article_practice,
            restart_article_round,
            delete_language,
            delete_expired_vocab,
            // settings
            get_setting,
            set_setting,
            get_all_settings,
            // import
            import_vocab_json,
            // pets
            get_random_pet_image,
            // window / url
            open_url,
            show_card_window,
            hide_card_window,
            open_settings_window,
            scheduler::reset_countdown,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tutor Pet");
}
