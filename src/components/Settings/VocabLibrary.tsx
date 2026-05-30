import { useEffect, useDeferredValue, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { VocabItem, VocabStats } from "../../types";
import { useSettingsStore } from "../../store/settingsStore";

const REVIEW_OPTIONS = [
  { label: "Any reviews", min: 0 },
  { label: "≥ 1 review",  min: 1 },
  { label: "≥ 3 reviews", min: 3 },
  { label: "≥ 5 reviews", min: 5 },
  { label: "≥ 10 reviews", min: 10 },
];

type DateFilter = "all" | "today" | "this_week" | "older_2w";

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function matchesDateFilter(createdAt: string, dateFilter: DateFilter): boolean {
  if (dateFilter === "all") return true;
  const t = new Date(createdAt).getTime();
  const todayStart = startOfDay(new Date());
  if (dateFilter === "today") return t >= todayStart;
  if (dateFilter === "this_week") return t >= todayStart - 6 * 24 * 60 * 60 * 1000;
  // older_2w: created more than 14 days ago — useful for cleaning up stale items
  return t < todayStart - 14 * 24 * 60 * 60 * 1000;
}

const RENDER_CAP = 200;

export default function VocabLibrary() {
  const [items, setItems] = useState<VocabItem[]>([]);
  const [stats, setStats] = useState<VocabStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [reviewMin, setReviewMin] = useState(0);
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const { settings } = useSettingsStore();

  // Defer filter so the input stays instant; list re-renders at low priority
  const deferredFilter = useDeferredValue(filter);
  const deferredReviewMin = useDeferredValue(reviewMin);
  const deferredDateFilter = useDeferredValue(dateFilter);
  const isStale = filter !== deferredFilter || reviewMin !== deferredReviewMin || dateFilter !== deferredDateFilter;

  const load = async () => {
    setLoading(true);
    const [all, s] = await Promise.all([
      invoke<VocabItem[]>("get_all_vocab"),
      invoke<VocabStats>("get_vocab_stats"),
    ]);
    setItems(all);
    setStats(s);
    setSelected(new Set());
    setLoading(false);
  };

  // Re-fetch whenever the active language changes
  useEffect(() => { load(); }, [settings.active_language]);

  // Clear selection whenever filters change
  useEffect(() => { setSelected(new Set()); }, [filter, reviewMin, dateFilter]);

  const filtered = useMemo(() => {
    const q = deferredFilter.trim().toLowerCase();
    return items.filter((i) => {
      if (i.review_count < deferredReviewMin) return false;
      if (!matchesDateFilter(i.created_at, deferredDateFilter)) return false;
      if (!q) return true;
      return (
        i.word.toLowerCase().includes(q) ||
        (i.reading ?? "").toLowerCase().includes(q) ||
        (i.title ?? "").toLowerCase().includes(q)
      );
    });
  }, [items, deferredFilter, deferredReviewMin, deferredDateFilter]);

  const displayed = filtered.length > RENDER_CAP ? filtered.slice(0, RENDER_CAP) : filtered;

  const allDisplayedSelected =
    displayed.length > 0 && displayed.every((i) => selected.has(i.id));

  const toggleAll = () => {
    if (allDisplayedSelected) {
      setSelected((prev) => {
        const next = new Set(prev);
        displayed.forEach((i) => next.delete(i.id));
        return next;
      });
    } else {
      setSelected((prev) => {
        const next = new Set(prev);
        displayed.forEach((i) => next.add(i.id));
        return next;
      });
    }
  };

  const toggleOne = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleDelete = async (id: number) => {
    await invoke("delete_vocab", { id });
    setItems((prev) => prev.filter((i) => i.id !== id));
    setSelected((prev) => { const n = new Set(prev); n.delete(id); return n; });
    setStats((s) => s ? { ...s, total: s.total - 1 } : s);
  };

  const handleDeleteSelected = async () => {
    if (selected.size === 0) return;
    setDeleting(true);
    const ids = [...selected];
    await Promise.all(ids.map((id) => invoke("delete_vocab", { id })));
    setItems((prev) => prev.filter((i) => !selected.has(i.id)));
    setStats((s) => s ? { ...s, total: s.total - ids.length } : s);
    setSelected(new Set());
    setDeleting(false);
  };

  const isFiltered = filter.trim() !== "" || reviewMin !== 0 || dateFilter !== "all";

  if (loading) return <div className="text-sm text-gray-400 py-4">Loading…</div>;

  return (
    <div className="space-y-3">
      {stats && (
        <div className="flex gap-4 text-sm">
          <span className="text-gray-500">Total: <strong>{stats.total}</strong></span>
          <span className="text-teal-600">Today: <strong>{stats.reviewed_today}</strong></span>
          <span className="text-amber-500">Pending: <strong>{stats.pending}</strong></span>
        </div>
      )}

      {/* Date filter */}
      <div className="flex gap-1">
        {(["all", "today", "this_week", "older_2w"] as DateFilter[]).map((d) => (
          <button
            key={d}
            onClick={() => setDateFilter(d)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              dateFilter === d
                ? "pill-active"
                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
            }`}
          >
            {d === "all" ? "All" : d === "today" ? "Today" : d === "this_week" ? "This week" : "Before 2 weeks"}
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by word, reading, or title…"
          className="flex-1 px-3 py-1.5 rounded-lg border border-gray-300 text-sm outline-none focus-accent"
        />
        <select
          value={reviewMin}
          onChange={(e) => setReviewMin(Number(e.target.value))}
          className="select-modern text-sm text-gray-600 shrink-0"
        >
          {REVIEW_OPTIONS.map((o) => (
            <option key={o.min} value={o.min}>{o.label}</option>
          ))}
        </select>
        {selected.size > 0 && (
          <button
            onClick={handleDeleteSelected}
            disabled={deleting}
            className="px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-600 text-white text-sm font-medium transition-colors disabled:opacity-60 shrink-0"
          >
            {deleting ? "Deleting…" : `Delete (${selected.size})`}
          </button>
        )}
      </div>

      <div
        className={`overflow-y-auto max-h-64 rounded-lg border border-gray-200 transition-opacity duration-150 ${isStale ? "opacity-60" : ""}`}
      >
        {displayed.length === 0 ? (
          <div className="py-8 text-center text-gray-400 text-sm">
            {items.length === 0 ? "No vocabulary yet. Import a JSON or CSV file." : "No matches."}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 sticky top-0">
              <tr>
                <th className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={allDisplayedSelected}
                    onChange={toggleAll}
                    className="accent-checkbox"
                  />
                </th>
                <th className="text-left px-3 py-2 text-xs font-medium text-gray-500">Word</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-gray-500">Reading</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-gray-500 hidden sm:table-cell">Sentence</th>
                <th className="text-left px-3 py-2 text-xs font-medium text-gray-500">Reviews</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {displayed.map((item) => (
                <tr
                  key={item.id}
                  className={`border-t border-gray-100 hover:bg-gray-50 ${selected.has(item.id) ? "accent-soft-bg" : ""}`}
                >
                  <td className="px-3 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={selected.has(item.id)}
                      onChange={() => toggleOne(item.id)}
                      className="accent-checkbox"
                    />
                  </td>
                  <td className={`px-3 py-2 ${item.language === "japanese" ? "font-jp" : ""} font-semibold text-gray-800`}>{item.word}</td>
                  <td className="px-3 py-2 text-gray-500 text-xs">{item.reading ?? "—"}</td>
                  <td className="px-3 py-2 text-gray-600 text-xs hidden sm:table-cell max-w-xs truncate">
                    {item.example_sentence}
                  </td>
                  <td className="px-3 py-2 text-gray-500 text-center">{item.review_count}</td>
                  <td className="px-3 py-2">
                    <button
                      onClick={() => handleDelete(item.id)}
                      className="text-red-400 hover:text-red-600 transition-colors text-xs"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="text-xs text-gray-400">
        {isFiltered
          ? `Showing ${Math.min(displayed.length, filtered.length)} of ${items.length} words`
          : filtered.length > RENDER_CAP
          ? `Showing first ${RENDER_CAP} of ${items.length} words — use filter to narrow down`
          : null}
      </p>
    </div>
  );
}
