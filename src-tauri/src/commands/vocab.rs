use std::sync::{Arc, Mutex};
use rusqlite::params;
use tauri::{AppHandle, Emitter, Manager, State};
use crate::db::queries;
use crate::models::{VocabItem, VocabStats, ArticleGroup};
use crate::AppState;

#[tauri::command]
pub fn get_next_card(
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<Option<VocabItem>, String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::get_next_card(&state.conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn mark_reviewed(
    id: i64,
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<(), String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::mark_reviewed(&state.conn, id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_all_vocab(
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<Vec<VocabItem>, String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::get_all_vocab(&state.conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_vocab(
    id: i64,
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<(), String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::delete_vocab(&state.conn, id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_vocab_stats(
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<VocabStats, String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::get_vocab_stats(&state.conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_article_groups(
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<Vec<ArticleGroup>, String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::get_article_groups(&state.conn).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn start_article_practice(
    url: String,
    state: State<'_, Arc<Mutex<AppState>>>,
    app: AppHandle,
) -> Result<(), String> {
    let first_card = {
        let state = state.lock().map_err(|e| e.to_string())?;
        let lang = queries::get_setting(&state.conn, "active_language")
            .map_err(|e| e.to_string())?
            .unwrap_or_else(|| "japanese".to_string());
        let key = format!("{}_practice_article_url", lang);
        queries::set_setting(&state.conn, &key, &url)
            .map_err(|e| e.to_string())?;
        let now = queries::now_local(&state.conn).map_err(|e| e.to_string())?;
        queries::set_setting(&state.conn, "practice_round_start_at", &now)
            .map_err(|e| e.to_string())?;
        queries::get_next_article_card(&state.conn, &url, &now)
            .map_err(|e| e.to_string())?
    };

    if let Some(card) = first_card {
        let _ = app.emit("vocab-card-ready", &card);
    }

    if let Some(window) = app.get_webview_window("card") {
        let _ = window.show();
        let _ = window.set_focus();
    }
    Ok(())
}

/// Pick a random article and start a practice session for it.
/// Returns `true` if an article was found and the session started, `false` if no articles exist.
#[tauri::command]
pub fn start_random_article_practice(
    state: State<'_, Arc<Mutex<AppState>>>,
    app: AppHandle,
) -> Result<bool, String> {
    let first_card = {
        let state = state.lock().map_err(|e| e.to_string())?;
        let lang = queries::get_setting(&state.conn, "active_language")
            .map_err(|e| e.to_string())?
            .unwrap_or_else(|| "japanese".to_string());
        let url = match queries::get_random_article_url(&state.conn)
            .map_err(|e| e.to_string())?
        {
            Some(u) => u,
            None => return Ok(false), // no articles yet
        };
        let key = format!("{}_practice_article_url", lang);
        queries::set_setting(&state.conn, &key, &url)
            .map_err(|e| e.to_string())?;
        let now = queries::now_local(&state.conn).map_err(|e| e.to_string())?;
        queries::set_setting(&state.conn, "practice_round_start_at", &now)
            .map_err(|e| e.to_string())?;
        queries::get_next_article_card(&state.conn, &url, &now)
            .map_err(|e| e.to_string())?
    };

    if let Some(card) = first_card {
        let _ = app.emit("vocab-card-ready", &card);
    }

    if let Some(window) = app.get_webview_window("card") {
        let _ = window.show();
        let _ = window.set_focus();
    }
    Ok(true)
}

/// Reset the round clock so the same article's words can be drilled again.
#[tauri::command]
pub fn restart_article_round(
    state: State<'_, Arc<Mutex<AppState>>>,
    app: AppHandle,
) -> Result<(), String> {
    let first_card = {
        let state = state.lock().map_err(|e| e.to_string())?;
        let lang = queries::get_setting(&state.conn, "active_language")
            .map_err(|e| e.to_string())?
            .unwrap_or_else(|| "japanese".to_string());
        let pkey = format!("{}_practice_article_url", lang);
        let url = queries::get_setting(&state.conn, &pkey)
            .map_err(|e| e.to_string())?
            .unwrap_or_default();
        let now = queries::now_local(&state.conn).map_err(|e| e.to_string())?;
        queries::set_setting(&state.conn, "practice_round_start_at", &now)
            .map_err(|e| e.to_string())?;
        queries::get_next_article_card(&state.conn, &url, &now)
            .map_err(|e| e.to_string())?
    };

    if let Some(card) = first_card {
        let _ = app.emit("vocab-card-ready", &card);
    }
    Ok(())
}

/// Delete all vocabulary and settings for a specific language profile.
#[tauri::command]
pub fn delete_language(
    lang: String,
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<(), String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    state.conn.execute(
        "DELETE FROM vocabulary_items WHERE language = ?1",
        params![lang],
    ).map_err(|e| e.to_string())?;
    state.conn.execute(
        "DELETE FROM settings WHERE key LIKE ?1",
        params![format!("{lang}_%")],
    ).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn delete_expired_vocab(
    months: i64,
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<u64, String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::delete_expired_vocab(&state.conn, months).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn stop_article_practice(
    state: State<'_, Arc<Mutex<AppState>>>,
    app: AppHandle,
) -> Result<(), String> {
    {
        let state = state.lock().map_err(|e| e.to_string())?;
        let lang = queries::get_setting(&state.conn, "active_language")
            .map_err(|e| e.to_string())?
            .unwrap_or_else(|| "japanese".to_string());
        let key = format!("{}_practice_article_url", lang);
        queries::set_setting(&state.conn, &key, "")
            .map_err(|e| e.to_string())?;
    }
    if let Some(window) = app.get_webview_window("card") {
        let _ = window.hide();
    }
    Ok(())
}
