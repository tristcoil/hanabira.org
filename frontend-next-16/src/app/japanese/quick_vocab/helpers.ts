"use client";

import { useSyncExternalStore } from "react";

// Shared helpers for the quick_vocab page + Review mode.

// -----------------------------
// Audio: single shared element - prevents overlapping playback, swallows
// autoplay/404 rejections, and falls back to the canonical d-api vocabulary
// audio when the tanos audio path 404s.
//
// `fallback` comes from the caller's language config (d-api's Japanese
// vocabulary audio).
// -----------------------------
export type QvVoice = "google" | "microsoft" | "ritsu" | "sora";
export const QV_VOICES: { id: QvVoice; label: string; dir: string; credit?: string }[] = [
  { id: "google", label: "Google", dir: "tanos_gtts" },
  { id: "microsoft", label: "Microsoft", dir: "tanos_nanami" },
  { id: "ritsu", label: "Ritsu", dir: "tanos_ritsu", credit: "VOICEVOX:波音リツ" },
  { id: "sora", label: "Sora", dir: "tanos_sora", credit: "VOICEVOX:九州そら" },
];
const VOICE_KEY = "quickVocabVoice";
const voiceListeners = new Set<() => void>();
let currentVoice: QvVoice | null = null;
export function getQvVoice(): QvVoice {
  if (currentVoice) return currentVoice;
  let v: string | null = null;
  try { v = localStorage.getItem(VOICE_KEY); } catch {}
  currentVoice = QV_VOICES.some((x) => x.id === v) ? (v as QvVoice) : "google";
  return currentVoice;
}
export function setQvVoice(v: QvVoice) {
  currentVoice = v;
  try { localStorage.setItem(VOICE_KEY, v); } catch {}
  voiceListeners.forEach((l) => l());
}
export function useQvVoice(): QvVoice {
  return useSyncExternalStore(
    (cb) => { voiceListeners.add(cb); return () => { voiceListeners.delete(cb); }; },
    getQvVoice,
    () => "google" as QvVoice,
  );
}

// -----------------------------
// Audio: single shared element - prevents overlapping playback, swallows
// autoplay/404 rejections. Japanese vocabulary clips exist once per voice under
// /audio/<voice dir>/<level>/v_<word>.mp3; the card's own tanos path and then
// d-api are the fallbacks when a voiced clip is missing.
//
// `fallback` comes from the caller's language config (d-api's Japanese
// vocabulary audio).
// -----------------------------
let sharedAudio: HTMLAudioElement | null = null;
export function playWordAudio(src: string, word: string, fallback?: string) {
  if (typeof window === "undefined") return;
  if (!sharedAudio) sharedAudio = new Audio();
  const audio = sharedAudio;
  const fallbackUrl = fallback ?? `/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`;
  const chain: string[] = [];
  const dir = QV_VOICES.find((x) => x.id === getQvVoice())!.dir;
  if (src.startsWith("/audio/tanos/")) chain.push(src.replace("/audio/tanos/", `/audio/${dir}/`));
  if (src) chain.push(src);
  chain.push(fallbackUrl);
  const urls = chain.filter((u, i) => chain.indexOf(u) === i);
  let i = 0;
  audio.pause();
  audio.onerror = () => {
    // Walk down the chain; nothing left to try once the last one failed.
    if (++i >= urls.length) {
      audio.onerror = null;
      return;
    }
    audio.src = urls[i];
    audio.play().catch(() => {});
  };
  audio.src = urls[0];
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

// -----------------------------
// Word sizing: step the font size down for long words so they fit on one
// line where possible and never break mid-word illegally (pairs with
// line-break:strict).
// -----------------------------
const WORD_SIZE_LADDER = ["text-xl", "text-2xl", "text-3xl", "text-4xl", "text-5xl"];
export function wordSizeClass(base: string, wordLength: number, extraStepDown = 0) {
  let idx = WORD_SIZE_LADDER.indexOf(base);
  if (idx === -1) idx = 2;
  idx -= extraStepDown;
  if (wordLength >= 10) idx -= 2;
  else if (wordLength >= 7) idx -= 1;
  return WORD_SIZE_LADDER[Math.max(idx, 0)];
}

// -----------------------------
// Daily + lifetime counters (read by the dashboard Daily Goals widget and the
// page's stats badge).
// -----------------------------
// Both run inside the card's click handler: a storage error (full origin,
// blocked site data) must never abort the rest of the flip.
export function bumpGlobalClicks() {
  if (typeof window === "undefined") return;
  try {
    const stored = localStorage.getItem("globalTotalClicks");
    const next = stored ? parseInt(stored, 10) + 1 : 1;
    localStorage.setItem("globalTotalClicks", next.toString());
  } catch {
    /* counter not persisted this time */
  }
  window.dispatchEvent(new Event("globalClicksUpdated"));
  bumpDailyCounter("flips", 1);
}

export function bumpDailyCounter(kind: "flips" | "known", delta: number) {
  if (typeof window === "undefined") return;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const key = kind === "flips" ? `dailyFlipCount_${today}` : `dailyKnownCount_${today}`;
    const next = Math.max((parseInt(localStorage.getItem(key) || "0", 10) || 0) + delta, 0);
    localStorage.setItem(key, next.toString());
  } catch {
    /* counter not persisted this time */
  }
}

