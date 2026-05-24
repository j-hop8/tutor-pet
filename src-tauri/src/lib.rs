pub mod commands;
pub mod db;
pub mod models;
pub mod services;

use std::sync::{Arc, Mutex};
use rusqlite::Connection;

pub struct AppState {
    pub conn: Connection,
}

pub type SharedState = Arc<Mutex<AppState>>;
