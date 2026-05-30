import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, Globe, Clock, Heart, BookOpen, Plus, X, type LucideIcon } from "lucide-react";
import { useSettingsStore } from "../store/settingsStore";
import ImportForm from "../components/Settings/ImportForm";
import IntervalPicker from "../components/Settings/IntervalPicker";
import PetPicker from "../components/Settings/PetPicker";
import VocabLibrary from "../components/Settings/VocabLibrary";
import ArticleGroups from "../components/Settings/ArticleGroups";
import type { LanguageProfile } from "../types";

// Predefined languages the user can add
const AVAILABLE_LANGUAGES: LanguageProfile[] = [
  { id: "japanese",            flag: "🇯🇵", label: "Japanese" },
  { id: "english",             flag: "🇺🇸", label: "English" },
  { id: "korean",              flag: "🇰🇷", label: "Korean" },
  { id: "chinese_traditional", flag: "🇹🇼", label: "Chinese (Traditional)" },
  { id: "spanish",             flag: "🇪🇸", label: "Spanish" },
  { id: "french",              flag: "🇫🇷", label: "French" },
  { id: "german",              flag: "🇩🇪", label: "German" },
  { id: "italian",             flag: "🇮🇹", label: "Italian" },
  { id: "portuguese",          flag: "🇧🇷", label: "Portuguese" },
];

// Default settings values seeded when adding a new language
const LANG_DEFAULTS: Record<string, { source: string; translate: string }> = {
  japanese:            { source: "Japanese",             translate: "English" },
  english:             { source: "English",              translate: "auto" },
  korean:              { source: "Korean",               translate: "English" },
  chinese_traditional: { source: "Chinese (Traditional)", translate: "English" },
  spanish:             { source: "Spanish",              translate: "English" },
  french:              { source: "French",               translate: "English" },
  german:              { source: "German",               translate: "English" },
  italian:             { source: "Italian",              translate: "English" },
  portuguese:          { source: "Portuguese",           translate: "English" },
};

type Tab = "import" | "schedule" | "pet" | "library" | "articles";

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: "import",   label: "Import",   icon: Download },
  { id: "articles", label: "Articles", icon: Globe    },
  { id: "library",  label: "Library",  icon: BookOpen },
  { id: "schedule", label: "Schedule", icon: Clock    },
  { id: "pet",      label: "Pet",      icon: Heart    },
];

