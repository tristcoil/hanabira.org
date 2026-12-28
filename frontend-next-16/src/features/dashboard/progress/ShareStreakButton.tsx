"use client";

/**
 * Share from Your streak: the streak card and the Level card, built from the
 * server's numbers only (useStreak, useLevel). The old dashboard card shared
 * a device-local flip counter as "card reviews" and could publish
 * "JLPT N1 vocab: 0%"; neither number exists here.
 */

import { useState } from "react";
import { ShareIcon } from "@heroicons/react/24/outline";
import ShareCardModal from "@/components/share/ShareCardModal";
import type { ShareCard } from "@/data/shareCards";
import { iconBtn } from "../shared/ui";

export interface ShareStreakButtonProps {
  currentStreak: number;
  longestStreak: number;
  /** useLevel().data.level; 0 or null hides the Level card. */
  level: number | null;
  provenWords: number;
}

const MIN_STREAK = 3;
const MAX_LEVEL = 60;

/** The cards worth sharing: a streak of 3+ days, a Level of 1+. */
export function shareCards({ currentStreak, longestStreak, level, provenWords }: ShareStreakButtonProps): ShareCard[] {
  const cards: ShareCard[] = [];
  if (currentStreak >= MIN_STREAK) cards.push({ type: "streak", days: currentStreak, best: Math.max(longestStreak, currentStreak) });
  if (level !== null && level >= 1) {
    cards.push({ type: "level_up", level: Math.min(MAX_LEVEL, Math.floor(level)), words: Math.min(999_999, Math.max(1, provenWords)) });
  }
  return cards;
}

export default function ShareStreakButton(props: ShareStreakButtonProps) {
  const [open, setOpen] = useState(false);
  const cards = shareCards(props);
  if (cards.length === 0) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Share your streak and Level" className={iconBtn}>
        <ShareIcon className="h-5 w-5" aria-hidden="true" />
      </button>
      {open && <ShareCardModal cards={cards} onClose={() => setOpen(false)} />}
    </>
  );
}
