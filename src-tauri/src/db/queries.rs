use rusqlite::{params, Connection};
use crate::models::{VocabItem, VocabImportItem, VocabStats, ArticleGroup};

fn map_vocab_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<VocabItem> {
    Ok(VocabItem {
        id: row.get(0)?,
        word: row.get(1)?,
        reading: row.get(2)?,
        example_sentence: row.get(3)?,
        translation: row.get(4)?,
        sentence_translation: row.get(5)?,
        url: row.get(6)?,
        title: row.get(7)?,
        language: row.get(8)?,
        review_count: row.get(9)?,
        last_reviewed_at: row.get(10)?,
        created_at: row.get(11)?,
    })
}

fn active_language(conn: &Connection) -> anyhow::Result<String> {
    Ok(get_setting(conn, "active_language")?
        .unwrap_or_else(|| "japanese".to_string()))
}

pub fn get_next_card(conn: &Connection) -> anyhow::Result<Option<VocabItem>> {
    let lang = active_language(conn)?;
    let practice_key = format!("{}_practice_article_url", lang);
    let practice_url = get_setting(conn, &practice_key)?
        .filter(|u| !u.is_empty());

    if let Some(url) = practice_url {
        let round_start = get_setting(conn, "practice_round_start_at")?
            .unwrap_or_default();
        return get_next_article_card(conn, &url, &round_start);
    }

    // No active session. In "by_article" mode (the default), auto-start a round on
    // the newest article that still has unreviewed words so the round-complete popup
    // fires during normal scheduled review — not only when the Practice button is pressed.
    let mode = get_setting(conn, &format!("{}_practice_mode", lang))?
        .unwrap_or_else(|| "by_article".to_string());
    if mode == "by_article" {
        if let Some(url) = get_next_by_article_url(conn)? {
            let now = now_local(conn)?;
            set_setting(conn, &practice_key, &url)?;
            set_setting(conn, "practice_round_start_at", &now)?;
            return get_next_article_card(conn, &url, &now);
        }
    }

    // Fallback: least-recently-reviewed word across the whole language
    // (no articles, or every article already fully reviewed).
    let mut stmt = conn.prepare(
        "SELECT id, word, reading, example_sentence, translation, sentence_translation,
                url, title, language, review_count, last_reviewed_at, created_at
         FROM vocabulary_items
         WHERE language = ?1
         ORDER BY last_reviewed_at ASC NULLS FIRST, created_at DESC
         LIMIT 1"
    )?;
    let mut rows = stmt.query_map(params![lang], map_vocab_row)?;
    Ok(rows.next().transpose()?)
}

/// Returns the next unreviewed word for an article *in the current round*.
/// A round starts at `round_start` (SQLite local datetime string).
/// Returns None when every word has been reviewed at least once since `round_start`.
pub fn get_next_article_card(conn: &Connection, url: &str, round_start: &str) -> anyhow::Result<Option<VocabItem>> {
    let mut stmt = conn.prepare(
        "SELECT id, word, reading, example_sentence, translation, sentence_translation,
                url, title, language, review_count, last_reviewed_at, created_at
         FROM vocabulary_items
         WHERE url = ?1
           AND (last_reviewed_at IS NULL OR last_reviewed_at < ?2)
         ORDER BY last_reviewed_at ASC NULLS FIRST, created_at ASC
         LIMIT 1"
    )?;
    let mut rows = stmt.query_map(params![url, round_start], map_vocab_row)?;
    Ok(rows.next().transpose()?)
}

pub fn now_local(conn: &Connection) -> anyhow::Result<String> {
    Ok(conn.query_row(
        "SELECT datetime('now', 'localtime')", [], |r| r.get(0),
    )?)
}

/// Pick the next article to drill in "by_article" mode: the most recently
/// scraped article that still has at least one unreviewed word.
/// Returns None when no article has unreviewed words (all caught up, or the
/// active language has no article-sourced vocab) — callers fall back to the
/// generic least-recently-reviewed query.
pub fn get_next_by_article_url(conn: &Connection) -> anyhow::Result<Option<String>> {
    let lang = active_language(conn)?;
    let url: Option<String> = conn.query_row(
        "SELECT url FROM vocabulary_items
         WHERE url IS NOT NULL AND url != '' AND language = ?1 AND last_reviewed_at IS NULL
         GROUP BY url
         ORDER BY MIN(created_at) DESC
         LIMIT 1",
        params![lang],
        |r| r.get(0),
    ).ok();
    Ok(url)
}