export default function Settings() {
  const [activeTab, setActiveTab] = useState<Tab>("import");
  const [showAddLang, setShowAddLang] = useState(false);
  const [addLangId, setAddLangId] = useState(AVAILABLE_LANGUAGES[0].id);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const { loadSettings, loaded, settings, updateSetting, getLanguageProfiles } = useSettingsStore();

  useEffect(() => {
    if (!loaded) loadSettings();
  }, [loaded, loadSettings]);

  const profiles = getLanguageProfiles();

  const handleAddLanguage = async () => {
    const template = AVAILABLE_LANGUAGES.find((l) => l.id === addLangId);
    if (!template) return;
    if (profiles.some((p) => p.id === addLangId)) {
      setShowAddLang(false);
      await updateSetting("active_language", addLangId);
      return;
    }

    // Seed defaults for the new language
    const defs = LANG_DEFAULTS[addLangId] ?? { source: template.label, translate: "English" };
    await Promise.all([
      invoke("set_setting", { key: `${addLangId}_source_language`,        value: defs.source }),
      invoke("set_setting", { key: `${addLangId}_translate_language`,     value: defs.translate }),
      invoke("set_setting", { key: `${addLangId}_max_vocab_count`,        value: "20" }),
      invoke("set_setting", { key: `${addLangId}_min_vocab_per_article`,  value: "3" }),
      invoke("set_setting", { key: `${addLangId}_max_articles_per_day`,   value: "5" }),
      invoke("set_setting", { key: `${addLangId}_news_url`,               value: "" }),
      invoke("set_setting", { key: `${addLangId}_practice_article_url`,   value: "" }),
      invoke("set_setting", { key: `${addLangId}_practice_mode`,          value: "by_article" }),
    ]);

    const newProfiles = [...profiles, template];
    await updateSetting("user_languages", JSON.stringify(newProfiles));
    await updateSetting("active_language", addLangId);
    await loadSettings();
    setShowAddLang(false);
  };

  const handleDeleteLanguage = async (id: string) => {
    await invoke("delete_language", { lang: id });
    const newProfiles = profiles.filter((p) => p.id !== id);
    await updateSetting("user_languages", JSON.stringify(newProfiles));

    // Switch to first remaining language if we deleted the active one
    if (settings.active_language === id && newProfiles.length > 0) {
      await updateSetting("active_language", newProfiles[0].id);
    }
    await loadSettings();
    setConfirmDelete(null);
  };

  // Options for add-language picker: exclude already-added ones
  const addableLanguages = AVAILABLE_LANGUAGES.filter(
    (l) => !profiles.some((p) => p.id === l.id)
  );

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar */}
      <nav className="w-36 bg-white border-r border-gray-200 flex flex-col pt-4 gap-1 px-2 shrink-0">
        <div className="px-2 mb-2">
          <h1 className="text-base font-bold text-gray-800">Tutor Pet</h1>
          <p className="text-xs text-gray-400">Settings</p>
        </div>

        {/* Language profiles */}
        <div className="px-1 mb-1 space-y-1">
          {profiles.map((profile) => (
            <div key={profile.id} className="relative group flex items-center">
              <button
                onClick={() => updateSetting("active_language", profile.id)}
                title={profile.label}
                className={`flex-1 flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors
                  ${settings.active_language === profile.id
                    ? "pill-active"
                    : "text-gray-600 hover:bg-gray-100"
                  }`}
              >
                <span>{profile.flag}</span>
                <span className="truncate">{profile.label}</span>
              </button>
              {profiles.length > 1 && (
                <button
                  onClick={() => setConfirmDelete(profile.id)}
                  title={`Remove ${profile.label}`}
                  className="absolute right-1 opacity-0 group-hover:opacity-100 transition-opacity
                    w-4 h-4 flex items-center justify-center rounded text-gray-400 hover:text-red-500 hover:bg-red-50"
                >
                  <X size={10} />
                </button>
              )}
            </div>
          ))}

          {/* Add language button */}
          {addableLanguages.length > 0 && !showAddLang && (
            <button
              onClick={() => {
                setAddLangId(addableLanguages[0].id);
                setShowAddLang(true);
              }}
              className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-gray-400
                hover-accent-text hover-accent-bg transition-colors"
            >
              <Plus size={12} />
              <span>Add language</span>
            </button>
          )}

          {/* Add language picker */}
          {showAddLang && (
            <div className="space-y-1 pt-1">
              <select
                value={addLangId}
                onChange={(e) => setAddLangId(e.target.value)}
                className="select-modern w-full text-xs"
              >
                {addableLanguages.map((l) => (
                  <option key={l.id} value={l.id}>{l.flag} {l.label}</option>
                ))}
              </select>
              <div className="flex gap-1">
                <button
                  onClick={handleAddLanguage}
                  className="flex-1 py-1 rounded btn-accent text-xs font-medium transition-colors"
                >
                  Add
                </button>
                <button
                  onClick={() => setShowAddLang(false)}
                  className="flex-1 py-1 rounded bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-gray-100 my-1" />

        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors text-left
              ${activeTab === tab.id
                ? "tab-active"
                : "text-gray-600 hover:bg-gray-100"
              }`}
          >
            <tab.icon size={16} strokeWidth={1.75} />
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {/* Content */}
      <main className="flex-1 p-6 overflow-y-auto">
        {activeTab === "import"   && <ImportForm />}
        {activeTab === "articles" && <ArticleGroups />}
        {activeTab === "schedule" && <IntervalPicker />}
        {activeTab === "pet"      && <PetPicker />}
        {activeTab === "library"  && <VocabLibrary />}
      </main>

      {/* Delete confirmation overlay */}
      {confirmDelete && (() => {
        const profile = profiles.find((p) => p.id === confirmDelete);
        return (
          <div className="absolute inset-0 bg-black/30 flex items-center justify-center z-50">
            <div className="bg-white rounded-2xl shadow-2xl p-6 mx-4 space-y-4 max-w-xs w-full">
              <h2 className="text-sm font-semibold text-gray-800">
                Delete {profile?.flag} {profile?.label}?
              </h2>
              <p className="text-xs text-gray-500">
                This will permanently delete all vocabulary items for <strong>{profile?.label}</strong> and reset its settings. This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => handleDeleteLanguage(confirmDelete)}
                  className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white text-sm font-medium transition-colors"
                >
                  Delete
                </button>
                <button
                  onClick={() => setConfirmDelete(null)}
                  className="flex-1 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
