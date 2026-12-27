// "I'm around N4" - knowledge for a reader who has not signed in.
//
// The reader's best features (i+1 bubbles, how much of a volume you can read,
// smart furigana) need to know what the reader knows. A signed-in reader has
// that in their lexeme states; a visitor on the sample has nothing, so they
// never saw the thing that makes this reader different. A self-declared JLPT
// level is a coarse but honest stand-in: a word on a list at or below that
// level counts as known, anything else as new. It is labelled as an estimate
// wherever it shows.

import type { LexState } from "@/features/knowledge/lexemeStates";
import type { AssumedLevel } from "./types";

/** "JLPT_N4" → 4 (5 = N5, the easiest). */
export function jlptNumber(level?: string | null): number | null {
  const m = /^JLPT_N([1-5])$/.exec(level ?? "");
  return m ? Number(m[1]) : null;
}

/** A reader at N4 knows the N5 and N4 lists. */
export function knownAtLevel(wordLevel: string | null | undefined, assumed: AssumedLevel): boolean {
  if (!assumed) return false;
  const n = jlptNumber(wordLevel);
  return n !== null && n >= assumed;
}

/** Lexeme states as the i+1 check reads them: known words 4, the rest 0. */
export function statesFromLevels(
  levels: Record<string, string | null | undefined>,
  assumed: AssumedLevel
): Record<string, LexState> {
  const out: Record<string, LexState> = {};
  for (const [word, level] of Object.entries(levels)) {
    out[word] = knownAtLevel(level, assumed) ? 4 : 0;
  }
  return out;
}

export function levelLabel(level: AssumedLevel): string {
  return level ? `N${level}` : "";
}

export const LEVEL_CHOICES: AssumedLevel[] = [5, 4, 3, 2, 1];
