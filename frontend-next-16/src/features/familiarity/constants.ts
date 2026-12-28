/**
 * Flip-count thresholds for deriving familiarity from the quick_vocab store
 * (localStorage "vocabularyData"). Phase 2 of the integration mirrors these
 * in flask (modules/known_words.py) - keep both sides in sync.
 */

/** flipCount at which a word counts as "seen" exposure (learning tier).
 *  Counting cadence: every surface increments once per REVEAL - the quick_vocab
 *  grid, ReviewMode, MiniFlipCard and the main flashcard deck alike. Flipping
 *  back to the word is not a second count. (The grid used to increment on both
 *  directions, so words studied there reached these thresholds twice as fast;
 *  aligned 2026-08-20. Counts stored before then are not rewritten - they only
 *  ran ahead, and the thresholds are loose enough that it does not move tiers
 *  materially.) Keep any new flip surface on the same rule. */
export const SEEN_FLIPS = 2;

