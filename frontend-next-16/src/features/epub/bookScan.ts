// Whole-book text analysis, computed once per book and cached in IndexedDB.
//
// The scan powers the reader's "immersion" features:
//  - char-weighted book progress (a 40-page chapter counts more than a 2-page one)
//  - characters-read tracking (offsets need per-chapter char counts)
//  - time-remaining estimates
//  - book insights (length, unique kanji, most frequent kanji)
//
// Runs in the background right after a book is opened; each chapter is loaded,
// text-extracted and unloaded, so memory stays flat even for long books.

import { getChapterPages, type EpubBook } from "./parseEpub";
import { getScan, putScan, type BookScan } from "./db";

const KANJI_RE = /[㐀-䶿一-鿿]/g;
const TOP_KANJI_LIMIT = 60;

// ---- Scan v2: word tokenization (powers the coverage engine) ----
const SCAN_VERSION = 2;
const WORDS_LIMIT = 8000; // cap stored entries - beyond that, tail words are noise
const PARSE_CHUNK_CHARS = 10000; // per-request payload for /d-api/v1/parse
/** Keep a token only if it contains Japanese (kana-only words count too);
 *  drops pure punctuation/whitespace/digits/latin, including MeCab's "*". */
const JP_TOKEN_RE = /[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]/;

/** Split text into ~`size`-char chunks, soft-breaking at a newline or 。
 *  near the boundary so words aren't cut mid-token. */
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

/** Tokenize text into dictionary base forms via the public d-api MeCab endpoint. */
async function parseTokens(text: string): Promise<string[]> {
  const res = await fetch("/d-api/v1/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`parse failed: ${res.status}`);
  const tokens = await res.json();
  if (!Array.isArray(tokens)) throw new Error("parse: unexpected response");
  return tokens;
}

/** Characters worth counting for reading stats - whitespace excluded. */
export function charCount(text: string): number {
  return text.replace(/\s+/g, "").length;
}

/** Load the cached scan, or compute + cache it. Safe to call repeatedly. */
export async function scanBook(epub: EpubBook): Promise<BookScan> {
  const cached = await getScan(epub.id).catch(() => undefined);
  // v1 scans (no word list) are a miss so tokenization gets retried.
  if (cached && cached.scanVersion === SCAN_VERSION) return cached;

  const chapterChars: Record<number, number> = {};
  const kanjiFreq = new Map<string, number>();
  let totalChars = 0;
  const wordFreq = new Map<string, number>();
  let totalTokens = 0;
  let wordsOk = true; // flips off on the first parse failure - kanji scan survives

  for (const ch of epub.chapters) {
    let text = "";
    try {
      const pages = await getChapterPages(epub, ch.index, { resolveImages: false });
      text = pages.map((p) => p.text).join("\n");
    } catch {
      /* unreadable chapter - count as empty */
    }
    const chars = charCount(text);
    chapterChars[ch.index] = chars;
    totalChars += chars;
    for (const k of text.match(KANJI_RE) || []) {
      kanjiFreq.set(k, (kanjiFreq.get(k) || 0) + 1);
    }
    if (wordsOk && text.trim()) {
      try {
        // Sequential requests inside the existing per-chapter loop → memory stays flat.
        for (const chunk of chunkText(text, PARSE_CHUNK_CHARS)) {
          if (!chunk.trim()) continue;
          for (const t of await parseTokens(chunk)) {
            if (typeof t !== "string" || !JP_TOKEN_RE.test(t)) continue;
            wordFreq.set(t, (wordFreq.get(t) || 0) + 1);
            totalTokens++;
          }
        }
      } catch {
        // Tokenizer unreachable - ship a kanji-only scan; a later open retries.
        wordsOk = false;
        wordFreq.clear();
        totalTokens = 0;
      }
    }
  }

  const topKanji = Array.from(kanjiFreq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_KANJI_LIMIT);

  const scan: BookScan = {
    id: epub.id,
    chapterChars,
    totalChars,
    uniqueKanji: kanjiFreq.size,
    topKanji,
    kanjiChars: Array.from(kanjiFreq.keys()).join(""),
    scannedAt: Date.now(),
  };
  if (wordsOk) {
    scan.scanVersion = SCAN_VERSION;
    scan.totalTokens = totalTokens;
    scan.words = Array.from(wordFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, WORDS_LIMIT);
  }
  await putScan(scan).catch(() => {});
  return scan;
}

/** Characters in the book before the given spine index (reading order). */
export function charsBefore(epub: EpubBook, scan: BookScan, spineIndex: number): number {
  let sum = 0;
  for (const ch of epub.chapters) {
    if (ch.index === spineIndex) break;
    sum += scan.chapterChars[ch.index] || 0;
  }
  return sum;
}
