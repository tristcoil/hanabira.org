/**
 * Grammar ULP client (audit §3.A) - GET /f-api/v1/grammar-status.
 *
 * States mirror the lexical ULP: 1 aware, 2 practiced (quiz answers, no
 * card; scoped reads only), 3 learning, 4 known, 5 burned.
 * Single-flight with a 60s TTL per account and language (`due` is
 * time-sensitive, so the window stays short); every grammar write ends in
 * invalidateGrammarStatus(), which drops the cache here and in other tabs.
 * Returns null for anonymous users or on failure - callers hide their UI.
 */
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import { API_LANG, STUDY_LANGS, type StudyLang } from "@/lib/studyLang";
import { tokenSubject } from "@/features/today/tokenSubject";

export interface GrammarPractice {
  attempts: number;
  /** 0-1, first-try quiz answers. */
  accuracy: number;
}

export interface GrammarPointStatus {
  s: number;
  /** Raw SRS stage 0-8; null for pre-SRS cards (absent from older servers). */
  stage?: number | null;
  due: boolean;
  leech: boolean;
  p_tag: string;
  /** The card's set; "" when it has none (absent from older servers). */
  s_tag?: string;
  /** The point's study language (absent from older servers). */
  lang?: StudyLang;
  /** Grammar quiz evidence; null when never answered. */
  practiced?: GrammarPractice | null;
  /** Under 60% over 3+ quiz answers. */
  weak?: boolean;
}

export interface GrammarLevelCounts {
  known: number;
  total: number;
  learning?: number;
  due?: number;
  /** Cards in the deck at this level. */
  cards?: number;
}

export interface GrammarStatus {
  points: Record<string, GrammarPointStatus>;
  counts: {
    known: number;
    learning: number;
    practiced?: number;
    due?: number;
    byLevel: Record<string, GrammarLevelCounts>;
  };
  generatedAt: string;
}

/** The p_tag prefix of each language's grammar decks. */
export const GRAMMAR_PTAG_PREFIX: Record<StudyLang, string> = { ja: "JLPT_", };

const TTL_MS = 60 * 1000;
const CHANNEL_NAME = "hanabira-grammar-status";

const cache = new Map<string, { at: number; value: Promise<GrammarStatus | null> }>();
const subscribers = new Set<() => void>();
let listener: BroadcastChannel | null = null;
let poster: BroadcastChannel | null = null;

function fanOut(): void {
  cache.clear();
  for (const cb of Array.from(subscribers)) cb();
}

/**
 * Call `cb` after any grammar write in this tab or another (the cache is
 * already dropped by then). Returns the unsubscribe function.
 */
export function subscribeGrammarStatus(cb: () => void): () => void {
  subscribers.add(cb);
  try {
    if (!listener && typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
      listener = new BroadcastChannel(CHANNEL_NAME);
      listener.onmessage = fanOut;
      // Node (unit tests) keeps the process alive for an open channel; browsers have no unref.
      (listener as BroadcastChannel & { unref?: () => void }).unref?.();
    }
  } catch {
    /* no channel - same-tab writes still arrive through fanOut */
  }
  return () => {
    subscribers.delete(cb);
  };
}

/** After any grammar card write: drop the cache here and in every open tab. */
export function invalidateGrammarStatus(): void {
  fanOut();
  try {
    if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
      if (!poster) {
        poster = new BroadcastChannel(CHANNEL_NAME);
        (poster as BroadcastChannel & { unref?: () => void }).unref?.();
      }
      poster.postMessage("written");
    }
  } catch {
    /* channel unavailable - this tab is already invalidated */
  }
}

async function load(token: string, lang?: StudyLang): Promise<GrammarStatus | null> {
  try {
    const url = lang ? `/f-api/v1/grammar-status?lang=${API_LANG[lang]}` : "/f-api/v1/grammar-status";
    const res = await makeAuthenticatedRequest("GET", url, token);
    return res?.points && res?.counts ? (res as GrammarStatus) : null;
  } catch {
    return null;
  }
}

