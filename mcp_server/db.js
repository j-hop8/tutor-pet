import Database from "better-sqlite3";
import { homedir } from "os";
import { join } from "path";

const DB_PATH = join(
  homedir(),
  "Library/Application Support/com.tutorpet.app/tutor_pet.db"
);

function getDb() {
  return new Database(DB_PATH, { timeout: 10000 });
}

export function getSetting(key) {
  const db = getDb();
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
    return row?.value ?? null;
  } finally {
    db.close();
  }
}

export function setSetting(key, value) {
  const db = getDb();
  try {
    db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?)" +
      " ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(key, value);
  } finally {
    db.close();
  }
}

export function getUserLanguages() {
  const db = getDb();
  try {
    const raw = db.prepare("SELECT value FROM settings WHERE key = 'user_languages'").get();
    const langs = raw?.value ? JSON.parse(raw.value) : [];

    return langs.map((lang) => {
      const translateLang =
        db.prepare("SELECT value FROM settings WHERE key = ?").get(`${lang.id}_translate_language`)?.value ?? "auto";
      const maxVocab = parseInt(
        db.prepare("SELECT value FROM settings WHERE key = ?").get(`${lang.id}_max_vocab_count`)?.value ?? "20",
        10
      );
      const maxPerDay = parseInt(
        db.prepare("SELECT value FROM settings WHERE key = ?").get(`${lang.id}_max_articles_per_day`)?.value ?? "5",
        10
      );
      const pending = db.prepare(
        "SELECT COUNT(*) AS cnt FROM vocabulary_items WHERE language = ? AND last_reviewed_at IS NULL"
      ).get(lang.id)?.cnt ?? 0;
      const articlesToday = db.prepare(
        `SELECT COUNT(DISTINCT url) AS cnt FROM vocabulary_items
         WHERE language = ? AND url IS NOT NULL
           AND date(created_at) = date('now','localtime')`
      ).get(lang.id)?.cnt ?? 0;
      const remaining = Math.max(0, maxPerDay - articlesToday);

      return {
        id: lang.id,
        label: lang.label,
        flag: lang.flag ?? "",
        translate_language: translateLang,
        max_vocab_count: maxVocab,
        pending_count: pending,
        max_articles_per_day: maxPerDay,
        articles_today: articlesToday,
        remaining,
        // A language is "full" only when today's article limit is reached.
        // Pending/unreviewed word count no longer blocks importing.
        capacity_reached: articlesToday >= maxPerDay,
      };
    });
  } finally {
    db.close();
  }
}

export function countArticlesToday(language) {
  const db = getDb();
  try {
    const row = db.prepare(
      `SELECT COUNT(DISTINCT url) AS cnt FROM vocabulary_items
       WHERE language = ? AND url IS NOT NULL
         AND date(created_at) = date('now','localtime')`
    ).get(language);
    return row?.cnt ?? 0;
  } finally {
    db.close();
  }
}

export function checkUrlExists(url) {
  const db = getDb();
  try {
    const row = db
      .prepare("SELECT COUNT(*) AS cnt FROM vocabulary_items WHERE url = ?")
      .get(url);
    return row.cnt > 0;
  } finally {
    db.close();
  }
}

export function insertVocabBatch(items, explicitLanguage) {
  const db = getDb();
  try {
    const fallbackLang =
      db.prepare("SELECT value FROM settings WHERE key = ?").get("active_language")?.value ??
      "japanese";
    const lang = explicitLanguage ?? fallbackLang;

    const stmt = db.prepare(
      `INSERT INTO vocabulary_items
         (word, reading, example_sentence, translation, sentence_translation, url, title, language)
       VALUES (@word, @reading, @example_sentence, @translation, @sentence_translation, @url, @title, @language)`
    );
    const insertMany = db.transaction((rows) => {
      let count = 0;
      for (const row of rows) {
        stmt.run({ ...row, language: lang });
        count++;
      }
      return count;
    });
    return insertMany(items);
  } finally {
    db.close();
  }
}

export function getArticleGroups(dateFilter) {
  const db = getDb();
  try {
    const lang =
      db.prepare("SELECT value FROM settings WHERE key = ?").get("active_language")?.value ??
      "japanese";

    let sql = `
      SELECT
        title,
        url,
        COUNT(*) AS total,
        COUNT(last_reviewed_at) AS reviewed,
        MIN(created_at) AS created_at
      FROM vocabulary_items
      WHERE title IS NOT NULL AND language = ?
    `;
    const params = [lang];

    if (dateFilter === "today") {
      sql += " AND date(created_at) = date('now', 'localtime')";
    } else if (dateFilter === "week") {
      sql += " AND date(created_at) >= date('now', 'localtime', '-6 days')";
    }

    sql += " GROUP BY title, url ORDER BY MIN(created_at) DESC";

    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}
