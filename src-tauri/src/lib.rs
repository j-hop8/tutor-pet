pub mod commands;
pub mod db;
pub mod models;
pub mod services;

use std::sync::{Arc, Mutex};
use std::sync::atomic::AtomicU64;
use rusqlite::Connection;

pub struct AppState {
    pub conn: Connection,
}

pub type SharedState = Arc<Mutex<AppState>>;

pub struct SchedulerState {
    pub next_card_at: AtomicU64,
}

pub type SharedSchedulerState = Arc<SchedulerState>;
