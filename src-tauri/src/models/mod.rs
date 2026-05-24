use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VocabItem {
    pub id: i64,
    pub word: String,
    pub reading: Option<String>,
    pub example_sentence: String,
    pub translation: String,
    pub sentence_translation: Option<String>,
    pub url: Option<String>,
    pub title: Option<String>,
    pub language: String,
    pub review_count: i64,
    pub last_reviewed_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VocabImportItem {
    pub word: String,
    pub reading: Option<String>,
    pub example_sentence: String,
    pub translation: String,
    pub sentence_translation: Option<String>,
    pub url: Option<String>,
    pub title: Option<String>,
    pub language: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VocabStats {
    pub total: i64,
    pub reviewed_today: i64,
    pub pending: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArticleGroup {
    pub title: Option<String>,
    pub url: Option<String>,
    pub total: i64,
    pub reviewed: i64,
    pub created_at: String,
}
