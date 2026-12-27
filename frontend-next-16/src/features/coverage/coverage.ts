/**
 * Pure coverage math for the coverage engine. No I/O.
 */
import type { KnownWords } from "./knownWords";

export interface Coverage {
  tokenPct: number; // freq-weighted: known token occurrences / totalTokens * 100
  tokenPctWithLearning: number;
  /** Flip-exposed ("warming up") share - tokens in kw.seen, which holds
   *  neither known nor learning words. 0 when the tier is empty. */
  seenPct: number;
  uniqueKnown: number;
  uniqueTotal: number;
  topUnknown: [string, number][]; // highest-frequency unknown words, cap 50
}

export function computeCoverage(
  words: [string, number][],
  totalTokens: number,
  kw: KnownWords
): Coverage {
  let knownTokens = 0;
  let learningTokens = 0;
  let seenTokens = 0;
  let uniqueKnown = 0;
  const unknown: [string, number][] = [];

  for (const [word, count] of words) {
    if (kw.known.has(word)) {
      knownTokens += count;
      uniqueKnown++;
    } else if (kw.learning.has(word)) {
      learningTokens += count;
    } else {
      // Seen words stay in topUnknown on purpose - encountered + flipped
      // makes them the best "add to SRS" candidates, not settled knowledge.
      if (kw.seen.has(word)) seenTokens += count;
      unknown.push([word, count]);
    }
  }

  unknown.sort((a, b) => b[1] - a[1]);
  const pct = (n: number) => (totalTokens > 0 ? (n / totalTokens) * 100 : 0);

  return {
    tokenPct: pct(knownTokens),
    tokenPctWithLearning: pct(knownTokens + learningTokens),
    seenPct: pct(seenTokens),
    uniqueKnown,
    uniqueTotal: words.length,
    topUnknown: unknown.slice(0, 50),
  };
}
