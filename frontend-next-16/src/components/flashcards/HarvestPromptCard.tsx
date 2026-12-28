"use client";

import { useEffect, useState } from "react";
import { SparklesIcon, XMarkIcon } from "@heroicons/react/24/solid";
import { makeAuthedRequest } from "@/features/parser/auth";
import { userVocabUrl } from "@/features/parser/config";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { useToast } from "@/components/ui/ToastProvider";

interface HarvestCandidate {
  word: string;
  encounters: number;
  sources: number;
  topSource: string;
}

const MIN_CANDIDATES = 3;
const MAX_CHIPS = 5;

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
 * Familiar-word harvesting (blueprint §6.1): words the user keeps meeting in
 * real media but has never studied. "Add all" marks them seen through the
 * same /f-api/v1/user-vocabulary call the epub "Add top 20" flow uses, so
 * they immediately count toward coverage everywhere. Renders nothing while
 * anonymous, dismissed this week, or under 3 candidates.
 */
export default function HarvestPromptCard({ userId }: { userId: string }) {
  const { showToast } = useToast();
  const [candidates, setCandidates] = useState<HarvestCandidate[]>([]);
  const [visible, setVisible] = useState(false);
  const [adding, setAdding] = useState(false);

  const dismissKey = `harvestDismissed:${isoWeekKey()}`;

  useEffect(() => {
    if (!userId) return;
    try {
      if (window.localStorage.getItem(dismissKey)) return;
    } catch {
      /* ignore */
    }
    let cancelled = false;
    makeAuthedRequest("GET", "/f-api/v1/harvest-candidates?limit=20")
      .then((res) => {
        if (cancelled) return;
        const words: HarvestCandidate[] = Array.isArray(res?.words) ? res.words : [];
        if (words.length >= MIN_CANDIDATES) {
          setCandidates(words.slice(0, MAX_CHIPS));
          setVisible(true);
        }
      })
      .catch(() => {
        /* endpoint unavailable → card stays hidden */
      });
    return () => {
      cancelled = true;
    };
  }, [userId, dismissKey]);

  const dismiss = () => {
    try {
      window.localStorage.setItem(dismissKey, "1");
    } catch {
      /* ignore */
    }
    setVisible(false);
  };

  const addAll = async () => {
    if (adding || candidates.length === 0) return;
    setAdding(true);
    try {
      // Same mechanism as the epub stats panel "Add top 20 words" flow.
      for (const c of candidates) {
        await makeAuthedRequest("POST", userVocabUrl, {
          userId,
          original: c.word,
          dictionary: c.word,
          furigana: "",
          status: "seen",
        });
      }
      notifyWordStatusWritten();
      showToast({
        type: "success",
        message: `${candidates.length} words added`,
        description: "Marked as seen - they now count toward your knowledge everywhere.",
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

  if (!visible || candidates.length === 0) return null;

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4 shadow dark:border-[#4c566a] dark:bg-[#3b4252] dark:shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-purple-50 dark:bg-[#b48ead]/30">
            <SparklesIcon className="h-5 w-5 text-purple-600 dark:text-[#b48ead]" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 dark:text-[#eceff4]">
              You keep running into these
            </p>
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              Met again and again in your reading and watching - never studied.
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
        {candidates.map((c) => (
          <span
            key={c.word}
            lang="ja"
            title={`Seen ${c.encounters}×${c.topSource ? ` · mostly in ${c.topSource}` : ""}`}
            className="inline-flex items-center rounded-md bg-gray-50 px-2.5 py-1 text-sm text-gray-900 dark:bg-[#2e3440] dark:text-[#eceff4]"
          >
            {c.word}
            <span className="ml-1.5 text-xs text-gray-500 dark:text-[#81a1c1]">
              ×{c.encounters}
            </span>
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
          {adding ? "Marking…" : `Mark all ${candidates.length} as seen`}
        </button>
      </div>
    </section>
  );
}
