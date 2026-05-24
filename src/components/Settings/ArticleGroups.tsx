import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ArticleGroup } from "../../types";
import { useSettingsStore } from "../../store/settingsStore";

type DateFilter = "today" | "week" | "all";

function isToday(dateStr: string): boolean {
  const now = new Date();
  const localDate = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  return dateStr.slice(0, 10) === localDate;
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function ArticleGroups() {
  const [groups, setGroups] = useState<ArticleGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<DateFilter>("all");
  const { langSetting, updateLangSetting, settings } = useSettingsStore();

  const practiceMode = (langSetting("practice_mode") || "by_article") as "by_article" | "random";
  const isRandom = practiceMode === "random";

  const load = async () => {
    setLoading(true);
    const data = await invoke<ArticleGroup[]>("get_article_groups");
    setGroups(data);
    setLoading(false);
  };

  // Re-fetch whenever the active language changes
  useEffect(() => { load(); }, [settings.active_language]);

  const handleOpenUrl = (url: string) => {
    invoke("open_url", { url });
  };

  const handlePractice = (url: string) => {
    invoke("start_article_practice", { url });
  };

  const handleSetMode = async (mode: "by_article" | "random") => {
    await updateLangSetting("practice_mode", mode);
    if (mode === "random") {
      invoke("start_random_article_practice");
    } else {
      // Stop any active session when switching back to by-article
      invoke("stop_article_practice");
    }
  };

  const displayed = groups.filter((g) => {
    if (filter === "all") return true;
    if (filter === "today") return isToday(g.created_at);
    if (filter === "week") {
      const d = new Date(g.created_at);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 6);
      return d >= cutoff;
    }
    return true;
  });

  if (loading) {
    return <div className="text-sm text-gray-400 py-4">Loading…</div>;
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-700">Article Groups</h3>
        <div className="flex items-center gap-2">
          {/* Mode toggle */}
          <div className="flex items-center bg-gray-100 rounded-full p-0.5 gap-0.5">
            <button
              onClick={() => handleSetMode("by_article")}
              className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition-all ${
                !isRandom
                  ? "bg-white text-gray-800 shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              By Article
            </button>
            <button
              onClick={() => handleSetMode("random")}
              className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition-all ${
                isRandom
                  ? "pill-active shadow-sm"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              🎲 Random
            </button>
          </div>
          <button
            onClick={load}
            className="text-xs accent-text transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Random mode hint */}
      {isRandom && (
        <p className="text-xs accent-text accent-soft-bg rounded-lg px-3 py-2">
          Random mode — articles are picked automatically. Switch to <strong>By Article</strong> to choose one manually.
        </p>
      )}

      {/* Date filter */}
      <div className="flex gap-1">
        {(["all", "week", "today"] as DateFilter[]).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors
              ${filter === f
                ? "pill-active"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
          >
            {f === "all" ? "All" : f === "week" ? "This Week" : "Today"}
          </button>
        ))}
      </div>

      {/* Article list */}
      {displayed.length === 0 ? (
        <div className="py-8 text-center text-gray-400 text-sm">
          {groups.length === 0
            ? "No articles yet. Use the MCP tool scrape_article in Claude Code to add articles."
            : "No articles match this filter."}
        </div>
      ) : (
        <div className="space-y-2 overflow-y-auto max-h-80">
          {displayed.map((group, i) => {
            const isComplete = group.reviewed === group.total && group.total > 0;
            const pct = group.total > 0
              ? Math.round((group.reviewed / group.total) * 100)
              : 0;
            const today = isToday(group.created_at);

            return (
              <div
                key={i}
                className={`rounded-xl border p-3 space-y-2 transition-colors
                  ${isComplete
                    ? "border-green-200 bg-green-50"
                    : "border-gray-200 bg-white"
                  }`}
              >
                {/* Title row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-sm font-medium text-gray-800 truncate">
                        {group.title ?? "(untitled)"}
                      </p>
                      {today && (
                        <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-full badge-accent">
                          New
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[11px] text-gray-400">
                        {formatDate(group.created_at)}
                      </span>
                      {group.url && (
                        <span className="text-[11px] text-gray-400 truncate">
                          {group.url}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Practice button: only in by-article mode, only for unfinished articles */}
                    {!isRandom && !isComplete && group.url && (
                      <button
                        onClick={() => handlePractice(group.url!)}
                        className="px-3 py-1 rounded-lg text-xs font-medium btn-accent transition-colors"
                      >
                        Practice
                      </button>
                    )}
                    {isComplete && group.url && (
                      <button
                        onClick={() => handleOpenUrl(group.url!)}
                        className="px-3 py-1 rounded-lg text-xs font-medium
                          bg-green-500 hover:bg-green-600 text-white transition-colors"
                      >
                        Read Article
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div>
                  <div className="flex justify-between text-xs text-gray-500 mb-1">
                    <span>
                      {isComplete
                        ? "All words reviewed!"
                        : `${group.reviewed} / ${group.total} words reviewed`}
                    </span>
                    <span className="font-medium">{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500
                        ${isComplete ? "bg-green-500" : "accent-progress"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {groups.length > 0 && (
        <p className="text-xs text-gray-400">
          {displayed.length} of {groups.length} article{groups.length !== 1 ? "s" : ""}
        </p>
      )}
    </div>
  );
}