export function getDailyCounter(kind: "flips" | "known"): number {
  if (typeof window === "undefined") return 0;
  const today = new Date().toISOString().slice(0, 10);
  const key = kind === "flips" ? `dailyFlipCount_${today}` : `dailyKnownCount_${today}`;
  return parseInt(localStorage.getItem(key) || "0", 10) || 0;
}

// -----------------------------
// Pregenerated example-sentence bank (/e-api/v1/vocab-examples)
// - indexed by word across every set fetched this session. The LLM endpoint is only a fallback for uncovered words.
// -----------------------------
export interface BankExample {
  jp: string;
  en?: string;
  romaji?: string;
}

const exampleIndex = new Map<string, BankExample>();
const fetchedExampleSets = new Set<string>();

export async function loadExamplesForSet(p_tag: string, s_tag: string): Promise<void> {
  const key = `${p_tag}|${s_tag}`;
  if (fetchedExampleSets.has(key)) return;
  fetchedExampleSets.add(key);
  try {
    const res = await fetch(`/e-api/v1/vocab-examples?p_tag=${p_tag}&s_tag=${s_tag}`);
    if (!res.ok) return;
    const { examples } = await res.json();
    for (const e of examples || []) {
      if (e?.vocabulary_original && e?.example_jp) {
        exampleIndex.set(e.vocabulary_original, {
          jp: e.example_jp,
          en: e.example_en,
          romaji: e.example_romaji,
        });
      }
    }
  } catch {
    fetchedExampleSets.delete(key); // allow a retry next time
  }
}

export const getBankExample = (word: string): BankExample | undefined => exampleIndex.get(word);

// -----------------------------
// Level-wide word cache for search ("do I know 曖昧?"): batches are fetched
// lazily on first search within a level and reused afterwards.
// -----------------------------
export interface LevelWord {
  word: string;
  reading: string;
  english: string;
  sTag: number;
}

const levelWordsCache = new Map<string, Promise<LevelWord[]>>();

/**
 * `wordsUrl` comes from the active language config.
 */
export function loadLevelWords(
  p_tag: string,
  sets: number[],
  wordsUrl: (p_tag: string, s_tag: string | number) => string
): Promise<LevelWord[]> {
  const cached = levelWordsCache.get(p_tag);
  if (cached) return cached;
  const promise = Promise.all(
    sets.map((set) =>
      fetch(wordsUrl(p_tag, set))
        .then((r) => (r.ok ? r.json() : { words: [] }))
        .then(({ words }) =>
          ((words || []) as Array<{
            vocabulary_original: string;
            vocabulary_simplified: string;
            vocabulary_english: string;
          }>).map((w) => ({
            word: w.vocabulary_original,
            reading: w.vocabulary_simplified,
            english: w.vocabulary_english,
            sTag: set,
          }))
        )
        .catch(() => [] as LevelWord[])
    )
  ).then((batches) => {
    const seen = new Set<string>();
    return batches.flat().filter((w) => {
      if (!w.word || seen.has(w.word)) return false;
      seen.add(w.word);
      return true;
    });
  });
  levelWordsCache.set(p_tag, promise);
  return promise;
}

// -----------------------------
// Static word metadata (POS / frequency rank / pitch accent), generated by
// scripts/quick-vocab-meta/gen-meta.mjs into public/data/vocab-meta/.
// Missing files are fine - the features simply don't render.
// -----------------------------
export interface WordMeta {
  pos?: string;
  conj?: boolean;
  rank?: number;
  pitch?: string;
}

const metaCache = new Map<string, Map<string, WordMeta>>();
const metaFetched = new Set<string>();
const metaListeners = new Set<() => void>();

export function onMetaLoaded(listener: () => void): () => void {
  metaListeners.add(listener);
  return () => {
    metaListeners.delete(listener);
  };
}

export async function loadVocabMeta(level: string): Promise<void> {
  if (metaFetched.has(level)) return;
  metaFetched.add(level);
  try {
    const res = await fetch(`/data/vocab-meta/${level}.json`);
    if (!res.ok) return;
    const data = await res.json();
    metaCache.set(level, new Map<string, WordMeta>(Object.entries(data.words || {})));
    metaListeners.forEach((l) => l());
  } catch {
    metaFetched.delete(level); // allow a retry next time
  }
}

export function getWordMeta(level: string, word: string): WordMeta | undefined {
  return metaCache.get(level)?.get(word);
}

export function rankLabel(rank: number | undefined): string | null {
  if (!rank) return null;
  if (rank <= 1000) return "Top 1k";
  if (rank <= 2000) return "Top 2k";
  if (rank <= 5000) return "Top 5k";
  if (rank <= 10000) return "Top 10k";
  return null;
}

