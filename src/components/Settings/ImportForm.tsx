import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { useSettingsStore } from "../../store/settingsStore";

const SOURCE_LANGUAGES = [
  { value: "auto",                    label: "Auto-detect" },
  { value: "Japanese",                label: "Japanese" },
  { value: "English",                 label: "English" },
  { value: "Korean",                  label: "Korean" },
  { value: "Chinese (Traditional)",   label: "Chinese (Traditional)" },
  { value: "Spanish",                 label: "Spanish" },
  { value: "French",                  label: "French" },
  { value: "German",                  label: "German" },
  { value: "Italian",                 label: "Italian" },
  { value: "Portuguese",              label: "Portuguese" },
  { value: "Russian",                 label: "Russian" },
  { value: "Arabic",                  label: "Arabic" },
];

const TARGET_LANGUAGES = [
  { value: "auto", label: "Auto (let Claude decide)" },
  { value: "English", label: "English" },
  { value: "Traditional Chinese", label: "Traditional Chinese" },
  { value: "Japanese", label: "Japanese" },
  { value: "Korean", label: "Korean" },
  { value: "Spanish", label: "Spanish" },
  { value: "French", label: "French" },
  { value: "German", label: "German" },
];

const AGENT_PROMPT =
  "Import new vocabulary from the news website into Tutor Pet. Use the MCP tools to discover articles, scrape each one, and extract vocabulary. Import up to the daily article quota reported by get_article_links — do NOT skip just because many words are already pending or unreviewed in the library.";

interface FileResult {
  name: string;
  count?: number;
  error?: string;
}

type SubTab = "web" | "manual";

function InstructionPanel({ onClose }: { onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(AGENT_PROMPT);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mt-3 rounded-xl border accent-soft-border accent-soft-bg p-4 space-y-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold accent-text uppercase tracking-wide">
          How to run in Claude Code
        </p>
        <button
          onClick={onClose}
          className="accent-text-muted hover-accent-text leading-none text-base"
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <p className="text-xs accent-text">
        Open <strong>Claude Code</strong> (terminal or desktop app) and paste this prompt:
      </p>

      <div className="relative rounded-lg border accent-soft-border bg-white">
        <pre className="text-[11px] text-gray-700 px-3 py-2 pr-16 whitespace-pre-wrap">
          {AGENT_PROMPT}
        </pre>
        <button
          onClick={copy}
          className="absolute top-1.5 right-2 px-2 py-0.5 rounded text-[10px] font-medium
            badge-accent hover:opacity-80 transition-colors"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>

      <div className="space-y-1">
        <p className="text-xs font-medium accent-text">What Claude will do:</p>
        <ol className="text-xs accent-text space-y-0.5 list-none">
          <li className="flex gap-2">
            <span className="accent-text-muted shrink-0">1.</span>
            <span>
              <code className="accent-soft-bg px-1 rounded">get_article_links</code>
              {" "}— discovers articles from your saved news URL
            </span>
          </li>
          <li className="flex gap-2">
            <span className="accent-text-muted shrink-0">2.</span>
            <span>
              <code className="accent-soft-bg px-1 rounded">scrape_article</code>
              {" "}— fetches the text of each new article
            </span>
          </li>
          <li className="flex gap-2">
            <span className="accent-text-muted shrink-0">3.</span>
            <span>
              <code className="accent-soft-bg px-1 rounded">insert_vocabulary</code>
              {" "}— extracts and saves words to your library
            </span>
          </li>
        </ol>
      </div>

      <p className="text-xs accent-text">
        Already-imported articles are skipped automatically. Claude uses your saved URL and vocab limit.
      </p>
    </div>
  );
}

