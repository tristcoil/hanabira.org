/**
 * localStorage is one ~5M-character budget per origin, shared by every
 * feature. The YouTube parser caches each video's subtitles, AI translation
 * and word segments under `${videoUrl}_*` keys, and nothing ever removed them,
 * so regular video study eventually filled the budget - after which other
 * writes (quick_vocab progress among them) silently failed.
 *
 * Those keys are copies of server-side caches: a re-fetch is free and costs no
 * subtitle quota (get-subtitles answers cached videos before its quota check;
 * translation/segmentation cache hits return before any LLM call). Evicting
 * the least recently watched videos is therefore lossless for the learner.
 *
 * Never evicted: uploaded subtitle files (`_<lang>_uploaded`), Whisper
 * transcripts (`_whisper`), and per-video preferences (`_track_<lang>`,
 * `_subOffset`) - those are the learner's own data or settings.
 *
 * Self-hosted v0.3.8 saved uploaded .srt files under the plain `${url}_<lang>`
 * cache key, in the same format as fetched YouTube tracks. On the first visit
 * after upgrading, adoptLegacySubtitleUploads() moves those entries to
 * `_<lang>_uploaded`, so they are neither evicted nor overwritten by the next
 * fetch. (A moved YouTube cache just shows up as one more track.)
 */

const LRU_KEY = "hanabiraVideoCacheLru";
// Greedy prefix: a YouTube id may itself contain "_", the suffix is the last match.
const EVICTABLE = /^(https?:\/\/.+)_(ja|en|ko|zh|en_ai|en_src|segments|segments_missing)$/;
const NEVER_EVICT = /_(track_[a-z]{2}|subOffset|whisper|[a-z]{2}_uploaded)$/;

/** Steady-state cap: the newest videos are kept while they fit in this many
 *  characters (~2 MB of UTF-16). Segment caches alone can reach several hundred
 *  KB per video, so a count cap would not bound the size. */
export const VIDEO_CACHE_MAX_CHARS = 1_000_000;
export const VIDEO_CACHE_MAX_VIDEOS = 30;

const LEGACY_ADOPTED_KEY = "hanabiraLegacySubtitlesAdopted";
const LEGACY_SUBTITLE = /^(https?:\/\/.+)_(ja|en)$/;

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // access itself can throw (blocked site data)
  }
}

function readLru(ls: Storage): Record<string, number> {
  try {
    const v = JSON.parse(ls.getItem(LRU_KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/**
 * One-time move of v0.3.8 subtitle entries (see the header). Runs only on an
 * origin this build has not used yet - no LRU index - so caches this build
 * wrote itself are never touched. Returns the number of entries moved.
 */
export function adoptLegacySubtitleUploads(): number {
  const ls = storage();
  if (!ls) return 0;
  try {
    if (ls.getItem(LEGACY_ADOPTED_KEY)) return 0;
    let moved = 0;
    if (ls.getItem(LRU_KEY) === null) {
      const keys: string[] = [];
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (key && LEGACY_SUBTITLE.test(key)) keys.push(key);
      }
      for (const key of keys) {
        const target = `${key}_uploaded`;
        const value = ls.getItem(key);
        if (value === null || ls.getItem(target) !== null) continue;
        try {
          const arr = JSON.parse(value);
          if (!Array.isArray(arr) || arr.length === 0) continue;
        } catch {
          continue;
        }
        ls.removeItem(key); // remove first: a move must not need extra quota
        try {
          ls.setItem(target, value);
          moved++;
        } catch {
          ls.setItem(key, value); // same size as what was just freed
        }
      }
    }
    ls.setItem(LEGACY_ADOPTED_KEY, "1");
    return moved;
  } catch {
    return 0;
  }
}

/** Record that a video's caches were just used (keeps it off the eviction list). */
export function touchVideoCache(videoUrl: string): void {
  const ls = storage();
  if (!ls || !videoUrl) return;
  adoptLegacySubtitleUploads();
  try {
    const lru = readLru(ls);
    lru[videoUrl] = Date.now();
    const newest = Object.entries(lru)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 200);
    ls.setItem(LRU_KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch {
    /* index is best-effort: untracked videos simply count as oldest */
  }
}

/**
 * Evict cached videos, oldest first, until the rest fit both caps. The most
 * recently used video is kept even when it alone exceeds maxChars, unless
 * maxVideos is 0 (evict everything). Videos cached before the LRU index
 * existed count as oldest. Returns the number of keys removed.
 */
export function pruneVideoCaches(
  maxChars: number = VIDEO_CACHE_MAX_CHARS,
  maxVideos: number = VIDEO_CACHE_MAX_VIDEOS
): number {
  const ls = storage();
  if (!ls) return 0;
  adoptLegacySubtitleUploads();
  try {
    const byVideo = new Map<string, { keys: string[]; chars: number }>();
    for (let i = 0; i < ls.length; i++) {
      const key = ls.key(i);
      if (!key || NEVER_EVICT.test(key)) continue;
      const m = EVICTABLE.exec(key);
      if (!m) continue;
      const entry = byVideo.get(m[1]) ?? { keys: [], chars: 0 };
      entry.keys.push(key);
      entry.chars += key.length + (ls.getItem(key)?.length ?? 0);
      byVideo.set(m[1], entry);
    }
    if (byVideo.size === 0) return 0;

    const lru = readLru(ls);
    const newestFirst = [...byVideo.keys()].sort((a, b) => (lru[b] ?? 0) - (lru[a] ?? 0));
    let kept = 0;
    let keptChars = 0;
    const evict: string[] = [];
    for (const video of newestFirst) {
      const { chars } = byVideo.get(video)!;
      const fits = kept < maxVideos && keptChars + chars <= maxChars;
      if ((kept === 0 && maxVideos > 0) || fits) {
        kept++;
        keptChars += chars;
      } else {
        evict.push(video);
      }
    }
    if (evict.length === 0) return 0;

    let removed = 0;
    for (const video of evict) {
      for (const key of byVideo.get(video)!.keys) {
        ls.removeItem(key);
        removed++;
      }
      delete lru[video];
    }
    try {
      ls.setItem(LRU_KEY, JSON.stringify(lru));
    } catch {
      /* index rewrite is best-effort */
    }
    return removed;
  } catch {
    return 0;
  }
}

export function isQuotaError(e: unknown): boolean {
  const err = e as { name?: string; code?: number } | null;
  return Boolean(
    err &&
      (err.name === "QuotaExceededError" ||
        err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
        err.code === 22 ||
        err.code === 1014)
  );
}

/**
 * setItem that survives a full origin: on a quota error, evict every cached
 * video (re-fetchable copies - the learner's progress matters more) and try
 * once more. Never throws; returns
 * false when the value still does not fit or storage is unavailable.
 */
export function setItemWithEviction(key: string, value: string): boolean {
  const ls = storage();
  if (!ls) return false;
  try {
    ls.setItem(key, value);
    return true;
  } catch (e) {
    if (!isQuotaError(e)) return false;
  }
  if (pruneVideoCaches(0, 0) === 0) return false;
  try {
    ls.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
