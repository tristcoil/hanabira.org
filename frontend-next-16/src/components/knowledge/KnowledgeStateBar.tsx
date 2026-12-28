"use client";

/**
 * Latest daily knowledge snapshot as a stacked state-distribution bar, in the
 * one colour language every ULP surface uses (LEX_STATE_META).
 *
 * Extracted from the retired /japanese/brain page; now a Detailed stats row
 * on the dashboard's Progress tab. The counts come from the daily snapshot
 * job, not the live inventory: this answers "what does my vocabulary look
 * like" over time, where the Words tab's tiles answer "right now". Each
 * state chip opens the Words tab on the words in that state.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { makeAuthenticatedRequest } from "@/utils/api";
import { LEX_STATE_META } from "@/features/knowledge/stateStyles";
import type { LexState } from "@/features/knowledge/lexemeStates";
import { wordsHref, type WordsStatus } from "@/features/dashboard/shared/langTables";

interface Snapshot {
  date: string;
  known: number;
  learning: number;
  seen: number;
  familiar: number;
  mastered: number;
}

/** The Words tab's filter behind each state (it filters by tier: mastered is known, familiar is seen). */
const STATE_FILTER: Record<number, WordsStatus> = { 5: "known", 4: "known", 3: "learning", 2: "seen", 1: "seen" };

/** Stacked-bar segments, strongest state first. Snapshot `known` includes
 *  the mastered subset (see modules/login_streak.py), so subtract it. */
function distributionOf(s: Snapshot): { state: LexState; count: number }[] {
  return [
    { state: 5 as LexState, count: s.mastered },
    { state: 4 as LexState, count: Math.max(0, s.known - s.mastered) },
    { state: 3 as LexState, count: s.learning },
    { state: 2 as LexState, count: s.familiar },
    { state: 1 as LexState, count: s.seen },
  ];
}

export default function KnowledgeStateBar({ idToken }: { idToken: string }) {
  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);

  useEffect(() => {
    if (!idToken) return;
    let cancelled = false;
    makeAuthenticatedRequest("GET", "/f-api/v1/knowledge-snapshots?days=90", idToken)
      .then((data) => {
        if (!cancelled) setSnapshots(Array.isArray(data?.snapshots) ? data.snapshots : []);
      })
      .catch(() => {
        if (!cancelled) setSnapshots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [idToken]);

  const latest = snapshots && snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
  const dist = latest ? distributionOf(latest) : [];
  const total = dist.reduce((sum, d) => sum + d.count, 0);
  const segments = dist.filter((d) => total > 0 && d.count / total >= 0.01);

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
          Knowledge states
          {snapshots === null && (
            <span className="ml-2 text-sm text-blue-500 dark:text-[#88c0d0]">Loading…</span>
          )}
        </h3>
        {latest && (
          <span className="text-xs text-gray-400 dark:text-[#81a1c1]">as of {latest.date}</span>
        )}
      </div>
      <div className="px-4 py-5 sm:p-6">
        {snapshots !== null && (!latest || total === 0) && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            This appears after your first study day.
          </p>
        )}
        {latest && total > 0 && (
          <>
            <div
              className="flex h-3 w-full gap-[2px]"
              role="img"
              aria-label={`Knowledge state distribution across ${total.toLocaleString()} words`}
            >
              {segments.map((d) => (
                <div
                  key={d.state}
                  title={`${LEX_STATE_META[d.state].label} · ${d.count.toLocaleString()} (${Math.round(
                    (d.count / total) * 100
                  )}%)`}
                  className={`rounded-sm ${LEX_STATE_META[d.state].dot}`}
                  style={{ width: `${(d.count / total) * 100}%`, minWidth: "4px" }}
                />
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {dist
                .filter((d) => d.count > 0)
                .map((d) => (
                  <Link
                    key={d.state}
                    href={wordsHref({ status: STATE_FILTER[d.state] })}
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] ${LEX_STATE_META[d.state].chip}`}
                  >
                    {d.count.toLocaleString()} {LEX_STATE_META[d.state].label.toLowerCase()}
                  </Link>
                ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
