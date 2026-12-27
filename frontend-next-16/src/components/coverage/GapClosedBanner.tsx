"use client";

/**
 * "You closed the gap here" (plan D4).
 *
 * The payoff the whole coverage mechanic exists to deliver: the thing you
 * could not understand, you now can. It is deliberately in-app and requires no
 * notification channel - push opt-in must never gate the moment itself.
 *
 * Shown once. Seen state lives on the server, so finishing a plan on a laptop
 * and reopening the content on a phone does not replay the celebration.
 */

import { useEffect, useState } from "react";
import { SparklesIcon } from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest, fetchTokensCached, pickBestToken } from "@/utils/api";
import { isCoverageContentType } from "@/features/coverage/itemCoverage";
import ShareCardModal from "@/components/share/ShareCardModal";
import { COMPREHENSION_KINDS, type ComprehensionKind, type ShareCard } from "@/data/shareCards";

interface Props {
  contentType: string;
  contentId: string;
  className?: string;
}

interface CompletedPlan {
  pctAtPlan: number;
  projectedPct: number;
  pctAtCompletion: number | null;
  wordsKnownAtCompletion: number | null;
}

export default function GapClosedBanner({ contentType, contentId, className = "" }: Props) {
  const [plan, setPlan] = useState<CompletedPlan | null>(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!contentId || !isCoverageContentType(contentType)) return;
    let cancelled = false;

    (async () => {
      let token = "";
      try {
        token = pickBestToken(await fetchTokensCached());
      } catch {
        return;
      }
      if (!token) return; // plans are per account; anonymous visitors have none

      try {
        const res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/coverage-plan?contentType=${encodeURIComponent(contentType)}&contentId=${encodeURIComponent(contentId)}`,
          token
        );
        const p = res?.plan;
        if (cancelled || !p || p.status !== "complete" || p.seenAt) return;
        setPlan({
          pctAtPlan: p.pctAtPlan,
          projectedPct: p.projectedPct,
          pctAtCompletion: p.pctAtCompletion ?? null,
          wordsKnownAtCompletion: p.wordsKnownAtCompletion ?? null,
        });
        // Dismissed on view: the celebration is a moment, not a task.
        makeAuthenticatedRequest("POST", "/f-api/v1/coverage-plan/seen", token, {
          contentType,
          contentId,
        }).catch(() => {});
      } catch {
        /* no banner is the correct failure mode */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [contentType, contentId]);

  if (!plan) return null;

  // Prefer what the learner will actually see over what we projected when the
  // plan was made. Quoting a projection as if it were measured would be a lie
  // the very first time the two disagree.
  const now = Math.round(plan.pctAtCompletion ?? plan.projectedPct);
  const before = Math.round(plan.pctAtPlan);
  // Until the learner reopens the content there is no post-plan measurement,
  // so the number is the plan's projection - say so rather than pass it off.
  const isProjection = plan.pctAtCompletion === null;

  // The share card carries validated numbers and a whitelisted kind only -
  // never the title (see data/shareCards.ts). "subtitle" has no card noun.
  const kind = COMPREHENSION_KINDS.find((k) => k === contentType) as ComprehensionKind | undefined;
  const card: ShareCard | null =
    kind && now > before ? { type: "comprehension", pct: now, from: before, kind } : null;

  return (
    <>
      <div
        className={`flex items-start gap-2 rounded-md p-3 bg-green-50 dark:bg-[#a3be8c]/30 ${className}`}
        role="status"
      >
        <SparklesIcon className="w-5 h-5 shrink-0 text-green-700 dark:text-[#a3be8c]" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-green-700 dark:text-[#a3be8c]">
            You closed the gap here.
          </p>
          <p className="text-xs text-gray-700 dark:text-[#d8dee9] tabular-nums">
            {before}% → {isProjection ? "about " : ""}{now}%
            {plan.wordsKnownAtCompletion
              ? ` · ${plan.wordsKnownAtCompletion} word${plan.wordsKnownAtCompletion === 1 ? "" : "s"} you studied`
              : ""}
          </p>
        </div>
        {card && (
          <button
            type="button"
            onClick={() => setSharing(true)}
            className="shrink-0 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
          >
            Share →
          </button>
        )}
      </div>
      {sharing && card && <ShareCardModal cards={[card]} onClose={() => setSharing(false)} />}
    </>
  );
}