/**
 * The learner's grammar status. With `lang`, only that language's cards and
 * counts (and practice-only points); without it, the legacy all-language read.
 * `fresh` skips the cache (right after a write the caller made itself, e.g.
 * comparing finishes before and after a review session).
 */
export async function fetchGrammarStatus(
  lang?: StudyLang,
  { fresh = false }: { fresh?: boolean } = {}
): Promise<GrammarStatus | null> {
  let token = "";
  try {
    token = pickBestToken(await fetchTokensCached());
  } catch {
    return null;
  }
  if (!token) return null;
  const sub = tokenSubject(token);
  // A token we cannot read cannot own a cached answer.
  if (!sub) return load(token, lang);
  const key = `${sub}:${lang ?? "all"}`;
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = load(token, lang);
  const entry = { at: Date.now(), value };
  cache.set(key, entry);
  // A failure is not cached: the next caller retries.
  value.then((v) => {
    if (!v && cache.get(key) === entry) cache.delete(key);
  });
  return value;
}

/** A point's study language: the server's lang, else its p_tag prefix. */
export function grammarPointLang(p: Pick<GrammarPointStatus, "lang" | "p_tag">): StudyLang {
  if (p.lang) return p.lang;
  for (const lang of STUDY_LANGS) if (p.p_tag?.startsWith(GRAMMAR_PTAG_PREFIX[lang])) return lang;
  // unprefixed decks (older Japanese cards) are Japanese, like the server's rule
  return "ja";
}

/** The points of one language, from any read (older servers send no lang). */
export function pointsForLang(status: GrammarStatus, lang: StudyLang): Record<string, GrammarPointStatus> {
  const out: Record<string, GrammarPointStatus> = {};
  for (const [title, p] of Object.entries(status.points)) {
    if (grammarPointLang(p) === lang) out[title] = p;
  }
  return out;
}

/** Titles the user is actively studying: learning state (s === 3) or due now. */
export function studyingGrammarTitles(status: GrammarStatus): Set<string> {
  const titles = new Set<string>();
  for (const [title, p] of Object.entries(status.points)) {
    if (p.s === 3 || p.due) titles.add(title);
  }
  return titles;
}

// ---------------------------------------------------------------------------
// Guest store: "I learned this" for signed-out learners, keyed by title.
// ---------------------------------------------------------------------------

const LOCAL_KEY = "hanabira-grammar-learned";
const MIGRATED_KEY = "hanabira-grammar-learned-migrated";
// Older per-page stores, folded in once: the grammar point toolbar kept URL
// slugs, the grammar list kept titles.
const LEGACY_SLUG_KEY = "hanabira-learned-grammar";
const LEGACY_TITLE_KEYS = ["grammar-studied"];

function readArray(key: string): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function slugToTitle(slug: string): string {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

/** Titles a signed-out learner marked as learned on this device. */
export function readLocalLearnedGrammar(): Set<string> {
  if (typeof window === "undefined") return new Set();
  const set = new Set(readArray(LOCAL_KEY));
  try {
    if (!localStorage.getItem(MIGRATED_KEY)) {
      // The legacy keys stay in place: pages not yet moved to this store
      // still read them.
      for (const slug of readArray(LEGACY_SLUG_KEY)) set.add(slugToTitle(slug));
      for (const key of LEGACY_TITLE_KEYS) for (const t of readArray(key)) set.add(t);
      localStorage.setItem(LOCAL_KEY, JSON.stringify(Array.from(set)));
      localStorage.setItem(MIGRATED_KEY, "1");
    }
  } catch {
    /* storage full or blocked - the merged set is still returned */
  }
  return set;
}

/** Mark or unmark a title as learned on this device. */
export function setLocalLearnedGrammar(title: string, on: boolean): Set<string> {
  const set = readLocalLearnedGrammar();
  if (on) set.add(title);
  else set.delete(title);
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(Array.from(set)));
  } catch {
    /* storage blocked - nothing to persist */
  }
  return set;
}
