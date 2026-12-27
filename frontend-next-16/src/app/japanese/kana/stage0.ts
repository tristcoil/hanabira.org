/**
 * The /japanese/kana hand-off from Stage 0 of the Japanese path: which kana
 * each kana unit teaches, so the chart ticks the kana a learner met in the
 * units they completed and counts them as known.
 * Pure and client-safe; the page reads path progress after mount.
 */

import { KANA_UNITS, charsThroughUnit } from "@/content/curriculum/kana-data";
import type { ProgressMap } from "@/lib/path-progress";

/**
 * The kana each Stage 0 unit teaches, by unit id. A review unit with no kana
 * of its own (0.10, the mixed review) covers every kana before it.
 */
export const STAGE0_KANA: Record<string, readonly string[]> = Object.fromEntries(
  KANA_UNITS.map((u) => [u.id, (u.chars.length > 0 ? u.chars : charsThroughUnit(u.id)).map((c) => c.char)])
);

/** Kana the learner has met in completed Stage 0 units. */
export function pathKana(progress: ProgressMap): Set<string> {
  const out = new Set<string>();
  for (const [unitId, kana] of Object.entries(STAGE0_KANA)) {
    if (progress[unitId]) for (const ch of kana) out.add(ch);
  }
  return out;
}
