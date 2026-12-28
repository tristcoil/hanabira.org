"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LockOpenIcon } from "@heroicons/react/24/outline";
import { XMarkIcon } from "@heroicons/react/24/solid";
import {
  fetchTokensCached,
  pickBestToken,
  makeAuthenticatedRequest,
} from "@/utils/api";
import { makeAuthedRequest } from "@/features/parser/auth";
import { userVocabUrl } from "@/features/parser/config";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { useToast } from "@/components/ui/ToastProvider";

interface AlmostReadableWord {
  word: string;
  jlpt: string;
  kanji: string[];
}

interface AlmostReadableData {
  words: AlmostReadableWord[];
  knownKanji: number;
}

const MIN_RESULTS = 3;
const MAX_CHIPS = 6;
const FETCH_LIMIT = 30;

/** Session cache shared by both variants - one fetch per page load. */
let cache: Promise<AlmostReadableData | null> | null = null;

function fetchAlmostReadable(): Promise<AlmostReadableData | null> {
  if (!cache) {
    cache = (async () => {
      const token = pickBestToken(await fetchTokensCached());
      if (!token) {
        cache = null; // anonymous - retry on a later mount
        return null;
      }
      const res = await makeAuthenticatedRequest(
        "GET",
        `/f-api/v1/almost-readable?limit=${FETCH_LIMIT}`,
        token
      );
      if (!res || !Array.isArray(res.words)) return null;
      return {
        words: res.words as AlmostReadableWord[],
        knownKanji: Number(res.knownKanji) || 0,
      };
    })().catch(() => {
      cache = null; // endpoint unavailable - retry on a later mount
      return null;
    });
  }
  return cache;
}

/** ISO week key (YYYY-WW) - the dismissal window re-offers weekly. */
function isoWeekKey(): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-${String(week).padStart(2, "0")}`;
}

/**
 * "Almost readable" (§3a): tanoswords whose every kanji the user already
 * knows but the word itself is unlearned - reading is pre-solved, so these
 * are the cheapest new words available.
 *
 * variant="hub"   - flashcards-hub prompt card with word chips and an
 *                   add-all button (same user-vocabulary mechanism as
 *                   HarvestPromptCard). Hidden while anonymous, dismissed
 *                   this week, or under 3 results.
 * variant="compact" - compact stat card linking to the hub, used by the
 *                     dashboard's Detailed stats (Kanji collection).
 */
export default function AlmostReadableCard({
  variant,
  userId = "",
}: {
  variant: "hub" | "compact";
  userId?: string;
}) {
  const { showToast } = useToast();
  const [data, setData] = useState<AlmostReadableData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [adding, setAdding] = useState(false);

  const dismissKey = `almostReadableDismissed:${isoWeekKey()}`;

  useEffect(() => {
    if (variant === "hub") {
      try {
        if (window.localStorage.getItem(dismissKey)) {
          setDismissed(true);
          setLoading(false);
          return;
        }
      } catch {
        /* ignore */
      }
    }
    let cancelled = false;
    fetchAlmostReadable().then((d) => {
      if (!cancelled) {
        setData(d);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [variant, dismissKey]);

  const chips = (data?.words ?? []).slice(0, MAX_CHIPS);

  const dismiss = () => {
    try {
      window.localStorage.setItem(dismissKey, "1");
    } catch {
      /* ignore */
    }
    setDismissed(true);
  };

  const addAll = async () => {
    if (adding || chips.length === 0) return;
    setAdding(true);
    try {
      // Same mechanism as HarvestPromptCard / the epub "Add top 20" flow.
      for (const w of chips) {
        await makeAuthedRequest("POST", userVocabUrl, {
          userId,
          original: w.word,
          dictionary: w.word,
          furigana: "",
          status: "seen",
        });
      }
      cache = null; // added words are no longer candidates
      notifyWordStatusWritten();
      showToast({
        type: "success",
        message: `${chips.length} words added`,
        description:
          "Marked as seen - they now count toward your knowledge everywhere.",
        duration: 7000,
      });
      dismiss();
    } catch {
      showToast({
        type: "error",
        message: "Could not add words",
        description: "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setAdding(false);
    }
  };

  if (variant === "compact") {
    // Hidden while anonymous / endpoint unavailable (matches KanjiCollectionCard).
    if (!loading && data === null) return null;
    const count = data?.words.length ?? 0;
    return (
      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
        <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
          <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
            <LockOpenIcon className="w-5 h-5 mr-2" />
            Almost readable
            {loading && (
              <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading…</span>
            )}
          </h3>
          <Link
            href="/japanese/flashcards"
            className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
          >
            View flashcards →
          </Link>
        </div>
        <div className="px-4 py-5 sm:p-6">
          {!loading && count === 0 && (
            <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
              No words within reach yet - kanji you master will unlock words here.
            </p>
          )}
          {!loading && count > 0 && (
            <>
              <p className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                {count >= FETCH_LIMIT ? `${FETCH_LIMIT}+` : count} words within reach
              </p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">
                You already know every kanji in them - pick them up on the flashcards hub.
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  // Hub variant - hidden while anonymous, dismissed this week, or under 3 results.
  if (loading || dismissed || !data || data.words.length < MIN_RESULTS) return null;

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4 shadow dark:border-[#4c566a] dark:bg-[#3b4252] dark:shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-green-50 dark:bg-[#a3be8c]/30">
            <LockOpenIcon className="h-5 w-5 text-green-700 dark:text-[#a3be8c]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
              Almost readable ({data.words.length >= FETCH_LIMIT ? `${FETCH_LIMIT}+` : data.words.length})
            </p>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              You already know every kanji in these words.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss until next week"
          className="-m-2 flex-shrink-0 rounded-lg p-2 text-gray-400 transition-colors hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]"
        >
          <XMarkIcon className="h-5 w-5" />
        </button>
      </div>

      {/* Chips, then the action at the row's end: a secondary button - the
          page's one filled button is the review hero's. */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {chips.map((w) => (
          <span
            key={w.word}
            lang="ja"
            title={`Kanji you know: ${w.kanji.join(" ")} · JLPT ${w.jlpt}`}
            className="inline-flex items-center rounded-md bg-gray-50 px-2.5 py-1 text-sm text-gray-900 dark:bg-[#2e3440] dark:text-[#eceff4]"
          >
            {w.word}
            <span className="ml-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">{w.jlpt}</span>
          </span>
        ))}
        <button
          type="button"
          onClick={addAll}
          disabled={adding}
          className={`ml-auto inline-flex min-h-[40px] items-center justify-center rounded-md border px-3 text-sm font-medium transition-colors ${
            adding
              ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#81a1c1]"
              : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a] dark:focus:ring-[#88c0d0] dark:focus:ring-offset-[#3b4252]"
          }`}
        >
          {adding ? "Marking…" : `Mark ${chips.length} as seen`}
        </button>
      </div>
    </section>
  );
}
