/**
 * How many of the learner's words use each kanji (Knowledge Everywhere P7):
 * "You know 14 words with 日". Counts every word in the known, learning and
 * seen tiers once. Memoised per KnownWords record, so a grid of kanji tiles
 * shares one pass over the union.
 */
import type { KnownWords } from "./knownWords";

const KANJI_RE = /[㐀-䶿一-鿿]/g;

const memo = new WeakMap<KnownWords, Map<string, number>>();

export function kanjiWordCounts(kw: KnownWords): Map<string, number> {
  const hit = memo.get(kw);
  if (hit) return hit;
  const counts = new Map<string, number>();
  const words = new Set<string>([...Array.from(kw.known), ...Array.from(kw.learning), ...Array.from(kw.seen)]);
  for (const word of Array.from(words)) {
    const chars = new Set(word.match(KANJI_RE) ?? []);
    for (const c of Array.from(chars)) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  memo.set(kw, counts);
  return counts;
}
