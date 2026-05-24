import sqlite3
from pathlib import Path

DB_PATH = Path.home() / "Library/Application Support/com.tutorpet.app/tutor_pet.db"


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def get_setting(key: str) -> str | None:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT value FROM settings WHERE key = ?", (key,)
        ).fetchone()
        return row["value"] if row else None


def set_setting(key: str, value: str) -> None:
    with get_connection() as conn:
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?, ?)"
            " ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )
        conn.commit()


def check_url_exists(url: str) -> bool:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT COUNT(*) FROM vocabulary_items WHERE url = ?", (url,)
        ).fetchone()
        return row[0] > 0


def check_url_scraped_today(url: str) -> bool:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT COUNT(*) FROM vocabulary_items WHERE url = ? AND date(created_at) = date('now', 'localtime')",
            (url,),
        ).fetchone()
        return row[0] > 0


def insert_vocab_batch(items: list[dict]) -> int:
    """Each item: word, reading (nullable), example_sentence, translation, url, title, language."""
    with get_connection() as conn:
        conn.executemany(
            """INSERT INTO vocabulary_items
               (word, reading, example_sentence, translation, url, title, language)
               VALUES (:word, :reading, :example_sentence, :translation, :url, :title, :language)""",
            items,
        )
        conn.commit()
        return conn.total_changes


def get_article_groups(date_filter: str | None = None) -> list[dict]:
    active_lang = get_setting("active_language") or "japanese"
    sql = """
        SELECT
            title,
            url,
            COUNT(*) AS total,
            COUNT(last_reviewed_at) AS reviewed,
            MIN(created_at) AS created_at
        FROM vocabulary_items
        WHERE title IS NOT NULL AND language = ?
    """
    params: list = [active_lang]
    if date_filter == "today":
        sql += " AND date(created_at) = date('now', 'localtime')"
    elif date_filter == "week":
        sql += " AND date(created_at) >= date('now', 'localtime', '-6 days')"

    sql += " GROUP BY title, url ORDER BY MIN(created_at) DESC"

    with get_connection() as conn:
        rows = conn.execute(sql, params).fetchall()
        return [dict(r) for r in rows]