function ExpireVocabSection() {
  const { langSetting, updateLangSetting } = useSettingsStore();
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);

  const enabled = langSetting("auto_expire_enabled") === "true";
  const months = Number(langSetting("auto_expire_months") || "6");

  const handleToggle = (v: boolean) => {
    updateLangSetting("auto_expire_enabled", v ? "true" : "false");
    setDeleted(null);
  };

  const handleMonths = (v: number) => {
    updateLangSetting("auto_expire_months", String(v));
    setDeleted(null);
    setConfirming(false);
  };

  const handleDeleteNow = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setDeleting(true);
    setDeleted(null);
    try {
      const count = await invoke<number>("delete_expired_vocab", { months });
      setDeleted(count);
    } catch (e) {
      console.error("delete_expired_vocab failed", e);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="border-t border-gray-100 pt-4 space-y-3">
      <p className="text-xs font-semibold text-gray-600">Expire Old Vocabulary</p>

      <div className="flex items-center justify-between gap-4">
        <label className="text-xs text-gray-600">
          Auto-delete vocab older than
        </label>
        <button
          role="switch"
          aria-checked={enabled}
          onClick={() => handleToggle(!enabled)}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent
            transition-colors focus:outline-none
            ${enabled ? "[background-color:var(--accent)]" : "bg-gray-300"}`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform
              ${enabled ? "translate-x-4" : "translate-x-0"}`}
          />
        </button>
      </div>

      <div className={`flex items-center gap-3 transition-opacity ${enabled ? "opacity-100" : "opacity-40 pointer-events-none"}`}>
        <input
          type="number"
          min={1}
          max={120}
          value={months}
          onChange={(e) => {
            const v = Math.max(1, Math.min(120, Number(e.target.value)));
            handleMonths(v);
          }}
          className="w-20 px-3 py-1.5 rounded-lg border border-gray-300 text-sm
            bg-white outline-none focus-accent"
        />
        <span className="text-xs text-gray-500">months ago</span>
      </div>

      <p className="text-xs text-gray-400">
        When on, vocab created more than {months} month{months !== 1 ? "s" : ""} ago is removed on next launch.
      </p>

      <div className="flex items-center gap-2">
        <button
          onClick={handleDeleteNow}
          disabled={deleting}
          className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50
            ${confirming
              ? "border-red-400 bg-red-500 text-white hover:bg-red-600"
              : "border-red-200 text-red-600 hover:bg-red-50"}`}
        >
          {deleting ? "Deleting…" : confirming ? "Confirm delete" : `Delete vocab older than ${months} month${months !== 1 ? "s" : ""} now`}
        </button>
        {confirming && (
          <button
            onClick={() => setConfirming(false)}
            className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-500 hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
        )}
      </div>

      {deleted !== null && (
        <p className={`text-xs ${deleted > 0 ? "text-green-600" : "text-gray-400"}`}>
          {deleted > 0 ? `Deleted ${deleted} item${deleted !== 1 ? "s" : ""}.` : "Nothing to delete."}
        </p>
      )}
    </div>
  );
}

function WebScrapeTab() {
  const [showInstructions, setShowInstructions] = useState(false);
  const { langSetting, updateLangSetting, getLanguageProfiles, settings } = useSettingsStore();

  const activeProfile = getLanguageProfiles().find((p) => p.id === settings.active_language);

  return (
    <div className="space-y-4">
      {/* Active language context */}
      {activeProfile && (
        <div className="flex items-center gap-1.5 text-xs accent-text accent-soft-bg rounded-lg px-3 py-1.5">
          <span>{activeProfile.flag}</span>
          <span>Settings for <strong>{activeProfile.label}</strong></span>
        </div>
      )}

      {/* News URL */}
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-gray-600">Default news website URL</label>
        <input
          type="url"
          placeholder="e.g. https://news.web.nhk.or.jp/"
          value={langSetting("news_url")}
          onChange={(e) => updateLangSetting("news_url", e.target.value)}
          className="w-full px-3 py-1.5 rounded-lg border border-gray-300 text-sm
            bg-white outline-none focus-accent"
        />
        <p className="text-xs text-gray-400">
          Claude uses this automatically — no need to type it each time.
        </p>
      </div>

      {/* Languages */}
      <div className="border-t border-gray-100 pt-4 space-y-3">
        <p className="text-xs font-semibold text-gray-600">Translation Languages</p>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-gray-600">Source language</label>
            <select
              value={langSetting("source_language") || "auto"}
              onChange={(e) => updateLangSetting("source_language", e.target.value)}
              className="select-modern w-full text-sm"
            >
              {SOURCE_LANGUAGES.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-gray-600">Target language</label>
            <select
              value={langSetting("translate_language") || "auto"}
              onChange={(e) => updateLangSetting("translate_language", e.target.value)}
              className="select-modern w-full text-sm"
            >
              {TARGET_LANGUAGES.map(({ value, label }) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Vocab & article limits */}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-gray-600">Vocabulary per article</label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={50}
              value={langSetting("min_vocab_per_article") || "3"}
              onChange={(e) => {
                const v = Math.max(1, Math.min(50, Number(e.target.value)));
                updateLangSetting("min_vocab_per_article", String(v));
              }}
              className="w-20 px-3 py-1.5 rounded-lg border border-gray-300 text-sm
                bg-white outline-none focus-accent"
            />
            <span className="text-xs text-gray-400">min</span>
            <span className="text-xs text-gray-300">—</span>
            <input
              type="number"
              min={1}
              max={50}
              value={langSetting("max_vocab_count") || "20"}
              onChange={(e) => {
                const v = Math.max(1, Math.min(50, Number(e.target.value)));
                updateLangSetting("max_vocab_count", String(v));
              }}
              className="w-20 px-3 py-1.5 rounded-lg border border-gray-300 text-sm
                bg-white outline-none focus-accent"
            />
            <span className="text-xs text-gray-400">max</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-gray-600">Max articles per day</label>
          <div className="flex items-center gap-3">
            <input
              type="number"
              min={1}
              max={100}
              value={langSetting("max_articles_per_day") || "5"}
              onChange={(e) => {
                const v = Math.max(1, Math.min(100, Number(e.target.value)));
                updateLangSetting("max_articles_per_day", String(v));
              }}
              className="w-20 px-3 py-1.5 rounded-lg border border-gray-300 text-sm
                bg-white outline-none focus-accent"
            />
            <span className="text-xs text-gray-400">Limit how many articles Claude imports per session.</span>
          </div>
        </div>
      </div>


      {/* How to use */}
      <div className="border-t border-gray-100 pt-3">
        <button
          onClick={() => setShowInstructions((v) => !v)}
          className="flex items-center gap-1.5 text-xs accent-text font-medium"
        >
          <span className="w-4 h-4 rounded-full border accent-soft-border inline-flex items-center
            justify-center text-[10px] font-bold leading-none">
            ?
          </span>
          How to use with AI agent
        </button>

        {showInstructions && (
          <InstructionPanel onClose={() => setShowInstructions(false)} />
        )}
      </div>

      <ExpireVocabSection />
    </div>
  );
}

const LANG_EXAMPLES: Record<string, Record<string, string | null>> = {
  japanese: {
    word: "経済",
    reading: "けいざい",
    example_sentence: "日本の経済は成長しています。",
    translation: "economy",
    sentence_translation: "Japan's economy is growing.",
    url: "https://www3.nhk.or.jp/news/...",
    title: "NHK Web News",
  },
  english: {
    word: "economy",
    reading: null,
    example_sentence: "The global economy showed signs of recovery.",
    translation: "経済",
    sentence_translation: "世界経済が回復の兆しを見せた。",
    url: "https://www.bbc.com/news/...",
    title: "BBC News",
  },
  korean: {
    word: "경제",
    reading: "gyeongje",
    example_sentence: "한국 경제가 성장하고 있습니다.",
    translation: "economy",
    sentence_translation: "The Korean economy is growing.",
    url: "https://news.naver.com/...",
    title: "Naver News",
  },
  chinese_simplified: {
    word: "经济",
    reading: "jīngjì",
    example_sentence: "中国经济持续增长。",
    translation: "economy",
    sentence_translation: "The Chinese economy continues to grow.",
    url: "https://www.xinhuanet.com/...",
    title: "Xinhua News",
  },
  chinese_traditional: {
    word: "經濟",
    reading: "jīng jì",
    example_sentence: "台灣的經濟持續成長。",
    translation: "economy",
    sentence_translation: "Taiwan's economy continues to grow.",
    url: "https://udn.com/...",
    title: "UDN News",
  },
  spanish: {
    word: "economía",
    reading: null,
    example_sentence: "La economía española ha crecido este año.",
    translation: "economy",
    sentence_translation: "The Spanish economy has grown this year.",
    url: "https://elpais.com/...",
    title: "El País",
  },
  french: {
    word: "économie",
    reading: null,
    example_sentence: "L'économie française est en pleine croissance.",
    translation: "economy",
    sentence_translation: "The French economy is growing strongly.",
    url: "https://lemonde.fr/...",
    title: "Le Monde",
  },
  german: {
    word: "Wirtschaft",
    reading: null,
    example_sentence: "Die deutsche Wirtschaft wächst stetig.",
    translation: "economy",
    sentence_translation: "The German economy is growing steadily.",
    url: "https://spiegel.de/...",
    title: "Der Spiegel",
  },
  italian: {
    word: "economia",
    reading: null,
    example_sentence: "L'economia italiana mostra segni di ripresa.",
    translation: "economy",
    sentence_translation: "The Italian economy is showing signs of recovery.",
    url: "https://corriere.it/...",
    title: "Corriere della Sera",
  },
  portuguese: {
    word: "economia",
    reading: null,
    example_sentence: "A economia brasileira está crescendo.",
    translation: "economy",
    sentence_translation: "The Brazilian economy is growing.",
    url: "https://folha.uol.com.br/...",
    title: "Folha de S.Paulo",
  },
};

function ManualImportTab() {
  const [results, setResults] = useState<FileResult[]>([]);
  const [loading, setLoading] = useState(false);
  const { getLanguageProfiles, settings } = useSettingsStore();

  const activeProfile = getLanguageProfiles().find((p) => p.id === settings.active_language);
  const exampleItem = LANG_EXAMPLES[settings.active_language] ?? LANG_EXAMPLES.japanese;
  // Filter out null reading for non-CJK languages
  const templateItem = Object.fromEntries(
    Object.entries(exampleItem).filter(([, v]) => v !== null)
  );
  const jsonTemplate = JSON.stringify([templateItem], null, 2);

  const handleBrowse = async () => {
    const paths = await open({
      multiple: true,
      filters: [{ name: "Vocab files", extensions: ["json", "csv"] }],
    });
    if (!paths || (paths as string[]).length === 0) return;

    const pathList = paths as string[];
    setLoading(true);
    setResults([]);

    const fileResults: FileResult[] = await Promise.all(
      pathList.map(async (path) => {
        const name = path.split("/").pop() ?? path;
        try {
          const count = await invoke<number>("import_vocab_json", { path });
          return { name, count };
        } catch (e) {
          return { name, error: String(e) };
        }
      })
    );

    setResults(fileResults);
    setLoading(false);
  };

  const totalImported = results.reduce((sum, r) => sum + (r.count ?? 0), 0);
  const hasErrors = results.some((r) => r.error);

  return (
    <div className="space-y-4">
      {/* Active language context */}
      {activeProfile && (
        <div className="flex items-center gap-1.5 text-xs accent-text accent-soft-bg rounded-lg px-3 py-1.5">
          <span>{activeProfile.flag}</span>
          <span>Importing into <strong>{activeProfile.label}</strong></span>
        </div>
      )}

      <div>
        <p className="text-xs text-gray-500 mb-3">
          Import one or more <code>.json</code> or <code>.csv</code> files.
          JSON: array of objects with <code>word</code>, <code>reading</code>,{" "}
          <code>example_sentence</code> (in source language), <code>translation</code>,{" "}
          <code>sentence_translation</code>, optional <code>url</code> and <code>title</code>.
          CSV columns: same order as JSON fields.
        </p>
        <button
          onClick={handleBrowse}
          disabled={loading}
          className="px-4 py-2 btn-accent rounded-lg text-sm font-medium transition-colors"
        >
          {loading ? "Importing…" : "Browse & Import…"}
        </button>
      </div>

      {results.length > 0 && (
        <div className={`rounded-lg border text-sm overflow-hidden
          ${hasErrors ? "border-red-200" : "border-green-200"}`}>
          {results.length > 1 && (
            <div className={`px-3 py-2 font-medium border-b
              ${hasErrors
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-green-50 border-green-200 text-green-700"}`}>
              {hasErrors
                ? `Imported ${totalImported} items (with errors)`
                : `✓ Imported ${totalImported} items from ${results.length} files`}
            </div>
          )}
          {results.map((r) => (
            <div
              key={r.name}
              className={`px-3 py-2 flex justify-between gap-2
                ${r.error ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}
            >
              <span className="truncate text-xs">{r.name}</span>
              <span className="text-xs shrink-0 font-medium">
                {r.error ? `Error: ${r.error}` : `+${r.count} items`}
              </span>
            </div>
          ))}
        </div>
      )}

      <div>
        <p className="text-xs font-medium text-gray-600 mb-1">JSON template:</p>
        <pre className="text-[11px] bg-gray-50 border border-gray-200 rounded-lg p-3 overflow-auto text-gray-700">
          {jsonTemplate}
        </pre>
      </div>
    </div>
  );
}

export default function ImportForm() {
  const [subTab, setSubTab] = useState<SubTab>("web");
  const { loaded, loadSettings } = useSettingsStore();

  if (!loaded) loadSettings();

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-gray-700 mb-3">Import Vocabulary</h3>

        {/* Sub-tab pills */}
        <div className="flex gap-1 p-1 bg-gray-100 rounded-lg w-fit">
          {(
            [
              { id: "web" as SubTab, label: "Web Scrape" },
              { id: "manual" as SubTab, label: "Manual Import" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors
                ${subTab === t.id
                  ? "bg-white text-gray-800 shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
                }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === "web"    && <WebScrapeTab />}
      {subTab === "manual" && <ManualImportTab />}
    </div>
  );
}
