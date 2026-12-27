/**
 * Comprehensibility fit for curated videos (audit §2.3 / §3.E).
 *
 * scoreVideoFit: server-side word list (POST /f-api/v1/video-word-list,
 * cached in library.video_word_lists) × the user's known words →
 * rounded token-weighted percent. Outcomes cache in sessionStorage under
 * vidWL:<videoId> - {pct} on success, {none:true} when the server has no
 * cached subtitle (404 no_subtitle, never retried this session).
 * Transient failures are NOT cached so a later attempt can succeed.
 * `lang` (default Japanese) picks the subtitle track and the known-word set.
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import { computeCoverage } from "@/features/coverage/coverage";
import { getKnownWords } from "@/features/coverage/knownWords";
import { getPersonalIdealPct } from "@/features/knowledge/comprehensibility";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

/** pct 0–100, or null = unscorable (no subtitle cached server-side). */
export type VideoFit = number | null;

/** Additive "warming up" share per video, kept beside the fit percentage so
 *  library badges tell the same story as the in-player chip. */
const seenByVideo: Record<string, number> = {};
export const readVideoSeenPct = (videoId: string, lang: StudyLang = "ja"): number =>
  seenByVideo[fitKey(videoId, lang)] ?? 0;

/** Comprehensibility sweet-spot ideal, shared with ForYouRow (§6.7).
 *  §5b: personalized per user from their reading-speed history via
 *  getPersonalIdealPct (falls back to 93); resolved once at module load. */
export const FIT_IDEAL_PCT = getPersonalIdealPct();
export { getPersonalIdealPct };

/** Japanese keeps the bare id (the legacy key); other languages are prefixed. */
function fitKey(videoId: string, lang: StudyLang): string {
  return lang === "ja" ? videoId : `${lang}:${videoId}`;
}

export const videoFitCacheKey = (videoId: string, lang: StudyLang = "ja") => `vidWL:${fitKey(videoId, lang)}`;

/** Cached outcome: number = pct, null = scored-empty, undefined = unscored. */
export function readCachedVideoFit(videoId: string, lang: StudyLang = "ja"): VideoFit | undefined {
  try {
    const raw = sessionStorage.getItem(videoFitCacheKey(videoId, lang));
    if (raw == null) return undefined;
    const parsed = JSON.parse(raw);
    return typeof parsed?.pct === "number" ? parsed.pct : null;
  } catch {
    return undefined;
  }
}

function writeCachedVideoFit(videoId: string, fit: VideoFit, lang: StudyLang): void {
  try {
    sessionStorage.setItem(
      videoFitCacheKey(videoId, lang),
      JSON.stringify(fit === null ? { none: true } : { pct: fit })
    );
  } catch {
    // storage full/blocked - scoring still works, just uncached
  }
}

/** Score one video; resolves null when unscorable. */
export async function scoreVideoFit(
  videoId: string,
  idToken: string,
  lang: StudyLang = "ja"
): Promise<VideoFit> {
  const cached = readCachedVideoFit(videoId, lang);
  if (cached !== undefined) return cached;
  try {
    const res = await makeAuthenticatedRequest(
      "POST",
      "/f-api/v1/video-word-list",
      idToken,
      lang === "ja" ? { videoId } : { videoId, lang: API_LANG[lang] }
    );
    if (!res || !Array.isArray(res.words)) return null; // malformed - don't cache
    const kw = await getKnownWords(idToken, API_LANG[lang]);
    const cov = computeCoverage(res.words, res.totalTokens ?? 0, kw);
    const pct = Math.round(cov.tokenPct);
    seenByVideo[fitKey(videoId, lang)] = Math.round(cov.seenPct);
    writeCachedVideoFit(videoId, pct, lang);
    return pct;
  } catch (err) {
    if ((err as { statusCode?: number })?.statusCode === 404) {
      writeCachedVideoFit(videoId, null, lang); // no subtitle - expected outcome
    }
    return null;
  }
}


