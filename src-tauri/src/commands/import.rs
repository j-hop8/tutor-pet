use std::sync::{Arc, Mutex};
use tauri::State;
use crate::db::queries;
use crate::models::VocabImportItem;
use crate::AppState;

#[tauri::command]
pub fn import_vocab_json(
    path: String,
    state: State<'_, Arc<Mutex<AppState>>>,
) -> Result<usize, String> {
    // Read file
    let content = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read file: {e}"))?;

    // Try JSON first
    let items: Vec<VocabImportItem> = if path.ends_with(".csv") {
        parse_csv(&content).map_err(|e| format!("CSV parse error: {e}"))?
    } else {
        serde_json::from_str(&content)
            .map_err(|e| format!("JSON parse error: {e}"))?
    };

    if items.is_empty() {
        return Err("No vocabulary items found in file".to_string());
    }

    let state = state.lock().map_err(|e| e.to_string())?;
    queries::insert_vocab_batch(&state.conn, &items).map_err(|e| e.to_string())
}

fn parse_csv(content: &str) -> anyhow::Result<Vec<VocabImportItem>> {
    let mut rdr = csv::ReaderBuilder::new()
        .has_headers(true)
        .from_reader(content.as_bytes());

    let mut items = Vec::new();
    for result in rdr.records() {
        let record = result?;
        // Expected columns: word, reading, example_sentence, translation, sentence_translation, url, title
        let word = record.get(0).unwrap_or("").to_string();
        let reading = record.get(1).filter(|s| !s.is_empty()).map(|s| s.to_string());
        let example_sentence = record.get(2).unwrap_or("").to_string();
        let translation = record.get(3).unwrap_or("").to_string();
        let sentence_translation = record.get(4).filter(|s| !s.is_empty()).map(|s| s.to_string());
        let url = record.get(5).filter(|s| !s.is_empty()).map(|s| s.to_string());
        let title = record.get(6).filter(|s| !s.is_empty()).map(|s| s.to_string());

        if !word.is_empty() && !example_sentence.is_empty() {
            items.push(VocabImportItem {
                word,
                reading,
                example_sentence,
                translation,
                sentence_translation,
                url,
                title,
                language: None, // will default to active_language in insert_vocab_batch
            });
        }
    }
    Ok(items)
}
