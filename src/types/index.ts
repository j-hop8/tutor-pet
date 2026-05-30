export interface VocabItem {
  id: number;
  word: string;
  reading: string | null;
  example_sentence: string;
  translation: string;
  sentence_translation: string | null;
  url: string | null;
  title: string | null;
  language: string;
  review_count: number;
  last_reviewed_at: string | null;
  created_at: string;
}

export interface VocabStats {
  total: number;
  reviewed_today: number;
  pending: number;
}

export type SupportedLanguage = string;

export interface LanguageProfile {
  id: string;
  flag: string;
  label: string;
}

export interface Settings {
  interval_mode: "timed" | "nonstop" | "pause";
  // remembered mode to restore when resuming from pause (tray "Show Card")
  previous_mode: "timed" | "nonstop";
  // timed session mode
  timed_session_mins: string;   // total session length in minutes
  timed_interval_secs: string;  // gap between cards within the session
  timed_session_end_at: string; // unix epoch seconds; "0" = no active session
  // nonstop mode
  nonstop_delay_secs: string;   // delay between cards after a correct answer
  // shared
  pet_image_path: string;
  window_pos_x: string;
  window_pos_y: string;
  // active language + ordered list of enabled language profiles (JSON string)
  active_language: SupportedLanguage;
  user_languages: string;
  // per-language settings (prefixed by language name)
  japanese_news_url: string;
  japanese_source_language: string;
  japanese_translate_language: string;
  japanese_max_vocab_count: string;
  japanese_min_vocab_per_article: string;
  japanese_max_articles_per_day: string;
  japanese_practice_article_url: string;
  japanese_practice_mode: string;
  japanese_auto_expire_enabled: string;
  japanese_auto_expire_months: string;
  english_news_url: string;
  english_source_language: string;
  english_translate_language: string;
  english_max_vocab_count: string;
  english_min_vocab_per_article: string;
  english_max_articles_per_day: string;
  english_practice_article_url: string;
  english_practice_mode: string;
  english_auto_expire_enabled: string;
  english_auto_expire_months: string;
}

export interface ArticleGroup {
  title: string | null;
  url: string | null;
  total: number;
  reviewed: number;
  created_at: string;
}
