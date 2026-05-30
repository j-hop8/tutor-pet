import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import type { Settings, LanguageProfile } from "../types";

interface SettingsStore {
  settings: Settings;
  loaded: boolean;
  loadSettings: () => Promise<void>;
  updateSetting: (key: keyof Settings, value: string) => Promise<void>;
  /** Returns the value of `{activeLang}_{key}` for the currently active language. */
  langSetting: (key: string) => string;
  /** Updates `{activeLang}_{key}` for the currently active language. */
  updateLangSetting: (key: string, value: string) => Promise<void>;
  /** Parses `user_languages` JSON into a typed array. */
  getLanguageProfiles: () => LanguageProfile[];
}

const defaults: Settings = {
  interval_mode: "timed",
  previous_mode: "timed",
  timed_session_mins: "60",
  timed_interval_secs: "300",
  timed_session_end_at: "0",
  nonstop_delay_secs: "1",
  pet_image_path: "bundled",
  window_pos_x: "1200",
  window_pos_y: "100",
  active_language: "japanese",
  user_languages: '[{"id":"japanese","flag":"🇯🇵","label":"Japanese"},{"id":"english","flag":"🇺🇸","label":"English"}]',
  japanese_news_url: "",
  japanese_source_language: "Japanese",
  japanese_translate_language: "English",
  japanese_max_vocab_count: "20",
  japanese_min_vocab_per_article: "3",
  japanese_max_articles_per_day: "5",
  japanese_practice_article_url: "",
  japanese_practice_mode: "by_article",
  japanese_auto_expire_enabled: "false",
  japanese_auto_expire_months: "6",
  english_news_url: "",
  english_source_language: "English",
  english_translate_language: "auto",
  english_max_vocab_count: "15",
  english_min_vocab_per_article: "3",
  english_max_articles_per_day: "5",
  english_practice_article_url: "",
  english_practice_mode: "by_article",
  english_auto_expire_enabled: "false",
  english_auto_expire_months: "6",
};

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: defaults,
  loaded: false,

  loadSettings: async () => {
    try {
      const raw = await invoke<Record<string, string>>("get_all_settings");
      set({ settings: { ...defaults, ...raw } as Settings, loaded: true });
    } catch (e) {
      console.error("Failed to load settings", e);
    }
  },

  updateSetting: async (key, value) => {
    try {
      await invoke("set_setting", { key, value });
      set((s) => ({ settings: { ...s.settings, [key]: value } }));
      if (key === "active_language") {
        await emit("active-language-changed", value);
      }
      await emit("settings-updated", { key, value });
    } catch (e) {
      console.error("Failed to save setting", e);
    }
  },

  langSetting: (key) => {
    const { settings } = get();
    const prefixedKey = `${settings.active_language}_${key}` as keyof Settings;
    return (settings[prefixedKey] as string) ?? "";
  },

  updateLangSetting: async (key, value) => {
    const { settings, updateSetting } = get();
    const prefixedKey = `${settings.active_language}_${key}` as keyof Settings;
    await updateSetting(prefixedKey, value);
  },

  getLanguageProfiles: () => {
    const { settings } = get();
    try {
      return JSON.parse(settings.user_languages) as LanguageProfile[];
    } catch {
      return [{ id: "japanese", flag: "🇯🇵", label: "Japanese" }];
    }
  },
}));
