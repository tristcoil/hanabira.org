"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RectangleStackIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";

/**
 * Kanji collection tile (W5.3) - "Kanji collected: K / T" with thin
 * per-JLPT-level progress bars. Data from GET /f-api/v1/collection-progress
 * (denominators = standard JLPT list totals, hardcoded server-side).
 */

interface LevelProgress {
  total: number;
  known: number;
  learning: number;
}

interface CollectionProgress {
  byPtag: Record<string, LevelProgress>;
  known: number;
  learning: number;
}

const LEVELS = ["JLPT_N5", "JLPT_N4", "JLPT_N3", "JLPT_N2", "JLPT_N1"];

export default function KanjiCollectionCard() {
  const [data, setData] = useState<CollectionProgress | null>(null);
  const [state, setState] = useState<"loading" | "anonymous" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) {
          if (!cancelled) setState("anonymous");
          return;
        }
        const res = await makeAuthenticatedRequest(
          "GET",
          "/f-api/v1/collection-progress?collection=kanji",
          token
        );
        if (cancelled) return;
        if (res?.byPtag) {
          setData(res);
          setState("ready");
        } else {
          setState("error");
        }
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "error") return null;

  const totals = data
    ? LEVELS.reduce(
        (acc, lvl) => {
          const lp = data.byPtag[lvl];
          if (lp) {
            acc.known += lp.known;
            acc.total += lp.total;
          }
          return acc;
        },
        { known: 0, total: 0 }
      )
    : null;
  const empty = data ? data.known + data.learning === 0 : false;

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <RectangleStackIcon className="w-5 h-5 mr-2" />
          Kanji collection
          {state === "loading" && (
            <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading…</span>
          )}
        </h3>
        <Link
          href="/kanji"
          className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
        >
          View kanji →
        </Link>
      </div>
      <div className="px-4 py-5 sm:p-6">
        {state === "anonymous" && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            Could not load your kanji collection.
          </p>
        )}
        {state === "ready" && empty && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            No kanji collected yet - start a kanji flashcard deck to begin your collection.
          </p>
        )}
        {state === "ready" && data && totals && !empty && (
          <>
            <p className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
              Kanji collected:{" "}
              <span className="tabular-nums">
                {totals.known.toLocaleString()} / {totals.total.toLocaleString()}
              </span>
            </p>
            {data.learning > 0 && (
              <p className="mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">
                {data.learning.toLocaleString()} more in progress
              </p>
            )}
            <div className="mt-4 space-y-2">
              {LEVELS.map((lvl) => {
                const lp = data.byPtag[lvl];
                if (!lp) return null;
                const complete = lp.total > 0 && lp.known >= lp.total;
                const pct = lp.total ? Math.min(100, (lp.known / lp.total) * 100) : 0;
                return (
                  <div key={lvl} className="flex items-center gap-3">
                    <span
                      className={`w-7 shrink-0 text-xs font-semibold ${
                        complete
                          ? "text-green-700 dark:text-[#a3be8c]"
                          : "text-gray-500 dark:text-[#81a1c1]"
                      }`}
                    >
                      {lvl.replace("JLPT_", "")}
                    </span>
                    <div className="flex-1 h-1.5 rounded-full bg-gray-200 dark:bg-[#434c5e] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          complete
                            ? "bg-green-500 dark:bg-[#a3be8c]"
                            : "bg-indigo-600 dark:bg-[#5e81ac]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span
                      className={`w-20 shrink-0 inline-flex items-center justify-end gap-1 text-xs tabular-nums ${
                        complete
                          ? "text-green-700 dark:text-[#a3be8c]"
                          : "text-gray-500 dark:text-[#81a1c1]"
                      }`}
                    >
                      {complete && <CheckCircleIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                      {lp.known} / {lp.total}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
