"use client";

import { useEffect, useState } from "react";
import type { QuickGrammarPoint } from "@/features/parser/useQuickActions";

// Per-line grammar detection, cached by language + text. LineGrammar shows
// the points for every line automatically; cues repeat and the transcript
// re-renders, so the cache keeps it to one request per distinct line.
const cache = new Map<string, Promise<QuickGrammarPoint[]>>();
// Finished results, readable synchronously: a prefetched line shows its
// chips on the first frame instead of blinking out and back in.
const done = new Map<string, QuickGrammarPoint[]>();
const MAX_CACHE = 300;

export function fetchLineGrammar(text: string, lang: string): Promise<QuickGrammarPoint[]> {
  const key = `${lang}:${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const found: Promise<QuickGrammarPoint[]> = fetch("/e-api/v1/grammar-patterns", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, maxResults: 5 }),
  })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((data) => (Array.isArray(data?.patterns) ? (data.patterns as QuickGrammarPoint[]) : []));
  const req = found
    .then((points) => {
      if (done.size >= MAX_CACHE) done.delete(done.keys().next().value as string);
      done.set(key, points);
      return points;
    });
  // Failures are not cached - the next line change (or a tap) retries.
  req.catch(() => cache.delete(key));
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
  cache.set(key, req);
  return req;
}

/** Warm the cache for upcoming lines (fire-and-forget). */
export function prefetchLineGrammar(texts: string[], lang: string) {
  for (const t of texts) if (t.trim()) fetchLineGrammar(t, lang).catch(() => {});
}

/** Grammar points detected in `text` (null while unknown or unreachable). */
export function useLineGrammar(text: string, lang: string, enabled = true): QuickGrammarPoint[] | null {
  const key = `${lang}:${text}`;
  // Results are tagged with their line, so a new line never shows the
  // previous line's chips - it shows its own cached ones, or none yet.
  const [state, setState] = useState<{ key: string; points: QuickGrammarPoint[] } | null>(null);
  useEffect(() => {
    if (!enabled || !text.trim()) return;
    let cancelled = false;
    fetchLineGrammar(text, lang)
      .then((points) => { if (!cancelled) setState({ key, points }); })
      .catch(() => { /* detection service unreachable - no chips */ });
    return () => { cancelled = true; };
  }, [key, text, lang, enabled]);
  if (!enabled || !text.trim()) return null;
  return state?.key === key ? state.points : done.get(key) ?? null;
}
