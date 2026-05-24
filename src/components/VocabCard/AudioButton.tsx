import { useAudio } from "../../hooks/useAudio";

interface Props {
  audioPath: string | null;
}

export default function AudioButton({ audioPath }: Props) {
  const { play, playing, hasAudio } = useAudio(audioPath);

  if (!hasAudio) return null;

  return (
    <button
      onClick={play}
      disabled={playing}
      title="Play audio"
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all
        ${playing
          ? "accent-soft-bg accent-text-muted cursor-not-allowed"
          : "btn-accent shadow-sm active:scale-95"
        }`}
    >
      <span className="text-base">{playing ? "▶" : "🔊"}</span>
      <span>{playing ? "Playing…" : "Play"}</span>
    </button>
  );
}
