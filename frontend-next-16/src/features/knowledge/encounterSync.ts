/**
 * Lexeme-encounter sync (blueprint §5.2) - shared by the epub and video
 * producers, plus the leech/due flag lookup for content chips (§6.2/6.3).
 *
 * Privacy rule (§8.4): only dictionary-form words + counts ever leave the
 * device - never text. A single localStorage toggle (default ON) lets the
 * user opt out; both producers must respect it via isEncounterSyncEnabled.
 */
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

const TOGGLE_KEY = "encounterSyncEnabled"; // "0" = off; anything else = on
const MAX_BATCH_WORDS = 200; // server cap per batch (top-N by frequency)
const MAX_FLAG_WORDS = 2000; // lexeme-status request cap
const LANG = "jp";

export type EncounterSource =
  | "video"
  | "book"
  | "reading"
  | "subtitle"
  | "manga"
  | "conversation"
  | "interview";

export interface EncounterBatch {
  source: EncounterSource;
  contentId: string;
  contentTitle: string;
  /** [dictionary form, occurrences] - capped to the top 200 before sending. */
  words: [string, number][];
  /** Word language; defaults to "jp". */
  lang?: "jp";
}

export function isEncounterSyncEnabled(): boolean {
  try {
    return window.localStorage.getItem(TOGGLE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setEncounterSyncEnabled(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.removeItem(TOGGLE_KEY);
    else window.localStorage.setItem(TOGGLE_KEY, "0");
  } catch {
    /* storage blocked - toggle stays default ON */
  }
}

/** "yt:<videoId>" when the URL is a recognizable YouTube link, "yt:<url>" otherwise. */
export function videoContentId(url: string): string {
  const m = url.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/)([\w-]{11})/);
  return `yt:${m ? m[1] : url}`;
}

/**
 * A short stable digest of a text (two-lane FNV-1a, 16 hex chars), for
 * content ids of pasted or generated text. Only the digest leaves the
 * device, never the text.
 */
export function contentDigest(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

/**
 * The one content-id convention (Knowledge Everywhere WRITE-3). Every
 * encounter producer builds its contentId here, so the dossier can link a
 * word back to where it was met and one piece of content never splits into
 * two ids.
 */
export const CONTENT_ID = {
  video: videoContentId,
  reading: (slug: string) => `reading:${slug}`,
  lightNovel: (id: string) => `ln:${id}`,
  kirie: () => "kirie:story",
  text: (text: string) => `text:${contentDigest(text)}`,
  custom: (text: string) => `custom:${contentDigest(text)}`,
} as const;

/**
 * Upsert one aggregated encounter batch. Returns true when the batch was
 * accepted; false when skipped (toggle off, anonymous) or the request failed -
 * callers set their once-per-session/day guards only on true.
 */
export async function sendLexemeEncounters(batch: EncounterBatch): Promise<boolean> {
  if (!isEncounterSyncEnabled()) return false;
  const top = batch.words
    .filter(([w, c]) => w && c > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_BATCH_WORDS);
  if (top.length === 0) return false;
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) return false;
    const words: Record<string, number> = {};
    for (const [w, c] of top) words[w] = c;
    await makeAuthenticatedRequest("POST", "/f-api/v1/lexeme-encounters/batch", token, {
      source: batch.source,
      contentId: batch.contentId,
      contentTitle: batch.contentTitle.slice(0, 200),
      lang: batch.lang ?? LANG,
      words,
    });
    return true;
  } catch {
    return false; // anonymous or transient failure - caller may retry later
  }
}

export interface LexemeFlags {
  leeches: string[];
  due: string[];
}

/**
 * Leech/due word lists for a content word list, straight from lexeme-status.
 * Uncached on purpose: `due` is time-sensitive, so the 12h lexemeStates cache
 * must not serve it. Returns null for anonymous users or on failure.
 */
export async function fetchLexemeFlags(words: string[], lang: StudyLang = "ja"): Promise<LexemeFlags | null> {
  const unique = Array.from(new Set(words.filter((w) => w))).slice(0, MAX_FLAG_WORDS);
  if (unique.length === 0) return null;
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) return null;
    const res = await makeAuthenticatedRequest("POST", "/f-api/v1/lexeme-status", token, {
      words: unique,
      lang: API_LANG[lang],
    });
    const states: Record<string, { leech?: boolean; due?: boolean }> = res?.states ?? {};
    const flags: LexemeFlags = { leeches: [], due: [] };
    for (const w of unique) {
      const s = states[w];
      if (!s) continue;
      if (s.leech) flags.leeches.push(w);
      if (s.due) flags.due.push(w);
    }
    return flags;
  } catch {
    return null;
  }
}
