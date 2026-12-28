"use client";

// Furigana context for the grammar quiz: converts Japanese text to ruby HTML
// via d-api, with an in-memory + localStorage cache, request deduplication,
// and a small concurrency cap (grid view mounts many exercises at once).

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { fetchFurigana as fetchFuriganaApi } from "@/utils/api";
import { sanitizeFurigana } from "@/utils/sanitizeFurigana";
import { FURIGANA_CACHE_KEY } from "./logic";

interface FuriganaContextType {
  showFurigana: boolean;
  setShowFurigana: (v: boolean) => void;
  furiganaCache: Record<string, string>;
  fetchFurigana: (text: string) => Promise<string>;
}

const FuriganaContext = createContext<FuriganaContextType>({
  showFurigana: true,
  setShowFurigana: () => {},
  furiganaCache: {},
  fetchFurigana: async (t) => t,
});

export const useFurigana = () => useContext(FuriganaContext);

const MAX_CONCURRENT_FURIGANA = 4;
const furiganaQueue: Array<() => void> = [];
let activeFuriganaRequests = 0;

function queueFurigana<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeFuriganaRequests++;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeFuriganaRequests--;
          furiganaQueue.shift()?.();
        });
    };
    if (activeFuriganaRequests < MAX_CONCURRENT_FURIGANA) run();
    else furiganaQueue.push(run);
  });
}

const FURIGANA_PREF_KEY = "grammarQuizFurigana";

export const FuriganaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [showFurigana, setShowFuriganaState] = useState(true);
  const [furiganaCache, setFuriganaCache] = useState<Record<string, string>>({});
  const cacheRef = useRef<Record<string, string>>({});
  const inflightRef = useRef<Map<string, Promise<string>>>(new Map());
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The toggle persists like the input/listening modes do.
  const setShowFurigana = useCallback((value: boolean) => {
    setShowFuriganaState(value);
    try {
      localStorage.setItem(FURIGANA_PREF_KEY, String(value));
    } catch {}
  }, []);

  // Hydrate the cache + preference from localStorage after mount
  useEffect(() => {
    try {
      const storedPref = localStorage.getItem(FURIGANA_PREF_KEY);
      if (storedPref !== null) setShowFuriganaState(storedPref === "true");
      const stored = JSON.parse(localStorage.getItem(FURIGANA_CACHE_KEY) || "{}");
      cacheRef.current = stored;
      setFuriganaCache(stored);
    } catch {}
  }, []);

  const persistCache = useCallback(() => {
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      try {
        const entries = Object.entries(cacheRef.current);
        const trimmed =
          entries.length > 800 ? Object.fromEntries(entries.slice(-800)) : cacheRef.current;
        localStorage.setItem(FURIGANA_CACHE_KEY, JSON.stringify(trimmed));
      } catch {}
    }, 1000);
  }, []);

  const fetchFurigana = useCallback(
    async (text: string): Promise<string> => {
      if (!text) return text;
      const cached = cacheRef.current[text];
      if (cached) return cached;
      const inflight = inflightRef.current.get(text);
      if (inflight) return inflight;
      const request = queueFurigana(() => fetchFuriganaApi(text))
        .then((html) => {
          inflightRef.current.delete(text);
          cacheRef.current = { ...cacheRef.current, [text]: html || text };
          setFuriganaCache(cacheRef.current);
          persistCache();
          return html || text;
        })
        .catch(() => {
          inflightRef.current.delete(text);
          return text;
        });
      inflightRef.current.set(text, request);
      return request;
    },
    [persistCache]
  );

  return (
    <FuriganaContext.Provider value={{ showFurigana, setShowFurigana, furiganaCache, fetchFurigana }}>
      {children}
    </FuriganaContext.Provider>
  );
};

// Renders text with optional ruby furigana from the shared cache.
export const FuriganaText: React.FC<{ text: string; className?: string }> = ({
  text,
  className = "",
}) => {
  const { showFurigana, furiganaCache, fetchFurigana } = useFurigana();
  const cached = furiganaCache[text];

  useEffect(() => {
    if (showFurigana && text && !cached) {
      fetchFurigana(text);
    }
  }, [showFurigana, text, cached, fetchFurigana]);

  if (!showFurigana || !cached || cached === text) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span
      className={`${className} furigana-text`}
      dangerouslySetInnerHTML={{ __html: sanitizeFurigana(cached) }}
    />
  );
};
