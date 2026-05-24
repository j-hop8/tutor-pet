import { useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";

export function useAudio(audioPath: string | null) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);

  const src = audioPath ? convertFileSrc(audioPath) : null;

  const play = () => {
    if (!src) return;
    if (!audioRef.current) {
      audioRef.current = new Audio(src);
      audioRef.current.onended = () => setPlaying(false);
    }
    audioRef.current.src = src;
    audioRef.current.currentTime = 0;
    audioRef.current.play().then(() => setPlaying(true)).catch(console.error);
  };

  const stop = () => {
    audioRef.current?.pause();
    setPlaying(false);
  };

  return { play, stop, playing, hasAudio: !!src };
}
