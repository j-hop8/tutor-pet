import { useState, useRef, useEffect } from "react";

interface Props {
  word: string;
  language: string;
  onDismiss: () => void;
  onCorrect?: () => void;
}

type MatchState = "idle" | "correct" | "wrong";

export default function TypingInput({ word, language, onDismiss, onCorrect }: Props) {
  const [value, setValue] = useState("");
  const [match, setMatch] = useState<MatchState>("idle");
  const inputRef = useRef<HTMLInputElement>(null);
  const composingRef = useRef(false);
  const correctFiredRef = useRef(false);

  const isJapanese = language === "japanese";
  const fontClass = isJapanese ? "font-jp" : "";

  const isCorrect = (input: string) =>
    isJapanese
      ? input === word
      : input.toLowerCase() === word.toLowerCase();

  const isPrefix = (input: string) =>
    isJapanese
      ? word.startsWith(input)
      : word.toLowerCase().startsWith(input.toLowerCase());

  // Auto-focus when card appears
  useEffect(() => {
    setValue("");
    setMatch("idle");
    correctFiredRef.current = false;
    setTimeout(() => inputRef.current?.focus(), 80);
  }, [word]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setValue(v);

    // Don't evaluate match during IME composition (e.g. Japanese romaji → kana)
    if (composingRef.current) return;

    if (isCorrect(v)) {
      setMatch("correct");
      if (!correctFiredRef.current) {
        correctFiredRef.current = true;
        setTimeout(onCorrect ?? onDismiss, 500);
      }
    } else if (isPrefix(v)) {
      setMatch("idle");
    } else {
      setMatch("wrong");
    }
  };

  const handleCompositionStart = () => { composingRef.current = true; };
  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    composingRef.current = false;
    // Re-evaluate after composition commits
    const v = e.currentTarget.value;
    if (isCorrect(v)) {
      setMatch("correct");
      if (!correctFiredRef.current) {
        correctFiredRef.current = true;
        setTimeout(onCorrect ?? onDismiss, 500);
      }
    } else if (isPrefix(v)) {
      setMatch("idle");
    } else {
      setMatch("wrong");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { onDismiss(); return; }
    if (e.key === "Enter") {
      e.preventDefault();
      if (match === "correct" && !correctFiredRef.current) {
        correctFiredRef.current = true;
        (onCorrect ?? onDismiss)();
      }
    }
  };

  const borderColor =
    match === "correct"
      ? "border-green-400 bg-green-50"
      : match === "wrong"
      ? "border-red-400 bg-red-50"
      : "border-gray-300 bg-white focus-accent-within";

  return (
    <div className="flex items-center gap-2 flex-1">
      <input
        ref={inputRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        placeholder="Type the word…"
        className={`flex-1 px-3 py-1.5 rounded-lg border text-sm ${fontClass} outline-none transition-colors ${borderColor}`}
      />
      <button
        type="button"
        onClick={onDismiss}
        title="Dismiss (Esc)"
        className="px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-medium transition-colors active:scale-95"
      >
        ✓ Done
      </button>
    </div>
  );
}
