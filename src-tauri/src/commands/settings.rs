use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::State;
use crate::db::queries;
use crate::AppState;

#[tauri::command]
pub fn get_setting(
    key: String,
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<Option<String>, String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::get_setting(&state.conn, &key).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_setting(
    key: String,
    value: String,
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<(), String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::set_setting(&state.conn, &key, &value).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_all_settings(
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<HashMap<String, String>, String> {
    let state = state.lock().map_err(|e| e.to_string())?;
    queries::get_all_settings(&state.conn).map_err(|e| e.to_string())
}
