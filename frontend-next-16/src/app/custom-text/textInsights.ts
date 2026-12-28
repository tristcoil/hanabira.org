/**
 * §2.5 custom-text (Articles Library) integration helpers.
 *
 * Produce: one aggregated lexeme-encounter batch per distinct text per
 * session (source "reading", contentId "custom:<digest>") and a once-per-day
 * reading activity credit. Consume: coverage summary + leech/due flags for
 * the chip row on the article view modal. Words + counts only ever leave the
 * device - never text; login and the shared privacy toggle are enforced by
 * sendLexemeEncounters. Everything here is fire-and-forget safe: failures
 * resolve silently and never disturb the page.
 */
import {
  fetchTokensCached,
  pickBestToken,
  makeAuthenticatedRequest,
} from "@/utils/api";
import { getKnownWords, type KnownWords } from "@/features/coverage/knownWords";
import { getKnownKanji, extractKanji } from "@/features/coverage/knownKanji";
import { localKnownWords } from "@/features/familiarity/localFamiliarity";
import {
  tokenizeSubtitleText,
  summarizeVideoCoverage,
  type VideoWordFreq,
  type VideoCoverageSummary,
} from "@/features/coverage/videoCoverage";
import {
  isEncounterSyncEnabled,
  sendLexemeEncounters,
} from "@/features/knowledge/encounterSync";
import { fetchRecentItems, recordItemCoverage } from "@/features/coverage/itemCoverage";

export type TextCoverageSummary = VideoCoverageSummary;
export type TextWordFreq = VideoWordFreq;

/** 16 hex chars from two differently-seeded FNV-1a 32-bit lanes - a simple,
 *  stable digest identifying a text's content. */
export function textDigest(text: string): string {
  let h1 = 0x811c9dc5; // FNV-1a offset basis
  let h2 = 0x01000193; // second lane, different seed
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193) >>> 0;
  }
  return (
    h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")
  );
}

/** Tokenize article text with the shared chunked d-api MeCab helper.
 *  Null when the tokenizer is unreachable or the text has no Japanese. */
export async function tokenizeArticle(text: string): Promise<TextWordFreq | null> {
  try {
    const freq = await tokenizeSubtitleText(text);
    return freq.totalTokens > 0 ? freq : null;
  } catch {
    return null;
  }
}

/** Coverage chip numbers vs. known words; anonymous users fall back to the
 *  local word statuses. Null hides the chip. */
export async function summarizeArticleCoverage(
  freq: TextWordFreq
): Promise<TextCoverageSummary | null> {
  let token = "";
  try {
    token = pickBestToken(await fetchTokensCached());
  } catch {
    /* anonymous - fall through to local statuses */
  }
  let kw: KnownWords | null = null;
  if (token) {
    try {
      kw = await getKnownWords(token);
    } catch {
      return null; // known-words fetch failed - chip stays hidden
    }
  } else {
    kw = localKnownWords();
  }
  if (!kw) return null;
  return summarizeVideoCoverage(freq, kw);
}

/** Kanji-plane coverage of an article (logged-in only; null hides the chip). */
export async function summarizeArticleKanji(
  text: string
): Promise<{ known: number; total: number } | null> {
  const chars = extractKanji(text);
  if (chars.length === 0) return null;
  let token = "";
  try {
    token = pickBestToken(await fetchTokensCached());
  } catch {
    return null;
  }
  if (!token) return null;
  try {
    const kk = await getKnownKanji(token);
    return {
      known: chars.filter((c) => kk.known.has(c)).length,
      total: chars.length,
    };
  } catch {
    return null;
  }
}

/**
 * One aggregated encounter batch per distinct text per session (sessionStorage
 * guard on the content digest). Pass `freq` when the text is already tokenized;
 * otherwise the text is tokenized here - but only after the guard and privacy
 * toggle pass, so repeat opens never re-hit the parser.
 */
export async function sendArticleEncountersOnce(
  text: string,
  title: string,
  freq?: TextWordFreq | null
): Promise<void> {
  const hash = textDigest(text);
  const guard = `encSent:custom:${hash}`;
  try {
    if (sessionStorage.getItem(guard)) return;
  } catch {
    return; // storage blocked - don't risk duplicate sends
  }
  if (!isEncounterSyncEnabled()) return; // opted out - skip tokenizing too
  const f = freq ?? (await tokenizeArticle(text));
  if (!f) return;
  const sent = await sendLexemeEncounters({
    source: "reading",
    contentId: `custom:${hash}`,
    contentTitle: (title || text).slice(0, 40),
    words: f.words,
  });
  if (sent) {
    try {
      sessionStorage.setItem(guard, "1");
    } catch {
      /* ignore */
    }
  }
}

/** The item-coverage id of a text: "text:<digest>" - the same digest its
 *  encounters ("custom:<digest>") and the reader's chip carry. */
export function textCoverageId(text: string): string {
  return `text:${textDigest(text)}`;
}

/**
 * Store the view modal's "% known" so the text's card can show it later
 * (signed in: item-coverage on the server; signed out: the local store).
 * Words and counts only - the text itself never leaves the device.
 */
export async function recordTextCoverage(
  text: string,
  title: string,
  freq: TextWordFreq,
  cov: TextCoverageSummary
): Promise<void> {
  await recordItemCoverage({
    contentType: "text",
    contentId: textCoverageId(text),
    label: (title || text).slice(0, 40),
    pct: cov.pct,
    seenPct: cov.seenPct,
    uniqueTotal: freq.words.length,
    lang: "ja",
  });
}

/**
 * The last measured "% known" of each text, keyed by its digest - from the
 * view modal ("text:<digest>") or the reader ("custom:<digest>"), whichever
 * measured it last. Signed in only; {} otherwise. Nothing is re-tokenized.
 */
export async function fetchLastTextCoverage(): Promise<Record<string, number>> {
  const items = await fetchRecentItems("ja");
  const out: Record<string, number> = {};
  // Newest first: the first row per digest is the last measurement.
  for (const item of items) {
    const m = /^(?:text|custom):([0-9a-f]{16})$/.exec(item.contentId);
    if (m && !(m[1] in out)) out[m[1]] = Math.round(item.pct);
  }
  return out;
}

/** Local YYYY-MM-DD (epub reading-credit convention). */
function localDay(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Once-per-day reading activity credit (streak parity with the epub reader).
 *  Token-gated; anonymous users and failures resolve silently. */
export async function sendReadingCreditOnce(minutes: number): Promise<void> {
  const guard = `actCredit:customtext:${localDay()}`;
  try {
    if (localStorage.getItem(guard)) return;
  } catch {
    return; // storage blocked - don't risk duplicate credits
  }
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) return;
    localStorage.setItem(guard, "1");
    makeAuthenticatedRequest("POST", "/f-api/v1/track-activity", token, {
      activityType: "reading",
      duration: minutes,
    }).catch(() => {});
  } catch {
    /* anonymous (token fetch) or storage hiccup - never surface */
  }
}
