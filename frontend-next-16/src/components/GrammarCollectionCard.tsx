"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AcademicCapIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import type { GrammarStatus } from "@/features/knowledge/grammarStatus";

/**
 * Grammar tile (audit §3.A) - "K / T grammar points known" with thin
 * per-JLPT-level progress bars, mirroring KanjiCollectionCard. Data from
 * GET /f-api/v1/grammar-status (denominators = static grammars collection).
 */

const LEVELS = ["N5", "N4", "N3", "N2", "N1"];

export default function GrammarCollectionCard() {
  const [counts, setCounts] = useState<GrammarStatus["counts"] | null>(null);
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
        const res = await makeAuthenticatedRequest("GET", "/f-api/v1/grammar-status", token);
        if (cancelled) return;
        if (res?.counts?.byLevel) {
          setCounts(res.counts);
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

  const totals = counts
    ? LEVELS.reduce(
        (acc, lvl) => {
          const lp = counts.byLevel[lvl];
          if (lp) {
            acc.known += lp.known;
            acc.total += lp.total;
          }
          return acc;
        },
        { known: 0, total: 0 }
      )
    : null;
  const empty = counts ? counts.known + counts.learning === 0 : false;

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <AcademicCapIcon className="w-5 h-5 mr-2" />
          Grammar
          {state === "loading" && (
            <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading…</span>
          )}
        </h3>
        <Link
          href="/grammar-graph"
          className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
        >
          View grammar →
        </Link>
      </div>
      <div className="px-4 py-5 sm:p-6">
        {state === "anonymous" && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            Could not load your grammar progress.
          </p>
        )}
        {state === "ready" && empty && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            No grammar points studied yet - review a grammar flashcard deck to
            start this axis.
          </p>
        )}
        {state === "ready" && counts && totals && !empty && (
          <>
            <p className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
              <span className="tabular-nums">
                {totals.known.toLocaleString()} / {totals.total.toLocaleString()}
              </span>{" "}
              grammar points known
            </p>
            {counts.learning > 0 && (
              <p className="mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">
                {counts.learning.toLocaleString()} more in progress
              </p>
            )}
            <div className="mt-4 space-y-2">
              {LEVELS.map((lvl) => {
                const lp = counts.byLevel[lvl];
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
                      {lvl}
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
