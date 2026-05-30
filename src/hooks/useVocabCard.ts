import { useState, useEffect, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { VocabItem } from "../types";

export function useVocabCard() {
  const [card, setCard] = useState<VocabItem | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchNext = useCallback(async (): Promise<VocabItem | null> => {
    try {
      setLoading(true);
      const next = await invoke<VocabItem | null>("get_next_card");
      setCard(next);
      return next;
    } catch (e) {
      console.error(e);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // Called when scheduler fires — card payload is already in the event
  useEffect(() => {
    const unlisten = listen<VocabItem>("vocab-card-ready", (event) => {
      setCard(event.payload);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);

  // Initial load
  useEffect(() => { fetchNext(); }, [fetchNext]);

  const markReviewed = useCallback(async (id: number) => {
    try {
      await invoke("mark_reviewed", { id });
    } catch (e) {
      console.error(e);
    }
  }, []);

  return { card, loading, fetchNext, markReviewed };
}
