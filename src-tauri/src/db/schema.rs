pub const CREATE_VOCABULARY_ITEMS: &str = "
CREATE TABLE IF NOT EXISTS vocabulary_items (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    word                 TEXT NOT NULL,
    reading              TEXT,
    example_sentence     TEXT NOT NULL,
    translation          TEXT NOT NULL,
    sentence_translation TEXT,
    url                  TEXT,
    title                TEXT,
    language             TEXT NOT NULL DEFAULT 'japanese',
    review_count         INTEGER NOT NULL DEFAULT 0,
    last_reviewed_at     TEXT,
    created_at           TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
";

pub const CREATE_VOCAB_INDEX: &str = "
CREATE INDEX IF NOT EXISTS idx_vocab_queue
    ON vocabulary_items(last_reviewed_at ASC);
";

pub const CREATE_SETTINGS: &str = "
CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
";

pub const INSERT_DEFAULT_SETTINGS: &str = "
INSERT OR IGNORE INTO settings (key, value) VALUES
    ('interval_mode',         'timed'),
    ('timed_session_mins',    '60'),
    ('timed_interval_secs',   '300'),
    ('timed_session_end_at',  '0'),
    ('nonstop_delay_secs',    '3'),
    ('pet_image_path',        'bundled'),
    ('window_pos_x',          '1200'),
    ('window_pos_y',          '100'),
    ('active_language',                   'japanese'),
    ('user_languages',                    '[{\"id\":\"japanese\",\"flag\":\"🇯🇵\",\"label\":\"Japanese\"},{\"id\":\"english\",\"flag\":\"🇺🇸\",\"label\":\"English\"}]'),
    ('japanese_news_url',                 ''),
    ('japanese_source_language',          'Japanese'),
    ('japanese_translate_language',       'English'),
    ('japanese_max_vocab_count',          '20'),
    ('japanese_practice_article_url',     ''),
    ('japanese_practice_mode',            'by_article'),
    ('english_news_url',                  ''),
    ('english_source_language',           'English'),
    ('english_translate_language',        'auto'),
    ('english_max_vocab_count',           '15'),
    ('english_practice_article_url',      ''),
    ('english_practice_mode',             'by_article'),
    ('japanese_auto_expire_enabled',      'false'),
    ('japanese_auto_expire_months',       '6'),
    ('english_auto_expire_enabled',       'false'),
    ('english_auto_expire_months',        '6');
";

pub fn run_migrations(conn: &rusqlite::Connection) -> anyhow::Result<()> {
    conn.execute_batch(CREATE_VOCABULARY_ITEMS)?;
    conn.execute_batch(CREATE_VOCAB_INDEX)?;
    conn.execute_batch(CREATE_SETTINGS)?;
    conn.execute_batch(INSERT_DEFAULT_SETTINGS)?;

    // Rename legacy columns if they still exist
    let cols: Vec<String> = {
        let mut stmt = conn.prepare("PRAGMA table_info(vocabulary_items)")?;
        let result = stmt.query_map([], |r| r.get::<_, String>(1))?
            .collect::<Result<Vec<_>, _>>()?;
        result
    };
    if cols.iter().any(|c| c == "audio_path") && !cols.iter().any(|c| c == "url") {
        conn.execute_batch(
            "ALTER TABLE vocabulary_items RENAME COLUMN audio_path TO url;",
        )?;
    }
    if cols.iter().any(|c| c == "source_file") && !cols.iter().any(|c| c == "title") {
        conn.execute_batch(
            "ALTER TABLE vocabulary_items RENAME COLUMN source_file TO title;",
        )?;
    }
    if !cols.iter().any(|c| c == "url") && !cols.iter().any(|c| c == "audio_path") {
        conn.execute_batch("ALTER TABLE vocabulary_items ADD COLUMN url TEXT;")?;
    }
    if !cols.iter().any(|c| c == "title") && !cols.iter().any(|c| c == "source_file") {
        conn.execute_batch("ALTER TABLE vocabulary_items ADD COLUMN title TEXT;")?;
    }
    if !cols.iter().any(|c| c == "sentence_translation") {
        conn.execute_batch("ALTER TABLE vocabulary_items ADD COLUMN sentence_translation TEXT;")?;
    }
    if !cols.iter().any(|c| c == "language") {
        conn.execute_batch("ALTER TABLE vocabulary_items ADD COLUMN language TEXT NOT NULL DEFAULT 'japanese';")?;
    }

    // Migrate old flat settings keys into per-language prefixed keys
    let migrate_setting = |old_key: &str, new_key: &str| -> anyhow::Result<()> {
        let existing: Option<String> = conn.query_row(
            "SELECT value FROM settings WHERE key = ?1", [old_key], |r| r.get(0),
        ).ok();
        if let Some(val) = existing {
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
                rusqlite::params![new_key, val],
            )?;
        }
        Ok(())
    };
    migrate_setting("news_url",           "japanese_news_url")?;
    migrate_setting("source_language",    "japanese_source_language")?;
    migrate_setting("translate_language", "japanese_translate_language")?;
    migrate_setting("max_vocab_count",    "japanese_max_vocab_count")?;
    migrate_setting("practice_article_url", "japanese_practice_article_url")?;
    migrate_setting("practice_mode",      "japanese_practice_mode")?;

    Ok(())
}
