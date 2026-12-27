/**
 * Client-side video coverage (W1c): tokenizes YouTube subtitle text with the
 * same public d-api MeCab endpoint + Japanese-token filter as
 * features/epub/bookScan.ts, then runs the shared computeCoverage math.
 * No server analyze call - coverage is computed in the browser so it works
 * identically for authenticated (known-words service) and anonymous
 * (local word statuses) users.
 */
import { computeCoverage } from "./coverage";
import type { KnownWords } from "./knownWords";

/** Keep a token only if it contains Japanese (kana-only words count too);
 *  drops pure punctuation/whitespace/digits/latin - same filter as bookScan. */
const JP_TOKEN_RE = /[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]/;
const PARSE_CHUNK_CHARS = 10000; // per-request payload for /d-api/v1/parse

export interface VideoWordFreq {
  words: [string, number][]; // [dictionary form, occurrences]
  totalTokens: number;
}

/** Compact chip payload, cached per video URL in sessionStorage. */
export interface VideoCoverageSummary {
  pct: number; // rounded token-weighted % of known words
  newWords: number; // unique words that are neither known nor learning
  /** Rounded flip-exposed share ("warming up") - optional so summaries
   *  cached before this tier existed stay parseable. */
  seenPct?: number;
}

/** sessionStorage key for the last computed summary of a video. */
export const videoCoverageCacheKey = (videoUrl: string) => `vidCov:${videoUrl}`;

/** Split text into ~`size`-char chunks, soft-breaking at a newline or 。
 *  near the boundary so words aren't cut mid-token (same as bookScan). */
function chunkText(text: string, size: number): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(i + size, text.length);
    if (end < text.length) {
      const slice = text.slice(i, end);
      const brk = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf("。"));
      if (brk > size - 2000) end = i + brk + 1;
    }
    out.push(text.slice(i, end));
    i = end;
  }
  return out;
}

/** Tokenize subtitle text into a dictionary-form frequency list via the
 *  public d-api MeCab endpoint (returns an array of base-form strings). */
export async function tokenizeSubtitleText(text: string): Promise<VideoWordFreq> {
  const wordFreq = new Map<string, number>();
  let totalTokens = 0;
  for (const chunk of chunkText(text, PARSE_CHUNK_CHARS)) {
    if (!chunk.trim()) continue;
    const res = await fetch("/d-api/v1/parse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: chunk }),
    });
    if (!res.ok) throw new Error(`parse failed: ${res.status}`);
    const tokens = await res.json();
    if (!Array.isArray(tokens)) throw new Error("parse: unexpected response");
    for (const t of tokens) {
      if (typeof t !== "string" || !JP_TOKEN_RE.test(t)) continue;
      wordFreq.set(t, (wordFreq.get(t) || 0) + 1);
      totalTokens++;
    }
  }
  return { words: Array.from(wordFreq.entries()), totalTokens };
}

/** Shared coverage math → the chip's two numbers. */
export function summarizeVideoCoverage(
  freq: VideoWordFreq,
  kw: KnownWords
): VideoCoverageSummary {
  const cov = computeCoverage(freq.words, freq.totalTokens, kw);
  let newWords = 0;
  for (const [word] of freq.words) {
    if (!kw.known.has(word) && !kw.learning.has(word)) newWords++;
  }
  return { pct: Math.round(cov.tokenPct), newWords, seenPct: Math.round(cov.seenPct) };
}
