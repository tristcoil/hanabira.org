"use client";

import { useEffect, useRef, useState } from "react";
import {
  AcademicCapIcon,
  BoltIcon,
  BugAntIcon,
  CheckCircleIcon,
  ClockIcon,
  FireIcon,
  ScaleIcon,
} from "@heroicons/react/24/solid";
import { reviewDebt, useSrsDue } from "@/hooks/useSrsDue";
import { useStreak } from "@/hooks/useStreak";
import { useToast } from "@/components/ui/ToastProvider";
import FlashcardReviewModal from "./FlashcardReviewModal";
import RebalanceModal from "./RebalanceModal";
import { useReviewSession } from "./useReviewSession";

interface DueReviewHeroProps {
  userId: string;
  /** Needed by the rebalance ("spread them out") relief valve. */
  idToken: string;
  /** A session rated cards - counts kept outside useSrsDue (mining tiles) refetch. */
  onSessionClosed?: () => void;
}

const DECK_LABELS: Record<string, string> = {
  kanji: "Kanji",
  words: "Vocabulary",
  grammars: "Grammar",
  mining: "Mined",
};

/** Review-debt threshold above which the relief valves appear. */
const CATCH_UP_THRESHOLD = 150;

/** Tiny 7-day forecast bar chart (pure divs, no chart lib). */
function ForecastBars({ daily }: { daily: number[] }) {
  const max = Math.max(...daily, 1);
  const dayLabel = (i: number) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return d.toLocaleDateString(undefined, { weekday: "short" });
  };
  return (
    <div
      className="hidden items-end gap-1 sm:flex"
      role="img"
      aria-label={`Upcoming reviews over the next 7 days: ${daily.join(", ")}`}
    >
      {daily.map((n, i) => (
        <div key={i} className="flex flex-col items-center gap-0.5" title={`${dayLabel(i)}: ${n} reviews`}>
          <div className="flex h-8 w-2 items-end overflow-hidden rounded-sm bg-gray-100 dark:bg-[#2e3440]">
            <div
              className="w-full rounded-sm bg-indigo-400 dark:bg-[#88c0d0]"
              style={{ height: `${Math.max(n > 0 ? 12 : 0, (n / max) * 100)}%` }}
            />
          </div>
          <span className="text-[9px] leading-none text-gray-400 dark:text-[#81a1c1]">
            {dayLabel(i)[0]}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * "What should I do now?" strip at the top of the flashcards page:
 * due count + streak + 7-day forecast + one-click cross-deck review.
 * When review debt piles up (> 150 due) the relief valves appear inline:
 * the capped session already reviews the 50 oldest, and "spread them out"
 * rebalances the debt over the next days - debt must feel manageable.
 */
export default function DueReviewHero({ userId, idToken, onSessionClosed }: DueReviewHeroProps) {
  const { data, loading, refresh } = useSrsDue();
  const { data: streak } = useStreak();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [learnOpen, setLearnOpen] = useState(false);
  const [leechOpen, setLeechOpen] = useState(false);
  const [rebalanceOpen, setRebalanceOpen] = useState(false);
  // srs-review-queue returns due cards most-overdue first, so the capped
  // session is always the oldest debt.
  const session = useReviewSession({ kind: "queue", userId, limit: 50 }, reviewOpen);
  // Learning session: a deliberate bite-sized batch of never-studied cards
  // in curriculum order - pacing keeps today's enthusiasm from becoming
  // tomorrow's review wall.
  const learnSession = useReviewSession(
    { kind: "queue", userId, limit: 10, newOnly: true },
    learnOpen
  );
  const leechSession = useReviewSession(
    { kind: "queue", userId, limit: 30, leeches: true },
    leechOpen
  );
  const { showToast } = useToast();

  // Refresh counts after a session. The queues mix every deck, mined cards
  // included, so the mining tiles' summary refetches too when cards were rated.
  const afterSession = (s: typeof session) => {
    refresh();
    const { easy, medium, hard } = s.summary.rated;
    if (easy + medium + hard > 0) onSessionClosed?.();
  };

  const closeReview = () => {
    setReviewOpen(false);
    afterSession(session);
  };

  const closeLearn = () => {
    setLearnOpen(false);
    afterSession(learnSession);
  };

  const closeLeech = () => {
    setLeechOpen(false);
    afterSession(leechSession);
  };

  // Celebrate finishing the due queue - reviews also count toward the streak
  // (the session hook posts track-activity, which records today's login).
  const celebrated = useRef(false);
  useEffect(() => {
    if (!session.sessionDone) {
      celebrated.current = false;
      return;
    }
    const reviewed =
      session.summary.rated.easy + session.summary.rated.medium + session.summary.rated.hard;
    if (celebrated.current || !reviewOpen || reviewed === 0) return;
    celebrated.current = true;
    showToast({
      type: "success",
      message: "Reviews complete! 🎉",
      description: `${reviewed} card${reviewed !== 1 ? "s" : ""} reviewed - counted toward your daily streak.`,
      duration: 7000,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.sessionDone]);

  // Same-height skeleton while loading so the sections below don't jump
  // when the hero appears - first load only. useSrsDue reports loading on
  // every refetch too, and a session's end triggers one: swapping in the
  // skeleton then unmounted the review modals below, so the session recap
  // blinked out and remounted (re-running its achievement check).
  if (loading && !data) {
    // The hero's own shape - glyph + two lines, and the button (below on a
    // phone, beside on desktop) - so swapping in the real hero barely moves.
    return (
      <section
        className="rounded-lg border border-gray-200 bg-white p-4 shadow dark:border-[#4c566a] dark:bg-[#3b4252] dark:shadow-lg sm:p-5"
        aria-busy="true"
        aria-label="Loading your reviews"
      >
        <div className="flex animate-pulse flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 flex-shrink-0 rounded-xl bg-gray-100 dark:bg-[#2e3440]" />
            {/* title + the two meta lines (deck counts, forecast) */}
            <div className="space-y-2 py-0.5">
              <div className="h-6 w-48 rounded bg-gray-100 dark:bg-[#2e3440]" />
              <div className="h-3 w-56 max-w-full rounded bg-gray-100 dark:bg-[#2e3440]" />
              <div className="h-3 w-40 rounded bg-gray-100 dark:bg-[#2e3440]" />
            </div>
          </div>
          {/* forecast bars (desktop only, like the real ones), then the
              buttons: a full-width primary and a row of secondaries on a
              phone, one row on desktop */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
            <div className="hidden h-[50px] w-20 rounded bg-gray-100 dark:bg-[#2e3440] sm:block" />
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <div className="h-11 basis-full rounded-lg bg-gray-100 dark:bg-[#2e3440] sm:w-36 sm:basis-auto" />
              <div className="h-11 flex-1 rounded-lg bg-gray-100 dark:bg-[#2e3440] sm:hidden" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!data || data.total === 0) return null;

  // The headline is the same number as the top bar and phone nav badges.
  const debt = reviewDebt(data);
  const hasDue = data.due > 0;
  const anyDue = debt.total > 0;
  const newCards = data.newCards ?? 0;
  const heavyDebt = data.due > CATCH_UP_THRESHOLD;
  const streakDays = streak?.currentStreak ?? 0;
  const daily = data.forecastDaily;
  // The one filled button: Start review when cards are due, else Learn new.
  // On a phone it leads the stack at full width with the secondary buttons
  // side by side below it; on desktop it stays rightmost.
  const primaryCls = "order-first basis-full sm:order-last sm:basis-auto";
  const secondaryCls = "min-w-0 flex-1 sm:flex-none";

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4 shadow dark:border-[#4c566a] dark:bg-[#3b4252] dark:shadow-lg sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div
            className={`flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl ${
              anyDue
                ? "bg-yellow-50 dark:bg-[#ebcb8b]/30"
                : "bg-green-50 dark:bg-[#a3be8c]/30"
            }`}
          >
            {anyDue ? (
              <BoltIcon className="h-6 w-6 text-yellow-500 dark:text-[#ebcb8b]" />
            ) : (
              <CheckCircleIcon className="h-6 w-6 text-green-600 dark:text-[#a3be8c]" />
            )}
          </div>
          <div>
            <p className="flex flex-wrap items-center gap-x-2 text-lg font-medium text-gray-900 dark:text-[#eceff4]">
              {anyDue ? (
                <span>
                  <span className="font-bold">{debt.total.toLocaleString()}</span> review
                  {debt.total !== 1 ? "s" : ""} due
                </span>
              ) : (
                <span>All caught up!</span>
              )}
              {streakDays > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-yellow-50 px-2 py-0.5 text-xs font-medium text-yellow-700 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]">
                  <FireIcon className="h-3.5 w-3.5" aria-hidden />
                  {streakDays} day{streakDays !== 1 ? "s" : ""}
                </span>
              )}
            </p>
            {!anyDue && newCards > 0 && (
              <p className="mt-0.5 text-sm text-gray-600 dark:text-[#d8dee9]">
                {newCards.toLocaleString()} new card{newCards !== 1 ? "s" : ""} ready
                when you are - no rush.
              </p>
            )}
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-[#81a1c1]">
              {Object.entries(data.byDeck)
                .filter(([, info]) => info.due > 0)
                .map(([deck, info]) => (
                  <span key={deck}>
                    {DECK_LABELS[deck] ?? deck}: {info.due}
                  </span>
                ))}
              {hasDue && newCards > 0 && (
                <span>+ {newCards.toLocaleString()} new to learn</span>
              )}
              {data.forecast && (data.forecast.next24h > 0 || data.forecast.next7d > 0) && (
                <span className="inline-flex items-center gap-1">
                  <ClockIcon className="h-3.5 w-3.5" />
                  next 24h: {data.forecast.next24h} · next 7d: {data.forecast.next7d}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          {daily && daily.some((n) => n > 0) && <ForecastBars daily={daily} />}
          <div className="flex flex-wrap gap-2 sm:flex-nowrap sm:items-center">
            {typeof data.leeches === "number" && data.leeches > 0 && (
              <button
                onClick={() => setLeechOpen(true)}
                className={`${secondaryCls} inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a]`}
                title="Drill the cards you keep forgetting"
              >
                <BugAntIcon className="h-4 w-4 flex-shrink-0 text-red-400 dark:text-[#bf616a]" />
                {/* half-width on a phone: the short label keeps it one line */}
                <span className="sm:hidden">Leeches ({data.leeches})</span>
                <span className="hidden sm:inline">Leech trainer ({data.leeches})</span>
              </button>
            )}
            {newCards > 0 && (
              <button
                onClick={() => setLearnOpen(true)}
                className={`${hasDue ? secondaryCls : primaryCls} whitespace-nowrap ${
                  hasDue
                    ? "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a]"
                    : "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1] dark:focus:ring-[#88c0d0] dark:focus:ring-offset-[#3b4252]"
                }`}
                title="A small curriculum-ordered batch of cards you haven't studied yet"
              >
                <AcademicCapIcon
                  className={
                    hasDue ? "h-4 w-4 text-gray-400 dark:text-[#81a1c1]" : "h-4 w-4"
                  }
                />
                Learn {Math.min(newCards, 10)} new
              </button>
            )}
            {hasDue && (
              <button
                onClick={() => {
                  setReviewOpen(true);
                }}
                className={`${primaryCls} inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1] dark:focus:ring-[#88c0d0] dark:focus:ring-offset-[#3b4252]`}
              >
                <BoltIcon className="h-4 w-4" />
                {heavyDebt ? "Review 50 oldest" : "Start review"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Review-debt relief valve - replaces the former separate banner. */}
      {heavyDebt && (
        <div className="mt-3 flex flex-col gap-2 border-t border-gray-100 pt-3 dark:border-[#4c566a] sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
            That&apos;s a lot - you don&apos;t have to do them all today.
          </p>
          <button
            onClick={() => setRebalanceOpen(true)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a]"
          >
            <ScaleIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" />
            Spread them out
          </button>
        </div>
      )}

      <FlashcardReviewModal
        isOpen={reviewOpen}
        onClose={closeReview}
        session={session}
        title="Due cards"
        emptyState={
          <p className="py-12 text-center italic text-gray-500 dark:text-[#81a1c1]">
            Nothing due right now - come back later!
          </p>
        }
      />

      <FlashcardReviewModal
        isOpen={learnOpen}
        onClose={closeLearn}
        session={learnSession}
        title="Learn new cards"
        emptyState={
          <p className="py-12 text-center italic text-gray-500 dark:text-[#81a1c1]">
            No new cards left - everything is already in rotation!
          </p>
        }
      />

      <FlashcardReviewModal
        isOpen={leechOpen}
        onClose={closeLeech}
        session={leechSession}
        title="Leech drill"
        emptyState={
          <p className="py-12 text-center italic text-gray-500 dark:text-[#81a1c1]">
            No leeches - nothing is slipping through!
          </p>
        }
      />

      <RebalanceModal
        isOpen={rebalanceOpen}
        onClose={() => setRebalanceOpen(false)}
        overdueCount={data.due}
        idToken={idToken}
      />
    </section>
  );
}