// -----------------------------
// Per-set unique sizes, recorded when a set is fetched - lets the chip row
// show accurate mastery (the Tanos data has duplicates, so set-count * 100
// overshoots).
// -----------------------------
const SET_SIZES_KEY = "qvSetSizes";

export function recordSetSize(p_tag: string, s_tag: string, size: number) {
  if (typeof window === "undefined") return;
  try {
    const sizes = JSON.parse(localStorage.getItem(SET_SIZES_KEY) || "{}");
    if (sizes[`${p_tag}|${s_tag}`] !== size) {
      sizes[`${p_tag}|${s_tag}`] = size;
      localStorage.setItem(SET_SIZES_KEY, JSON.stringify(sizes));
      // Notify the chip row: getSetSizes() is read via a memo that can't otherwise
      // see this write (it doesn't touch the vocab store's version).
      window.dispatchEvent(new Event("qvSetSizesUpdated"));
    }
  } catch {
    // Unreadable entry - start over. Storage may also be full or blocked, and
    // a throw here would surface as a failed set load in the caller.
    try {
      localStorage.setItem(SET_SIZES_KEY, JSON.stringify({ [`${p_tag}|${s_tag}`]: size }));
      window.dispatchEvent(new Event("qvSetSizesUpdated"));
    } catch {
      /* storage full/blocked - chip mastery % just stays unknown */
    }
  }
}

export function getSetSizes(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(SET_SIZES_KEY) || "{}");
  } catch {
    return {};
  }
}

// -----------------------------
// Furigana for example sentences (d-api). The service returns ruby HTML; we
// convert it to the bracket form the shared <Furi> component renders, so the
// modal never has to inject HTML.
// -----------------------------
const furiganaCache = new Map<string, string>();
const RUBY_HTML_RE =
  /<ruby>(.*?)<rp>\(<\/rp><rt>(.*?)<\/rt><rp>\)<\/rp><\/ruby>/g;

/** d-api ruby HTML → "漢字[かんじ]" bracket annotation. */
export function rubyHtmlToBrackets(html: string): string {
  return html.replace(RUBY_HTML_RE, (_m, base, reading) => `${base}[${reading}]`)
    // Anything the service left as markup (it shouldn't) must not reach the DOM
    .replace(/<[^>]*>/g, "");
}

/** Bracket-annotated reading for a Japanese sentence, or null when unavailable.
 *  Cached per sentence for the tab - the example bank hands back the same
 *  sentences repeatedly as the learner reopens cards. */
export async function fetchFurigana(text: string): Promise<string | null> {
  if (!text.trim()) return null;
  const cached = furiganaCache.get(text);
  if (cached !== undefined) return cached;
  try {
    const res = await fetch("/d-api/v1/convert/furigana", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data?.furigana !== "string") return null;
    const brackets = rubyHtmlToBrackets(data.furigana);
    furiganaCache.set(text, brackets);
    return brackets;
  } catch {
    return null; // dictionary service down - the sentence still renders plain
  }
}

/** Split bracket-annotated text around `word` so the example modal can accent
 *  the word being studied without stripping its reading.
 *
 *  A ruby unit is atomic: 以上[いじょう] can be highlighted for 以上, but a
 *  search for 上 alone cannot split it, so that occurrence stays unhighlighted
 *  rather than losing its reading. */
export function splitAnnotated(
  annotated: string,
  word: string
): Array<{ text: string; match: boolean }> {
  if (!word) return [{ text: annotated, match: false }];

  // Tokenise into atomic units, each with the base text it renders as. The
  // ruby base is the trailing kanji run before the bracket - the same rule
  // <Furi> applies, so what we split on is exactly what gets rendered. A
  // looser pattern swallows the preceding kana into the unit (は以上[いじょう])
  // and then nothing matches at all.
  const units: Array<{ raw: string; base: string }> = [];
  const unitRe = /([一-龯々]+)\[([^\]]+)\]|([\s\S])/g;
  for (const m of annotated.matchAll(unitRe)) {
    if (m[1] !== undefined) units.push({ raw: m[0], base: m[1] });
    else units.push({ raw: m[3], base: m[3] });
  }

  const out: Array<{ text: string; match: boolean }> = [];
  let buffer = "";
  let i = 0;
  while (i < units.length) {
    // Does `word` start here and end on a unit boundary?
    let consumed = 0;
    let matched = 0;
    while (i + consumed < units.length && matched < word.length) {
      const base = units[i + consumed].base;
      if (word.slice(matched, matched + base.length) !== base) break;
      matched += base.length;
      consumed++;
    }
    if (matched === word.length && consumed > 0) {
      if (buffer) out.push({ text: buffer, match: false });
      buffer = "";
      out.push({
        text: units.slice(i, i + consumed).map((u) => u.raw).join(""),
        match: true,
      });
      i += consumed;
    } else {
      buffer += units[i].raw;
      i++;
    }
  }
  if (buffer) out.push({ text: buffer, match: false });
  return out;
}
