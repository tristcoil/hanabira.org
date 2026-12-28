/**
 * The video to resume. YouTubeComponent writes the "continueWatching" entry
 * every 5 s of playback; it is device-local, so on a shared browser it can be
 * another account's. An entry stamped for another account is ignored, an
 * unstamped (legacy) one is shown as before stamping existed. Readers here
 * never write it.
 *
 * The dashboard falls back to the account's own history
 * (GET /f-api/v1/video-progress) when the device has no entry.
 */

import { isOwnedBy, readRaw } from "@/lib/userScopedStorage";

export const CONTINUE_WATCHING_KEY = "continueWatching";

/** Older entries are not offered: the learner has moved on. */
export const RESUME_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** Within this many seconds of the end a video counts as finished. */
const FINISHED_MARGIN_S = 60;

export interface WatchEntry {
  url: string;
  /** Seconds. */
  position: number;
  /** Seconds; 0 when the player never reported it. */
  duration: number;
  title: string;
  /** The parser's target language ("ja"). */
  lang: string;
  /** Epoch ms of the last save. */
  updatedAt: number;
}

function parseEntry(raw: unknown): WatchEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  if (typeof e.url !== "string" || !e.url) return null;
  const number = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    url: e.url,
    position: number(e.position),
    duration: number(e.duration),
    title: typeof e.title === "string" ? e.title : "",
    lang: typeof e.lang === "string" && e.lang ? e.lang : "ja",
    updatedAt: number(e.updatedAt),
  };
}

/** The device's last-watched entry if this account may see it (owned or legacy), whatever its age or position. */
export function readLastWatched(sub: string): WatchEntry | null {
  const raw = readRaw(CONTINUE_WATCHING_KEY);
  const owned = isOwnedBy(raw, sub);
  if (owned === false) return null;
  return parseEntry(owned ? (raw as { value: unknown }).value : raw);
}

/** The entry when it is worth resuming: unfinished and under 30 days old. */
export function resumable(entry: WatchEntry | null, now: number = Date.now()): WatchEntry | null {
  if (!entry) return null;
  if (entry.duration > 0 && entry.position >= entry.duration - FINISHED_MARGIN_S) return null;
  if (now - entry.updatedAt > RESUME_MAX_AGE_MS) return null;
  return entry;
}

/** The video to resume on this device for this account, or null. */
export function readWatchEntry(sub: string, now: number = Date.now()): WatchEntry | null {
  return resumable(readLastWatched(sub), now);
}

/** Share watched, 0 when the duration is unknown. */
export function watchedPct(entry: WatchEntry): number {
  return entry.duration > 0 ? Math.round((entry.position / entry.duration) * 100) : 0;
}

/** Opens the video in the parser, at the saved position when there is one. */
export function watchHref(entry: Pick<WatchEntry, "url" | "lang"> & { position?: number }): string {
  const at = entry.position === undefined ? "" : `&t=${Math.floor(entry.position)}`;
  return `/text-parser?type=youtube&url=${encodeURIComponent(entry.url)}&lang=${entry.lang}${at}`;
}

export interface WatchedVideo {
  url: string;
  /** "" when the server never received a real title. */
  title: string;
  /** Epoch ms. */
  lastWatched: number;
}

/**
 * GET /f-api/v1/video-progress ({ videos: { [url]: { url, title, lastWatched } } }),
 * newest first. Null when the body is not that shape.
 */
export function parseVideoHistory(raw: unknown): WatchedVideo[] | null {
  const videos = (raw as { videos?: unknown } | null)?.videos;
  if (!videos || typeof videos !== "object" || Array.isArray(videos)) return null;
  const out: WatchedVideo[] = [];
  for (const [key, value] of Object.entries(videos as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const v = value as Record<string, unknown>;
    const url = typeof v.url === "string" && v.url ? v.url : key;
    const title = typeof v.title === "string" ? v.title.trim() : "";
    const lastWatched = typeof v.lastWatched === "number" && Number.isFinite(v.lastWatched) ? v.lastWatched : 0;
    // until the player reports metadata the server stores the URL (or its "watch?v=" tail) as the title
    const placeholder = !title || title === url || url.endsWith(title) || /^https?:\/\//.test(title);
    out.push({ url, title: placeholder ? "" : title, lastWatched });
  }
  return out.sort((a, b) => b.lastWatched - a.lastWatched);
}

/** The newest video of the last 30 days, or null. */
export function recentVideo(history: WatchedVideo[] | null, now: number = Date.now()): WatchedVideo | null {
  const newest = history?.[0];
  return newest && now - newest.lastWatched <= RESUME_MAX_AGE_MS ? newest : null;
}
