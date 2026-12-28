// The light half of Mix-ups: levels and the "told apart" rule, without the
// registries - so pages that only show progress (the home wheel) don't ship
// every group and its generated facts.

import type { MixupLevel } from "@/data/mixups/types";

export const MIXUP_LEVELS: MixupLevel[] = ["N5", "N4", "N3", "N2", "N1"];

/** The level a learner last picked on the Mix-ups wheel (also read by the home wheel's spin). */
export const MIXUP_LEVEL_KEY = "hanabira_mixups_level_v1";

/** Mastery / SRS key for a whole group in the shared quiz store. */
export const mixupKey = (slug: string) => `mixup:${slug}`;

/**
 * "Told apart" (the 済 seal): 3+ first-try corrects AND 60%+ of all attempts.
 * The shared store's plain 3-corrects rule is too lenient for two-way
 * choices - a guesser collects 3 corrects in about six answers. A miss costs
 * two attempts (the pick and its re-queue), so guessing settles near 33%,
 * while a 4-of-5 round scores 67%.
 */
export function isToldApart(mastery: Record<string, { correct: number; attempts: number }>, slug: string): boolean {
  const m = mastery[mixupKey(slug)];
  return !!m && m.correct >= 3 && m.correct >= 0.6 * m.attempts;
}
