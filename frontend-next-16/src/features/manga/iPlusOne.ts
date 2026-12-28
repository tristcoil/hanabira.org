// i+1: the bubbles you can almost read.
//
// Krashen's i+1 is the sentence one step past what you know - the single most
// useful thing to put in front of a learner, and the one thing a manga reader
// cannot offer unless it knows both the text AND the reader. We have both: the
// OCR blocks on the page, and the lexeme states behind the coverage engine.
//
// A bubble with zero unknown words is practice; with one, it is learnable from
// context and worth mining; with five, it is a wall. This module answers, per
// bubble, which of those it is.

import { tokenizePageVocabulary } from "./vocabTokenize";
import type { LexState } from "@/features/knowledge/lexemeStates";

export interface BlockReadiness {
  /** Content words in the bubble that the reader does not know yet. */
  unknown: string[];
  /** Content words in total - a one-word bubble is not an i+1 sentence. */
  total: number;
}

/** State 4 (Known) and 5 (Mastered) count as known; everything else does not. */
export function isKnownState(state?: LexState): boolean {
  return state === 4 || state === 5;
}

export function readinessOf(
  words: string[],
  states: Record<string, LexState | undefined>
): BlockReadiness {
  const unknown = words.filter((w) => !isKnownState(states[w]));
  return { unknown, total: words.length };
}

/**
 * A bubble worth mining: exactly one new word, and enough around it to carry
 * the meaning. One-word bubbles ("ニャー") teach nothing from context.
 */
export function isIPlusOne(readiness: BlockReadiness): boolean {
  return readiness.unknown.length === 1 && readiness.total >= 2;
}

/** Content words per block, in the order given. One request per bubble. */
export async function tokenizeBlocks(
  texts: string[],
  concurrency = 4
): Promise<string[][]> {
  const out: string[][] = texts.map(() => []);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= texts.length) return;
      try {
        out[i] = (await tokenizePageVocabulary(texts[i])).map((w) => w.base);
      } catch {
        out[i] = []; // a bubble we could not parse simply has no verdict
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, texts.length) }, worker));
  return out;
}
