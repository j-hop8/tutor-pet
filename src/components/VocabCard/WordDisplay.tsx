interface Props {
  word: string;
  reading: string | null;
  translation: string;
  language: string;
}

type ReadingMode = "ruby" | "ipa" | "roman" | "none";

function readingMode(language: string): ReadingMode {
  if (language === "japanese" || language === "chinese_traditional") return "ruby";
  if (language === "korean") return "roman";
  if (["english", "french", "italian", "spanish", "german", "portuguese"].includes(language)) return "ipa";
  return "none";
}

export default function WordDisplay({ word, reading, translation, language }: Props) {
  const mode = readingMode(language);
  const fontClass = language === "japanese" || language === "chinese_traditional" ? "font-jp" : "";

  return (
    <div className="flex flex-col gap-0.5">
      {mode === "ruby" && reading ? (
        <ruby className={`text-4xl font-bold ${fontClass} text-gray-900 leading-tight`}>
          {word}
          <rt className="text-sm font-normal accent-text">{reading}</rt>
        </ruby>
      ) : (
        <span className={`text-4xl font-bold ${fontClass} text-gray-900 leading-tight`}>
          {word}
        </span>
      )}
      {(mode === "ipa" || mode === "roman") && reading && (
        <p className={`text-sm accent-text-muted leading-snug ${mode === "ipa" ? "font-mono" : ""}`}>
          {reading}
        </p>
      )}
      <p className="text-sm text-gray-500 italic leading-snug">{translation}</p>
    </div>
  );
}
