import { invoke } from "@tauri-apps/api/core";
import { useSettingsStore } from "../../store/settingsStore";

type Mode = "timed" | "nonstop";

const MODES: { value: Mode; label: string; desc: string }[] = [
  { value: "timed", label: "Timed", desc: "Cards pop up on a fixed interval" },
  { value: "nonstop", label: "Nonstop", desc: "Next card appears shortly after each correct answer" },
];

// Session duration options (minutes)
const SESSION_OPTS = [
  { label: "30m", value: 30 },
  { label: "1h",  value: 60 },
  { label: "1.5h", value: 90 },
  { label: "2h",  value: 120 },
  { label: "3h",  value: 180 },
  { label: "4h",  value: 240 },
];

// Card interval / nonstop delay options (seconds) — shared between modes
const INTERVAL_OPTS = [
  { label: "0.1s", value: 0.1 },
  { label: "1m",   value: 60 },
  { label: "5m",   value: 300 },
  { label: "10m",  value: 600 },
  { label: "15m",  value: 900 },
  { label: "30m",  value: 1800 },
  { label: "1h",   value: 3600 },
];

const NONSTOP_OPTS = INTERVAL_OPTS;

export default function IntervalPicker() {
  const { settings, updateSetting } = useSettingsStore();
  // Treat "pause" as a state owned by the VocabCard ✕ button — the picker still
  // shows the underlying mode so changes don't get lost while paused.
  const storedMode = settings.interval_mode;
  const mode: Mode = storedMode === "nonstop" ? "nonstop" : "timed";
  const sessionMins = parseInt(settings.timed_session_mins, 10) || 60;
  const intervalSecs = parseFloat(settings.timed_interval_secs) || 300;
  const nonstopDelay = parseFloat(settings.nonstop_delay_secs) || 1;

  // Param change that affects the running countdown — apply it immediately
  // unless the system is paused.
  const updateInterval = async (key: keyof typeof settings, value: string) => {
    await updateSetting(key, value);
    if (settings.interval_mode !== "pause") {
      await invoke("reset_countdown");
    }
  };

  const setMode = async (next: Mode) => {
    await updateSetting("interval_mode", next);
    // If user picks a mode while system is running, recompute the countdown so
    // the new mode's interval applies immediately.
    if (storedMode !== "pause") {
      await invoke("reset_countdown");
    }
  };

  return (
    <div className="space-y-4">
      {/* Mode selector */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-gray-700">Mode</h3>
        <div className="flex gap-2">
          {MODES.map((m) => (
            <button
              key={m.value}
              onClick={() => setMode(m.value)}
              title={m.desc}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all border
                ${mode === m.value
                  ? "pill-active border-transparent shadow-sm"
                  : "bg-white text-gray-600 border-gray-200 hover:[border-color:var(--accent-border)] hover:[color:var(--accent-text)]"
                }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        {storedMode === "pause" && (
          <p className="text-[11px] text-gray-400 italic">
            Paused. Click the tray icon → “Show Card” to resume.
          </p>
        )}
      </div>

      {/* Timed: session duration + interval */}
      {mode === "timed" && (
        <div className="space-y-4">
          {/* Session duration */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-gray-700">Study duration</h3>
            <div className="flex flex-wrap gap-2">
              {SESSION_OPTS.map(({ label, value }) => (
                <button
                  key={value}
                  onClick={() => updateSetting("timed_session_mins", String(value))}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border
                    ${sessionMins === value
                      ? "pill-active border-transparent shadow-sm"
                      : "bg-white text-gray-600 border-gray-200 hover:[border-color:var(--accent-border)] hover:[color:var(--accent-text)]"
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Card interval */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-gray-700">Card interval</h3>
            <div className="flex flex-wrap gap-2">
              {INTERVAL_OPTS.map(({ label, value }) => (
                <button
                  key={value}
                  onClick={() => updateInterval("timed_interval_secs", String(value))}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border
                    ${intervalSecs === value
                      ? "pill-active border-transparent shadow-sm"
                      : "bg-white text-gray-600 border-gray-200 hover:[border-color:var(--accent-border)] hover:[color:var(--accent-text)]"
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Nonstop: delay between cards */}
      {mode === "nonstop" && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-700">Delay between cards</h3>
          <p className="text-xs text-gray-500">
            Wait <strong>{NONSTOP_OPTS.find(o => o.value === nonstopDelay)?.label ?? `${nonstopDelay}s`}</strong> after
            a correct answer before the next card appears.
          </p>
          <div className="flex flex-wrap gap-2">
            {NONSTOP_OPTS.map(({ label, value }) => (
              <button
                key={value}
                onClick={() => updateInterval("nonstop_delay_secs", String(value))}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all border
                  ${nonstopDelay === value
                    ? "pill-active border-transparent shadow-sm"
                    : "bg-white text-gray-600 border-gray-200 hover:[border-color:var(--accent-border)] hover:[color:var(--accent-text)]"
                  }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
