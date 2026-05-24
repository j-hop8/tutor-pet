#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager,
};
use tutor_pet_lib::{
    commands::{audio::*, import::*, pets::*, settings::*, vocab::*},
    db::schema,
    services::scheduler,
    AppState,
};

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
                use tutor_pet_lib::db::queries;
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
                        if let Some(w) = app.get_webview_window("card") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tutor Pet");
}
