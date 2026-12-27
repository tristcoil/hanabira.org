/**
 * One encounter accumulator for video subtitles in every language
 * (Knowledge Everywhere P6, WRITE-3).
 *
 * A subtitle line calls noteLine() when it is actually shown while the
 * video plays, so only what was watched counts - never the whole transcript
 * at open time. Counts accumulate per video and go out as ONE batch per
 * video per session (words and counts only, never text): when the video
 * changes, when the page hides, or once 200 distinct words (the server's
 * batch cap) have been met. The privacy toggle and sign-in are enforced in
 * sendLexemeEncounters.
 *
 * getSessionWords(url) keeps every word heard in this video for the whole
 * session (also after the batch went out) - the recap reads it.
 */
import type { StudyLang } from "@/lib/studyLang";
import { API_LANG } from "@/lib/studyLang";
import { sendLexemeEncounters, videoContentId } from "./encounterSync";

const BATCH_WORDS = 200;

interface Pending {
  url: string;
  contentId: string;
  lang: StudyLang;
  title: string;
  counts: Map<string, number>;
}

let pending: Pending | null = null;
const sessionWords = new Map<string, Map<string, number>>();
let pagehideBound = false;

function guardKey(contentId: string): string {
  return `watchedEnc:${contentId}`;
}

function alreadySent(contentId: string): boolean {
  try {
    return !!sessionStorage.getItem(guardKey(contentId));
  } catch {
    // no sessionStorage: never send rather than send once per line
    return true;
  }
}

/** Send what this video accrued, at most once per video per session. */
export function flushWatchedEncounters(): void {
  const p = pending;
  if (!p || p.counts.size === 0) return;
  const words = Array.from(p.counts.entries());
  p.counts = new Map();
  if (alreadySent(p.contentId)) return;
  // Claim the guard before the request so a pagehide racing a 200-word
  // flush cannot send a second batch; release it if nothing was accepted.
  try {
    sessionStorage.setItem(guardKey(p.contentId), "1");
  } catch {
    return;
  }
  void sendLexemeEncounters({
    source: "video",
    contentId: p.contentId,
    contentTitle: p.title || p.url,
    words,
    lang: API_LANG[p.lang],
  }).then((sent) => {
    if (!sent) {
      try {
        sessionStorage.removeItem(guardKey(p.contentId));
      } catch {
        /* ignore */
      }
    }
  });
}

/**
 * Record the words of one subtitle line that was shown. `words` are the
 * line's keys (dictionary forms), repeats included.
 */
export function noteLine(words: readonly string[], ctx: { url: string; lang: StudyLang; title?: string }): void {
  if (!ctx.url || words.length === 0) return;
  if (!pending || pending.url !== ctx.url || pending.lang !== ctx.lang) {
    flushWatchedEncounters();
    pending = { url: ctx.url, contentId: videoContentId(ctx.url), lang: ctx.lang, title: "", counts: new Map() };
  }
  if (ctx.title) pending.title = ctx.title;

  let heard = sessionWords.get(ctx.url);
  if (!heard) {
    heard = new Map();
    sessionWords.set(ctx.url, heard);
  }
  for (const w of words) {
    if (!w) continue;
    pending.counts.set(w, (pending.counts.get(w) ?? 0) + 1);
    heard.set(w, (heard.get(w) ?? 0) + 1);
  }
  if (pending.counts.size >= BATCH_WORDS) flushWatchedEncounters();

  if (!pagehideBound && typeof window !== "undefined") {
    pagehideBound = true;
    window.addEventListener("pagehide", flushWatchedEncounters);
  }
}

/** Every word heard in this video this session, with how often. */
export function getSessionWords(url: string): Map<string, number> {
  return new Map(sessionWords.get(url) ?? []);
}
