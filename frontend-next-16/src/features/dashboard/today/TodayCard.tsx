"use client";

/**
 * The Today card: everything due today in urgency order, the streak in
 * words, exactly one filled button and a calm "Done for today". It reads the
 * same caches as the top-bar and bottom-nav badges (useSrsDue), so its
 * numbers agree with them. The study rows show a (static) skeleton while
 * loading. A brand-new account gets the welcome card instead.
 */

import { useId } from "react";
import { useDailyQuest, type FlipCounts } from "@/features/quest/useDailyQuest";
import { FLIP_STATS_ENDPOINT, flipCountsFor, parseFlipDays } from "@/features/today/flipCounts";
import { useTodayLoop } from "@/features/today/useTodayLoop";
import type { StudyLang } from "@/lib/studyLang";
import { useCached } from "../shared/cachedRequest";
import { langTables } from "../shared/langTables";
import { card, skeleton } from "../shared/ui";
import DoneState from "./DoneState";
import LeadRow from "./LeadRow";
import MediaWordsTodayRow from "./MediaWordsTodayRow";
import TodayChecklist from "./TodayChecklist";
import TodayHeader from "./TodayHeader";
import TodayRow from "./TodayRow";
import TodayStatusLine from "./TodayStatusLine";
import WelcomeCard from "./WelcomeCard";

export interface TodayCardProps {
  lang: StudyLang;
}

/** A failed flip-stats request hides the Flip cards chip rather than blocking the checklist. */
const NO_FLIPS: FlipCounts = { flips: 0, known: 0, active: false };

function StudyRowsSkeleton() {
  return (
    <div aria-hidden="true">
      {[0, 1].map((i) => (
        <div key={i} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 sm:px-6">
          <div className={`${skeleton} h-9 w-9 rounded-lg`} />
          <div className="flex-1 space-y-2">
            <div className={`${skeleton} h-3 w-2/3`} />
            <div className={`${skeleton} h-2.5 w-1/3`} />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function TodayCard({ lang }: TodayCardProps) {
  const titleId = useId();
  const loop = useTodayLoop({
    lang,
    reviewHref: langTables.reviewHref[lang],
    syncPath: true,
    videoFallback: true,
  });
  const flipStats = useCached(FLIP_STATS_ENDPOINT, { parse: parseFlipDays, maxAgeMs: 60_000 });
  const flipCounts = flipStats.data ? flipCountsFor(flipStats.data) : flipStats.error ? NO_FLIPS : null;
  const quest = useDailyQuest({ flipCounts });

  const welcome = loop.ready && !loop.started && !loop.reviewsError;
  if (welcome) return <WelcomeCard lang={lang} />;

  const done = quest.ready && quest.complete;
  // one filled button, and a finished day has none
  const leadFilled = !done;

  return (
    <section aria-labelledby={titleId} className={card}>
      <TodayHeader id={titleId} title="Today" />
      <TodayStatusLine />
      <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
        {loop.ready ? (
          loop.items.map((item) =>
            item.kind === "reviewsError" ? (
              <LeadRow key={item.key} item={item} onRetry={loop.retry} retrying={loop.reviewsLoading} />
            ) : item === loop.lead ? (
              <LeadRow key={item.key} item={item} filled={leadFilled} />
            ) : (
              <TodayRow key={item.key} item={item} />
            ),
          )
        ) : (
          <StudyRowsSkeleton />
        )}
        {loop.ready && <MediaWordsTodayRow lang={lang} />}
      </div>
      {quest.ready && (done ? <DoneState lang={lang} /> : <TodayChecklist quest={quest} lang={lang} />)}
    </section>
  );
}
