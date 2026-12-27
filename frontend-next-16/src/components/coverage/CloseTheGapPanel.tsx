"use client";

/**
 * "Close the gap" - the action half of the coverage engine
 * (BEST_ON_MARKET_INSIGHTS §2).
 *
 * Given any content item's word-frequency list, this shows the smallest set of
 * words that lifts it to the user's personal comprehensibility band and adds
 * them to the SRS in one click. Coverage stops being a metric and becomes a
 * plan: study these 12 words, then watch.
 *
 * Bonsai: the projected jump ("78% → 94%") is the single hero element. The word
 * list is deferred behind a disclosure, and every other detail is muted.
 *
 * Works in every study language (Knowledge Everywhere P8): the learner's
 * known words, the corpus reach, glosses and the add path all follow `lang`.
 */

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowTrendingUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  SparklesIcon,
  CheckCircleIcon,
  SpeakerWaveIcon,
  AcademicCapIcon,
} from "@heroicons/react/24/outline";
import { computeCoverage } from "@/features/coverage/coverage";
import { getKnownWords } from "@/features/coverage/knownWords";
import { planGap, fetchReach, isPoorCardCandidate, type GapPlan } from "@/features/coverage/gap";
import {
  commitBulkKnown,
  makeBatchId,
  refreshCoverageSnapshot,
  undoBatch,
} from "@/features/knowledge/headStart";
import { getPersonalIdealPct } from "@/features/knowledge/comprehensibility";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { recordCoveragePlan } from "@/features/coverage/itemCoverage";
import { useToast } from "@/components/ui/ToastProvider";
import { API_LANG, type StudyLang } from "@/lib/studyLang";
import { lookupGlosses } from "@/features/readiness/lookup";
import { addGapWords } from "./addGapWords";

/** Per-language parts of the panel. */
const LANG_UI: Record<
  StudyLang,
  {
    /** The headword. */
    word: (word: string) => ReactNode;
    /** The reading under it. */
    reading: (reading: string) => ReactNode;
    /** The word's audio button, or null when there is no clip source. */
    audio: ((word: string, reading?: string) => ReactNode) | null;
    /** Where "Study them now" goes after the add. */
    studyHref: string;
    /** Offer "Mark all as known" (commitBulkKnown writes this language's status store). */
    harvest: boolean;
    /** Where the bulk mark can be undone later (My Knowledge lists Japanese batches only). */
    undoHint: string;
  }
> = {
  ja: {
    word: (w) => <span lang="ja">{w}</span>,
    reading: (r) => <span lang="ja">{r}</span>,
    audio: (w) => <JapaneseAudioButton word={w} />,
    studyHref: "/japanese/flashcards?deck=words&p_tag=coverage_gap",
    harvest: true,
    undoHint: "Undo below, or later from My Knowledge.",
  },
};

function JapaneseAudioButton({ word }: { word: string }) {
  return (
    <button
      type="button"
      aria-label={`Play audio for ${word}`}
      onClick={() => {
        new Audio(`/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`).play().catch(() => {});
      }}
      className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
    >
      <SpeakerWaveIcon className="w-4 h-4" />
    </button>
  );
}

interface Props {
  /** [word, occurrences] for this content item. */
  words: [string, number][];
  /** Total token count the percentages are computed against. */
  totalTokens: number;
  /** Human label used in copy and toasts, e.g. the video or chapter title. */
  contentLabel: string;
  /** Stable id stored as the SRS s_tag so cards trace back to their source. */
  contentId: string;
  /** "video" | "book" | "reading" - only used for copy. */
  contentType?: string;
  className?: string;
  /** Human title stored on the plan for notification copy. Optional - the
   *  parser video flow genuinely has none; `contentLabel` ("this video") is
   *  grammar for sentences, never a title, so it is not used as a fallback. */
  contentTitle?: string;
  /** The content's study language (default Japanese). */
  lang?: StudyLang;
}

interface Meaning {
  reading?: string;
  gloss?: string;
}

