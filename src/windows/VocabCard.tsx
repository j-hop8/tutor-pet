import { useEffect, useRef, useState } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { LogicalSize, PhysicalPosition } from "@tauri-apps/api/dpi";
import { useVocabCard } from "../hooks/useVocabCard";
import { useSettingsStore } from "../store/settingsStore";
import PetImage from "../components/VocabCard/PetImage";
import WordDisplay from "../components/VocabCard/WordDisplay";
import ExampleSentence from "../components/VocabCard/ExampleSentence";
import TypingInput from "../components/VocabCard/TypingInput";

const FOLDER_PREFIX = "folder:";

export default function VocabCard() {
  const { card, loading, fetchNext, markReviewed } = useVocabCard();
  const { settings, loadSettings, loaded, updateSetting } = useSettingsStore();
  const [resolvedPetPath, setResolvedPetPath] = useState(settings.pet_image_path);
  const rootRef = useRef<HTMLDivElement>(null);
  const lastLanguageRef = useRef<string>("");
  // Tracks whether we already tried auto-starting a random article (prevents infinite retry)
  const [randomAttempted, setRandomAttempted] = useState(false);
  const [showPauseDialog, setShowPauseDialog] = useState(false);

  const { langSetting } = useSettingsStore();
  const practiceUrl = langSetting("practice_article_url");
  const practiceMode = langSetting("practice_mode");
  const isPractice = !!practiceUrl && practiceMode !== "random";

  useEffect(() => {
    if (!loaded) loadSettings();
  }, [loaded, loadSettings]);

  // Re-fetch the card when the user switches to a different language
  useEffect(() => {
    if (!loaded) return;
    const lang = settings.active_language;
    if (lastLanguageRef.current === "") {
      lastLanguageRef.current = lang;
      return;
    }
    if (lastLanguageRef.current === lang) return;
    lastLanguageRef.current = lang;
    fetchNext();
  }, [settings.active_language, loaded, fetchNext]);

  // In random mode: when there's no card and no active practice, auto-start a random article.
  // Reset the attempt flag whenever a card appears so it can fire again later.
  useEffect(() => {
    if (card) { setRandomAttempted(false); return; }
    if (loading || isPractice || randomAttempted) return;
    if (langSetting("practice_mode") !== "random") return;
    setRandomAttempted(true);
    invoke<boolean>("start_random_article_practice").then((found) => {
      if (found) loadSettings(); // sync practice_article_url into the store
    });
  }, [loading, card, isPractice, randomAttempted, loadSettings, langSetting]);

  // When the Settings window switches languages, reload settings so this window's
  // store picks up the new active_language and the language-change effect fires fetchNext().
  useEffect(() => {
    const unlisten = listen("active-language-changed", () => {
      setRandomAttempted(false);
      loadSettings();
    });
    return () => { unlisten.then(fn => fn()); };
  }, [loadSettings]);

  // When the backend pushes a new card (e.g. practice started from the Settings window),
  // sync the settings store so isPractice reflects the new practice_article_url.
  useEffect(() => {
    const unlisten = listen("vocab-card-ready", () => { loadSettings(); });
    return () => { unlisten.then(fn => fn()); };
  }, [loadSettings]);

  // Sync settings changes made in the Settings window (separate webview, separate store).
  useEffect(() => {
    const unlisten = listen("settings-updated", () => { loadSettings(); });
    return () => { unlisten.then(fn => fn()); };
  }, [loadSettings]);

  // Persist window position after each drag
  useEffect(() => {
    const win = getCurrentWindow();
    let timer: ReturnType<typeof setTimeout>;
    const unlistenPromise = win.onMoved(({ payload: pos }) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        invoke("set_setting", { key: "window_pos_x", value: String(pos.x) });
        invoke("set_setting", { key: "window_pos_y", value: String(pos.y) });
      }, 300);
    });
    return () => {
      clearTimeout(timer);
      unlistenPromise.then((f) => f());
    };
  }, []);

  // Auto-resize window height to fit the card's natural content (plus shadow clearance).
  // Measure the card element itself, not the window/body, so the window height never
  // feeds back into the measurement (which would grow the window without bound).
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const win = getCurrentWindow();
    const SHADOW_CLEARANCE = 36;
    const resize = () => {
      const h = el.scrollHeight;
      if (h <= 0) return;
      win.outerPosition().then((pos) => {
        win.setSize(new LogicalSize(420, h + SHADOW_CLEARANCE)).then(() => {
          win.setPosition(new PhysicalPosition(pos.x, pos.y));
        });
      });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [card]);

  // Pick a random pet image from the folder each time the card changes
  useEffect(() => {
    const path = settings.pet_image_path;
    if (path.startsWith(FOLDER_PREFIX)) {
      const folder = path.slice(FOLDER_PREFIX.length);
      invoke<string | null>("get_random_pet_image", { folder }).then((p) => {
        if (p) setResolvedPetPath(p);
      });
    } else {
      setResolvedPetPath(path);
    }
  }, [card?.id, settings.pet_image_path]);

  const startDrag = (e: React.MouseEvent) => {
    if (e.button === 0) getCurrentWindow().startDragging();
  };

  const handleDismiss = async () => {
    if (card) await markReviewed(card.id);
    const next = await fetchNext();
    // A round just finished if there's no next card. The backend may have auto-started
    // a by_article session during fetchNext, so re-sync settings before deciding — then
    // keep the window visible to show the round-complete popup.
    if (!next) {
      await loadSettings();
      const url = langSetting("practice_article_url");
      if (!!url && langSetting("practice_mode") !== "random") return;
    }
    await invoke("reset_countdown");
    await invoke("hide_card_window");
  };

  // ✕ button: open the custom pause-confirmation dialog (the actual pause happens on confirm).
  const handleClose = () => setShowPauseDialog(true);

  const confirmPause = async () => {
    setShowPauseDialog(false);
    const current = settings.interval_mode;
    if (current && current !== "pause") {
      await updateSetting("previous_mode", current);
    }
    await updateSetting("interval_mode", "pause");
    await invoke("hide_card_window");
  };

  const petSrc =
    resolvedPetPath === "bundled" || resolvedPetPath === ""
      ? "/assets/pets/default_pet.png"
      : resolvedPetPath.startsWith("http") || resolvedPetPath.startsWith("data:")
      ? resolvedPetPath
      : convertFileSrc(resolvedPetPath);

  const clearPracticeLocally = () =>
    useSettingsStore.setState((s) => {
      const key = `${s.settings.active_language}_practice_article_url` as keyof typeof s.settings;
      return { settings: { ...s.settings, [key]: "" } };
    });

  // Stop practice and hide the card window
  const handleStopPractice = async () => {
    await invoke("stop_article_practice");
    clearPracticeLocally();
  };

  // Round done → drill same article again from scratch
  const handleAnotherRound = async () => {
    await invoke("restart_article_round");
    // vocab-card-ready event will update card state automatically
  };

  // Round done → randomly pick another article and keep drilling
  const handleRandomArticle = async () => {
    await invoke("start_random_article_practice");
    await loadSettings(); // sync new practice_article_url into the store
  };

  // Round done → open article URL, then exit practice
  const handleReadArticle = async () => {
    if (practiceUrl) await invoke("open_url", { url: practiceUrl });
    await handleStopPractice();
  };

  if (loading && !card) {
    return (
      <div className="flex items-center justify-center h-[320px] bg-white/90 rounded-2xl">
        <div className="animate-spin text-2xl">✦</div>
      </div>
    );
  }

  if (!card) {
    if (isPractice) {
      return (
        <div className="flex flex-col items-center justify-center bg-white/95 rounded-2xl gap-4 p-6">
          <span className="text-4xl">🎉</span>
          <div className="text-center">
            <p className="text-gray-700 font-semibold">Round complete!</p>
            <p className="text-sm text-gray-400 mt-0.5">All words reviewed once.</p>
          </div>
          <div className="flex flex-col gap-2 w-full">
            <button
              onClick={handleAnotherRound}
              className="w-full px-4 py-2 btn-accent rounded-lg text-sm font-medium transition-colors"
            >
              🔁 Another Round
            </button>
            <button
              onClick={handleReadArticle}
              className="w-full px-4 py-2 bg-green-500 text-white rounded-lg text-sm font-medium hover:bg-green-600 transition-colors"
            >
              📖 Read Article
            </button>
            <button
              onClick={handleRandomArticle}
              className="w-full px-4 py-2 bg-amber-100 text-amber-700 rounded-lg text-sm font-medium hover:bg-amber-200 transition-colors"
            >
              🎲 Try Another Article
            </button>
          </div>
        </div>
      );
    }
    // randomAttempted=true and still no card → no articles exist yet
    return (
      <div className="flex flex-col items-center justify-center bg-white/95 rounded-2xl gap-3 p-6">
        <span className="text-4xl">📭</span>
        <p className="text-gray-600 font-medium text-center">
          No articles yet.<br />
          <span className="text-sm text-gray-400">Use the MCP tool to scrape one.</span>
        </p>
        <button
          onClick={() => invoke("open_settings_window")}
          className="mt-2 px-4 py-2 btn-accent rounded-lg text-sm transition-colors"
        >
          Open Settings
        </button>
        <button
          onClick={handleClose}
          className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
        >
          Close
        </button>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative flex flex-col bg-white rounded-2xl shadow-2xl border border-gray-100 animate-fade-in">
      {/* Practice mode banner */}
      {isPractice && (
        <div className="flex items-center justify-between px-3 pt-2 pb-1 accent-soft-bg rounded-t-2xl border-b accent-soft-border shrink-0">
          <span className="text-[11px] font-medium accent-text truncate">
            Practicing: {card.title ?? practiceUrl}
          </span>
          <button
            onClick={handleStopPractice}
            className="text-[10px] accent-text-muted hover-accent-text transition-colors ml-2 shrink-0"
          >
            Stop
          </button>
        </div>
      )}

      {/* Title bar: drag area (left) + close button (right) */}
      <div className="flex items-center px-3 pt-2.5 pb-1 gap-2 select-none shrink-0">
        <div
          onMouseDown={startDrag}
          title="Drag to move"
          className="flex-1 flex justify-center items-center py-1 cursor-grab active:cursor-grabbing group"
        >
          <svg width="24" height="10" viewBox="0 0 24 10" fill="currentColor"
               className="text-gray-300 group-hover:text-gray-400 transition-colors"
               style={{ pointerEvents: "none" }}>
            <circle cx="3"  cy="2" r="1.5" />
            <circle cx="9"  cy="2" r="1.5" />
            <circle cx="15" cy="2" r="1.5" />
            <circle cx="21" cy="2" r="1.5" />
            <circle cx="3"  cy="8" r="1.5" />
            <circle cx="9"  cy="8" r="1.5" />
            <circle cx="15" cy="8" r="1.5" />
            <circle cx="21" cy="8" r="1.5" />
          </svg>
        </div>
        <button
          onClick={handleClose}
          title="Close (pause)"
          className="w-6 h-6 rounded-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-red-400 transition-colors text-xs font-bold leading-none shrink-0"
        >
          ✕
        </button>
      </div>

      {/* Content */}
      <div className="flex flex-col px-5 pb-6 gap-3">
        {/* Word + pet — same row, same height */}
        <div className="flex items-start justify-between gap-3">
          <WordDisplay word={card.word} reading={card.reading} translation={card.translation} language={card.language} />
          <PetImage petPath={resolvedPetPath} />
        </div>

        <div className="border-t border-gray-100" />

        {/* Sentence + translation */}
        <div>
          <ExampleSentence
            sentence={card.example_sentence}
            sentenceTranslation={card.sentence_translation}
          />
        </div>

        {/* Bottom row: source link + typing input */}
        <div className="flex items-center gap-2">
          {card.url && (
            <button
              onClick={() => invoke("open_url", { url: card.url! })}
              title={card.title ?? card.url}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium btn-accent shadow-sm active:scale-95 transition-all"
            >
              <span className="text-base">🔗</span>
              <span>Source</span>
            </button>
          )}
          <TypingInput
            key={card.id}
            word={card.word}
            language={card.language}
            onDismiss={handleDismiss}
            onCorrect={handleDismiss}
          />
        </div>

        {/* Source hint */}
        {card.title && (
          <p className="text-[10px] text-gray-300 text-right -mt-1">
            {card.title}
          </p>
        )}
      </div>

      {showPauseDialog && (
        <div className="absolute inset-0 z-50 flex items-center justify-center rounded-2xl bg-black/30 backdrop-blur-sm animate-fade-in">
          <div className="mx-4 w-full max-w-[320px] rounded-2xl bg-white shadow-2xl border border-gray-100 overflow-hidden">
            <div className="flex flex-col items-center px-5 pt-5 pb-4 gap-3">
              <img
                src={petSrc}
                alt="Tutor Pet"
                draggable={false}
                className="w-20 h-20 object-contain drop-shadow-md select-none"
              />
              <div className="text-center">
                <h2 className="text-sm font-semibold text-gray-800">Pause Tutor Pet?</h2>
                <p className="mt-1 text-xs text-gray-500 leading-snug">
                  The system will stop. To turn it back on, click the tray icon and select <span className="font-medium text-gray-600">Show Card</span>.
                </p>
              </div>
            </div>
            <div className="flex border-t border-gray-100">
              <button
                onClick={() => setShowPauseDialog(false)}
                className="flex-1 px-4 py-2.5 text-sm text-gray-600 hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <div className="w-px bg-gray-100" />
              <button
                onClick={confirmPause}
                className="flex-1 px-4 py-2.5 text-sm font-medium text-red-500 hover:bg-red-50 transition-colors"
              >
                Pause
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
