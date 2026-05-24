import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import VocabCard from "./windows/VocabCard";
import Settings from "./windows/Settings";

const queryClient = new QueryClient();

export default function App() {
  const [windowLabel, setWindowLabel] = useState<string | null>(null);

  useEffect(() => {
    // getCurrentWindow() is synchronous in Tauri v2
    const w = getCurrentWindow();
    setWindowLabel(w.label);
  }, []);

  if (!windowLabel) return null;

  return (
    <QueryClientProvider client={queryClient}>
      {windowLabel === "card" && <VocabCard />}
      {windowLabel === "settings" && <Settings />}
    </QueryClientProvider>
  );
}
