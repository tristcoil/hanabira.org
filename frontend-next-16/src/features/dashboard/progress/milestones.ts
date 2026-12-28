/**
 * Practice milestones: the old flip "ranks" (芽生え Seedling ... 不滅 Immortal),
 * now read off the server's lifetime flip total (vocabulary-activity/stats
 * ?lifetime=1 -> summary.lifetimeFlips: every flip surface, reviews included,
 * the same number on every device). They describe practice, not level - the
 * Level is the vocabulary (useLevel). The names live with the share cards
 * (RANKS in data/shareCards.ts), so a shared card and this ladder agree.
 */

import { RANKS } from "@/data/shareCards";

/** Cards flipped to reach each milestone, index-aligned with RANKS. */
export const MILESTONE_THRESHOLDS: readonly number[] = [
  0, 50, 200, 500, 1_000, 2_500, 5_000, 10_000, 20_000, 35_000, 50_000, 75_000, 100_000, 150_000, 250_000, 400_000,
  600_000, 850_000, 1_000_000,
];

export interface Milestone {
  /** 1-based position on the ladder. */
  number: number;
  threshold: number;
  jp: string;
  en: string;
}

export const MILESTONES: readonly Milestone[] = RANKS.map((rank, i) => ({
  number: i + 1,
  threshold: MILESTONE_THRESHOLDS[i] ?? Number.POSITIVE_INFINITY,
  jp: rank.jp,
  en: rank.en,
}));

export interface MilestoneProgress {
  current: Milestone;
  next: Milestone | null;
  /** Whole percent of the way from the current milestone to the next (100 at the top). */
  pctToNext: number;
  /** Flips still needed for the next milestone (0 at the top). */
  toNext: number;
}

export function milestoneFor(lifetimeFlips: number): MilestoneProgress {
  const flips = Number.isFinite(lifetimeFlips) ? Math.max(0, Math.floor(lifetimeFlips)) : 0;
  let index = 0;
  for (let i = MILESTONES.length - 1; i >= 0; i--) {
    if (flips >= MILESTONES[i].threshold) {
      index = i;
      break;
    }
  }
  const current = MILESTONES[index];
  const next = MILESTONES[index + 1] ?? null;
  if (!next) return { current, next: null, pctToNext: 100, toNext: 0 };
  const span = next.threshold - current.threshold;
  return {
    current,
    next,
    pctToNext: Math.min(99, Math.floor(((flips - current.threshold) / span) * 100)),
    toNext: next.threshold - flips,
  };
}
