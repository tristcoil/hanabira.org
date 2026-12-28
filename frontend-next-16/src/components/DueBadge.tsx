"use client";

import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { BoltIcon } from "@heroicons/react/24/solid";
import { REVIEW_HREF, reviewDebt, useSrsDue } from "@/hooks/useSrsDue";

/**
 * Compact review-debt chip for the global nav. Renders nothing when there is
 * nothing due (absence is the reward) or for anonymous visitors. The number is
 * reviewDebt(): the flashcards due, the same as the phone nav badge,
 * the SRS page hero and the daily push.
 */
export default function DueBadge() {
  useUser();
  const { data } = useSrsDue();
  const debt = reviewDebt(data);
  const due = debt.total;

  if (due === 0) return null;

  const tint =
    due >= 200
      ? "bg-red-50 text-red-600 hover:bg-red-100 dark:bg-[#bf616a]/20 dark:text-[#bf616a] dark:hover:bg-[#bf616a]/30"
      : "bg-yellow-50 text-yellow-700 hover:bg-yellow-100 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b] dark:hover:bg-[#ebcb8b]/40";

  return (
    <Link
      href={REVIEW_HREF}
      aria-label={`${due} flashcard reviews due`}
      title={`${due} flashcard reviews due`}
      className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium tabular-nums transition-colors ${tint}`}
    >
      <BoltIcon className="h-3.5 w-3.5" aria-hidden="true" />
      {due > 99 ? "99+" : due}
    </Link>
  );
}