/// Pick a random article URL.
/// Prefers articles that still have at least one never-reviewed word.
/// Falls back to any article if all are fully reviewed.
pub fn get_random_article_url(conn: &Connection) -> anyhow::Result<Option<String>> {
    let lang = active_language(conn)?;

    // First: prefer an article with at least 1 unreviewed word
    let preferred: Option<String> = conn.query_row(
        "SELECT url FROM vocabulary_items
         WHERE url IS NOT NULL AND last_reviewed_at IS NULL AND language = ?1
         GROUP BY url
         ORDER BY RANDOM()
         LIMIT 1",
        params![lang],
        |r| r.get(0),
    ).ok();

    if preferred.is_some() {
        return Ok(preferred);
    }

    // Fallback: any article in active language
    let fallback: Option<String> = conn.query_row(
        "SELECT url FROM vocabulary_items
         WHERE url IS NOT NULL AND language = ?1
         GROUP BY url
         ORDER BY RANDOM()
         LIMIT 1",
        params![lang],
        |r| r.get(0),
    ).ok();

    Ok(fallback)
}

pub fn mark_reviewed(conn: &Connection, id: i64) -> anyhow::Result<()> {
    conn.execute(
        "UPDATE vocabulary_items
         SET review_count = review_count + 1,
             last_reviewed_at = datetime('now', 'localtime')
         WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

pub fn get_all_vocab(conn: &Connection) -> anyhow::Result<Vec<VocabItem>> {
    let lang = active_language(conn)?;
    let mut stmt = conn.prepare(
        "SELECT id, word, reading, example_sentence, translation, sentence_translation,
                url, title, language, review_count, last_reviewed_at, created_at
         FROM vocabulary_items
         WHERE language = ?1
         ORDER BY created_at DESC"
    )?;

    let items = stmt.query_map(params![lang], map_vocab_row)?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(items)
}

pub fn delete_vocab(conn: &Connection, id: i64) -> anyhow::Result<()> {
    conn.execute("DELETE FROM vocabulary_items WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn insert_vocab_batch(conn: &Connection, items: &[VocabImportItem]) -> anyhow::Result<usize> {
    let lang = active_language(conn)?;
    let mut inserted = 0;
    for item in items {
        let item_lang = item.language.as_deref().unwrap_or(&lang);
        conn.execute(
            "INSERT INTO vocabulary_items
                (word, reading, example_sentence, translation, sentence_translation, url, title, language, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, datetime('now', 'localtime'))",
            params![
                item.word,
                item.reading,
                item.example_sentence,
                item.translation,
                item.sentence_translation,
                item.url,
                item.title,
                item_lang,
            ],
        )?;
        inserted += 1;
    }
    Ok(inserted)
}

pub fn get_setting(conn: &Connection, key: &str) -> anyhow::Result<Option<String>> {
    let result = conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        params![key],
        |row| row.get(0),
    );
    match result {
        Ok(v) => Ok(Some(v)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> anyhow::Result<()> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn get_all_settings(conn: &Connection) -> anyhow::Result<std::collections::HashMap<String, String>> {
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let map = stmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?
    .collect::<Result<std::collections::HashMap<_, _>, _>>()?;
    Ok(map)
}

pub fn get_article_groups(conn: &Connection) -> anyhow::Result<Vec<ArticleGroup>> {
    let lang = active_language(conn)?;
    let mut stmt = conn.prepare(
        "SELECT
             title,
             url,
             COUNT(*)                AS total,
             COUNT(last_reviewed_at) AS reviewed,
             MIN(created_at)         AS created_at
         FROM vocabulary_items
         WHERE title IS NOT NULL AND language = ?1
         GROUP BY title, url
         ORDER BY MIN(created_at) DESC"
    )?;

    let groups = stmt.query_map(params![lang], |row| {
        Ok(ArticleGroup {
            title:      row.get(0)?,
            url:        row.get(1)?,
            total:      row.get(2)?,
            reviewed:   row.get(3)?,
            created_at: row.get(4)?,
        })
    })?
    .collect::<Result<Vec<_>, _>>()?;

    Ok(groups)
}

pub fn delete_expired_vocab(conn: &Connection, months: i64) -> anyhow::Result<u64> {
    let lang = active_language(conn)?;
    let modifier = format!("-{months} months");
    let affected = conn.execute(
        "DELETE FROM vocabulary_items
         WHERE language = ?1
           AND created_at < datetime('now', 'localtime', ?2)",
        params![lang, modifier],
    )?;
    Ok(affected as u64)
}

pub fn get_vocab_stats(conn: &Connection) -> anyhow::Result<VocabStats> {
    let lang = active_language(conn)?;

    let total: i64 = conn.query_row(
        "SELECT COUNT(*) FROM vocabulary_items WHERE language = ?1",
        params![lang], |r| r.get(0)
    )?;

    let reviewed_today: i64 = conn.query_row(
        "SELECT COUNT(*) FROM vocabulary_items WHERE language = ?1 AND date(last_reviewed_at) = date('now', 'localtime')",
        params![lang], |r| r.get(0)
    )?;

    let pending: i64 = conn.query_row(
        "SELECT COUNT(*) FROM vocabulary_items WHERE language = ?1 AND last_reviewed_at IS NULL",
        params![lang], |r| r.get(0)
    )?;

    Ok(VocabStats { total, reviewed_today, pending })
}