export default function CloseTheGapPanel({
  words,
  totalTokens,
  contentLabel,
  contentId,
  contentType = "content",
  className = "",
  contentTitle,
  lang = "ja",
}: Props) {
  const { showToast } = useToast();
  const ui = LANG_UI[lang];
  const [plan, setPlan] = useState<GapPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [meanings, setMeanings] = useState<Record<string, Meaning>>({});
  // §7 session harvest: the FULL unknown lemma list (topUnknown caps at 50),
  // the current coverage for the no-plan render, and the harvest lifecycle.
  const [unknownWords, setUnknownWords] = useState<string[]>([]);
  const [currentPctState, setCurrentPctState] = useState(0);
  const [harvest, setHarvest] = useState<
    { step: "idle" } | { step: "confirm" } | { step: "busy" } | { step: "done"; batchId: string; marked: number }
  >({ step: "idle" });
  const [refreshKey, setRefreshKey] = useState(0);

  const idealPct = useMemo(() => getPersonalIdealPct(), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) {
          if (!cancelled) setPlan(null);
          return;
        }
        const kw = await getKnownWords(token, API_LANG[lang]);
        const coverage = computeCoverage(words, totalTokens, kw);
        if (!cancelled) {
          setCurrentPctState(coverage.tokenPct);
          // Everything the learner does not know in this content - the
          // harvest set. Explicit prior statuses are protected server-side
          // by skipExisting, so this only needs the noise filter.
          setUnknownWords(
            words
              .filter(
                ([w]) =>
                  !kw.known.has(w) &&
                  !kw.learning.has(w) &&
                  !isPoorCardCandidate(w)
              )
              .map(([w]) => w)
          );
        }
        // Portfolio value: rank candidates by how much of the whole library
        // they unlock, not just this item. Degrades to local frequency if the
        // corpus is unavailable.
        const reachData = await fetchReach(coverage.topUnknown.map(([w]) => w), API_LANG[lang]);
        if (!cancelled) {
          setPlan(
            planGap(
              coverage,
              totalTokens,
              idealPct,
              reachData?.reach,
              reachData?.corpusDocs,
              kw.heat
            )
          );
        }
      } catch {
        if (!cancelled) setPlan(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [words, totalTokens, idealPct, refreshKey, lang]);

  // Meanings are only needed once the list is actually opened.
  useEffect(() => {
    if (!expanded || !plan) return;
    let cancelled = false;
    (async () => {
      const missing = plan.words
        .map((w) => w.word)
        .filter((w) => !(w in meanings))
        .slice(0, 25);
      if (missing.length === 0) return;
      const found = await lookupGlosses(missing, lang);
      if (!cancelled) {
        // every asked word gets an entry, so a gloss-less word is not asked again
        setMeanings((prev) => ({
          ...prev,
          ...Object.fromEntries(missing.map((w) => [w, found[w] ?? {}])),
        }));
      }
    })();
    return () => {
      cancelled = true;
    };
    // `meanings` intentionally omitted: it is the accumulator this effect writes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, plan, lang]);

  const addToSrs = useCallback(async () => {
    if (!plan) return;
    setAdding(true);
    try {
      const token = pickBestToken(await fetchTokensCached());
      if (!token) {
        showToast({
          type: "error",
          message: "Not ready yet",
          description: "Please try again in a moment.",
          duration: 10000,
        });
        return;
      }

      const res = await addGapWords(
        plan.words.map((w) => w.word),
        { lang, itemId: contentId, itemTitle: contentTitle, idToken: token }
      );
      const ok = res.added.length;

      // Remember the promise so the completion job can report back when the
      // learner has actually closed this gap (plan D1).
      if (ok > 0) {
        void recordCoveragePlan(token, {
          contentType,
          contentId,
          label: contentTitle,
          words: plan.words.map((w) => w.word),
          pctAtPlan: plan.currentPct,
          projectedPct: plan.projectedPct,
          lang,
        });
      }

      // addGapWords already told every knowledge cache (notifyWordStatusWritten).
      if (ok > 0) setAdded(true);
      showToast({
        type: ok > 0 ? "success" : "error",
        message:
          ok > 0
            ? `${ok} word${ok === 1 ? "" : "s"} added to your reviews`
            : "Could not add these words",
        description:
          ok > 0
            ? `Learn them and ${contentLabel} goes to about ${Math.round(plan.projectedPct)}%.`
            : "Please try again in a moment.",
        duration: ok > 0 ? 7000 : 10000,
      });
    } finally {
      setAdding(false);
    }
  }, [plan, contentId, contentType, contentLabel, contentTitle, showToast, lang]);

  const runHarvest = useCallback(async () => {
    if (unknownWords.length === 0) return;
    setHarvest({ step: "busy" });
    try {
      const token = pickBestToken(await fetchTokensCached());
      if (!token) {
        setHarvest({ step: "idle" });
        return;
      }
      const batchId = makeBatchId("understood");
      const res = await commitBulkKnown(
        token,
        unknownWords,
        batchId,
        `Understood ${contentType}: ${contentId.slice(0, 40)}`,
        lang
      );
      refreshCoverageSnapshot(token); // growth chart gets the point, fire-and-forget
      setHarvest({ step: "done", batchId, marked: res.updated });
      setRefreshKey((k) => k + 1);
      showToast({
        type: "success",
        message: `${res.updated.toLocaleString()} words marked as known`,
        description:
          res.skippedExisting > 0
            ? `${res.skippedExisting} kept the status you had set by hand.`
            : ui.undoHint,
        duration: 7000,
      });
    } catch {
      setHarvest({ step: "idle" });
      showToast({
        type: "error",
        message: "Could not mark these words",
        description: "Please try again in a moment.",
        duration: 10000,
      });
    }
  }, [unknownWords, contentType, contentId, showToast, lang, ui]);

  const undoHarvest = useCallback(async () => {
    if (harvest.step !== "done") return;
    try {
      const token = pickBestToken(await fetchTokensCached());
      if (!token) return;
      // The batch lives in the status store of the language it was marked in.
      await undoBatch(token, harvest.batchId, lang);
      setHarvest({ step: "idle" });
      setRefreshKey((k) => k + 1);
      showToast({ type: "info", message: "Import undone", duration: 7000 });
    } catch {
      /* batch stays undoable from My Knowledge */
    }
  }, [harvest, showToast, lang]);

  // Render when there is a plan to show OR a harvest to offer (an advanced
  // learner above their target still deserves the tail-cleanup action).
  if (loading || (!plan && unknownWords.length === 0 && harvest.step !== "done"))
    return null;

  const current = Math.round(plan ? plan.currentPct : currentPctState);
  const projected = plan ? Math.round(plan.projectedPct) : current;
  const count = plan ? plan.words.length : 0;

  return (
    <div
      className={`bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden ${className}`}
    >
      <div className="px-4 py-5 sm:p-6">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <SparklesIcon className="w-5 h-5 mr-2" />
          Close the gap
        </h3>

        {/* The bonsai: one number pair, given all the visual care. */}
        <div className="mt-4 flex flex-col items-center justify-center bg-gray-50 dark:bg-[#2e3440] rounded-lg p-6">
          <div className="flex items-baseline gap-3">
            {plan ? (
              <>
                <span className="text-3xl font-bold text-gray-400 dark:text-[#81a1c1]">
                  {current}%
                </span>
                <ArrowTrendingUpIcon className="w-5 h-5 text-gray-400 dark:text-[#81a1c1]" />
                <span className="text-5xl font-bold text-gray-900 dark:text-[#eceff4]">
                  {projected}%
                </span>
              </>
            ) : (
              <span className="text-5xl font-bold text-gray-900 dark:text-[#eceff4]">
                {current}%
              </span>
            )}
          </div>
          {!plan && (
            <p className="mt-3 text-sm text-center text-gray-700 dark:text-[#d8dee9]">
              {harvest.step === "done"
                ? `This ${contentType} is yours now.`
                : `You are past your sweet spot here - just ${unknownWords.length} word${
                    unknownWords.length === 1 ? "" : "s"
                  } you have not met.`}
            </p>
          )}
          {plan && plan.seenPct >= 1 && (
            <p className="mt-2 text-xs text-center text-gray-500 dark:text-[#81a1c1]">
              +{Math.round(plan.seenPct)}% already warming up from your flips
            </p>
          )}
          {plan && (
            <p className="mt-3 text-sm text-center text-gray-700 dark:text-[#d8dee9]">
              Learn{" "}
              <span className="font-semibold text-gray-900 dark:text-[#eceff4]">
                {count} word{count === 1 ? "" : "s"}
              </span>{" "}
              and you understand about {projected}% of this {contentType}.
            </p>
          )}
          {plan && !plan.reachesTarget && (
            <p className="mt-1 text-xs text-center text-gray-500 dark:text-[#81a1c1] italic">
              Your {Math.round(plan.targetPct)}% sweet spot needs more than one
              sitting - this is the biggest jump {count} words can buy.
            </p>
          )}
        </div>

        {plan && (added ? (
          // The loop closes here: study the words, then come straight back to
          // the thing you wanted to understand.
          <div className="mt-4 space-y-2">
            <p className="flex items-center justify-center gap-2 text-sm text-green-700 dark:text-[#a3be8c]">
              <CheckCircleIcon className="w-4 h-4" />
              Added to your reviews
            </p>
            <Link
              href={ui.studyHref}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium shadow-sm transition-all text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            >
              <AcademicCapIcon className="w-4 h-4" />
              Study them now
            </Link>
          </div>
        ) : (
          <button
            type="button"
            onClick={addToSrs}
            disabled={adding}
            className={`mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
              adding
                ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
            }`}
          >
            {adding ? "Adding…" : `Add ${count} word${count === 1 ? "" : "s"} to my reviews`}
          </button>
        ))}

        {/* Deferred tier: the actual list is one intentional step away. */}
        {plan && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="mt-3 w-full flex items-center justify-between text-xs text-gray-600 dark:text-[#88c0d0] hover:text-gray-900 dark:hover:text-[#eceff4] transition-colors"
            aria-expanded={expanded}
          >
            <span>{expanded ? "Hide the words" : "See which words"}</span>
            {expanded ? (
              <ChevronDownIcon className="w-4 h-4" />
            ) : (
              <ChevronRightIcon className="w-4 h-4" />
            )}
          </button>
        )}

        {plan && expanded && (
          <ul className="mt-3 divide-y divide-gray-200 dark:divide-[#4c566a] max-h-80 overflow-y-auto">
            {plan.words.map(({ word, count: count_, reachDocs, heat }) => (
              <li
                key={word}
                className="py-2 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="text-base text-gray-900 dark:text-[#eceff4]">
                      {ui.word(word)}
                    </span>
                    {meanings[word]?.reading && (
                      <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                        {ui.reading(meanings[word].reading!)}
                      </span>
                    )}
                  </div>
                  {meanings[word]?.gloss && (
                    <p className="text-xs text-gray-600 dark:text-[#d8dee9] line-clamp-1">
                      {meanings[word].gloss}
                    </p>
                  )}
                  {/* Already warming up - the cheapest words to convert. */}
                  {typeof heat === "number" && heat > 0 && (
                    <p className="text-xs text-[#d08770] dark:text-[#d08770]">
                      warming up{heat >= 6 ? " - nearly yours" : ""}
                    </p>
                  )}
                  {/* Portfolio value - the reason this word is worth a card. */}
                  {typeof reachDocs === "number" && reachDocs > 1 && (
                    <p className="text-xs text-gray-400 dark:text-[#81a1c1]">
                      also in {reachDocs.toLocaleString()} other{" "}
                      {reachDocs === 1 ? "video" : "videos"}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
                    ×{count_}
                  </span>
                  {ui.audio?.(word, meanings[word]?.reading)}
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* §7 session harvest - the exclusion-first inversion. The learner
            already tapped the words they didn't know; one action assumes the
            rest. skipExisting protects every hand-set status server-side. */}
        {harvest.step === "done" ? (
          <div className="mt-4 pt-3 border-t border-gray-200 dark:border-[#4c566a] flex items-center justify-between gap-3">
            <p className="text-xs text-gray-600 dark:text-[#d8dee9] flex items-center gap-1.5">
              <CheckCircleIcon className="w-4 h-4 text-green-700 dark:text-[#a3be8c]" />
              {harvest.marked.toLocaleString()} words marked as known
            </p>
            <button
              type="button"
              onClick={undoHarvest}
              className="text-xs text-gray-500 dark:text-[#81a1c1] hover:text-red-600 dark:hover:text-[#bf616a] transition-colors"
            >
              Undo
            </button>
          </div>
        ) : ui.harvest && unknownWords.length > 0 ? (
          <div className="mt-4 pt-3 border-t border-gray-200 dark:border-[#4c566a]">
            {harvest.step === "idle" && (
              <button
                type="button"
                onClick={() => setHarvest({ step: "confirm" })}
                className="w-full text-left text-xs text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9] transition-colors"
              >
                Already understood this {contentType}? Mark all{" "}
                {unknownWords.length.toLocaleString()} unknown words as known →
              </button>
            )}
            {(harvest.step === "confirm" || harvest.step === "busy") && (
              <div className="text-xs text-gray-600 dark:text-[#d8dee9]">
                <p>
                  Marks{" "}
                  <span className="font-semibold text-gray-900 dark:text-[#eceff4]">
                    {unknownWords.length.toLocaleString()} words
                  </span>{" "}
                  as known. Words you looked up or statused yourself keep their
                  status, and you can undo anytime.
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={harvest.step === "busy"}
                    onClick={runHarvest}
                    className={`inline-flex items-center px-3 py-1.5 rounded-md text-xs font-medium shadow-sm ${
                      harvest.step === "busy"
                        ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                        : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                    }`}
                  >
                    {harvest.step === "busy" ? "Marking…" : "Yes, I understood it"}
                  </button>
                  <button
                    type="button"
                    disabled={harvest.step === "busy"}
                    onClick={() => setHarvest({ step: "idle" })}
                    className="inline-flex items-center px-3 py-1.5 rounded-md text-xs border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
