import { useState, useEffect } from "react";
import { useSettingsStore } from "../../store/settingsStore";

type Mode = "timed" | "nonstop" | "pause";

const MODES: { value: Mode; label: string; desc: string }[] = [
  { value: "timed", label: "Timed", desc: "Study session with a fixed end time" },
  { value: "nonstop", label: "Nonstop", desc: "Keep going after each correct answer" },
  { value: "pause", label: "Pause", desc: "Stop showing cards" },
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

// Card interval options within a session (seconds)
const INTERVAL_OPTS = [
  { label: "10s",  value: 10 },
  { label: "30s",  value: 30 },
  { label: "1m",   value: 60 },
  { label: "5m",   value: 300 },
  { label: "10m",  value: 600 },
  { label: "15m",  value: 900 },
  { label: "30m",  value: 1800 },
];

// Nonstop delay options (seconds)
const NONSTOP_OPTS = [
  { label: "1s",  value: 1 },
  { label: "3s",  value: 3 },
  { label: "10s", value: 10 },
  { label: "30s", value: 30 },
  { label: "1m",  value: 60 },
  { label: "5m",  value: 300 },
  { label: "10m", value: 600 },
  { label: "15m", value: 900 },
  { label: "30m", value: 1800 },
  { label: "1h",  value: 3600 },
];

function nowSecs() {
  return Math.floor(Date.now() / 1000);
}

function fmtRemaining(endAt: number): string {
  const secs = endAt - nowSecs();
  if (secs <= 0) return "Session ended";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m remaining`;
  if (m > 0) return `${m}m ${s}s remaining`;
  return `${s}s remaining`;
}

export default function IntervalPicker() {
  const { settings, updateSetting } = useSettingsStore();
  const mode = (settings.interval_mode ?? "timed") as Mode;
  const sessionMins = parseInt(settings.timed_session_mins, 10) || 60;
  const intervalSecs = parseInt(settings.timed_interval_secs, 10) || 300;
  const sessionEndAt = parseInt(settings.timed_session_end_at, 10) || 0;
  const nonstopDelay = parseInt(settings.nonstop_delay_secs, 10) || 3;

  const [, forceUpdate] = useState(0);
  const sessionActive = sessionEndAt > nowSecs();

  // Re-render every second to update the countdown display
  useEffect(() => {
    if (!sessionActive) return;
    const id = setInterval(() => forceUpdate((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [sessionActive, sessionEndAt]);

  const startSession = () => {
    const end = nowSecs() + sessionMins * 60;
    updateSetting("timed_session_end_at", String(end));
  };

  const stopSession = () => {
    updateSetting("timed_session_end_at", "0");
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
              onClick={() => updateSetting("interval_mode", m.value)}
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
      </div>

      {/* Timed: session duration + interval + start/stop */}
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
                  onClick={() => updateSetting("timed_interval_secs", String(value))}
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

          {/* Session status + start/stop */}
          <div className={`rounded-xl border p-3 flex items-center justify-between gap-3
            ${sessionActive ? "border-green-200 bg-green-50" : "border-gray-200 bg-gray-50"}`}
          >
            <div>
              {sessionActive ? (
                <>
                  <p className="text-xs font-semibold text-green-700">Session active</p>
                  <p className="text-xs text-green-600">{fmtRemaining(sessionEndAt)}</p>
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-gray-600">No active session</p>
                  <p className="text-xs text-gray-400">
                    Start a {SESSION_OPTS.find(o => o.value === sessionMins)?.label ?? `${sessionMins}m`} session
                    {" "}with cards every {INTERVAL_OPTS.find(o => o.value === intervalSecs)?.label ?? `${intervalSecs}s`}
                  </p>
                </>
              )}
            </div>
            {sessionActive ? (
              <button
                onClick={stopSession}
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-white border border-red-200 text-red-500 hover:bg-red-50 transition-colors"
              >
                Stop
              </button>
            ) : (
              <button
                onClick={startSession}
                className="px-3 py-1.5 rounded-lg text-sm font-medium btn-accent transition-colors shadow-sm"
              >
                Start
              </button>
            )}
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
                onClick={() => updateSetting("nonstop_delay_secs", String(value))}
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

      {/* Pause */}
      {mode === "pause" && (
        <p className="text-xs text-gray-400 italic">
          No new cards will appear while paused.
        </p>
      )}
    </div>
  );
}
