"use client";

/**
 * P2.4 §5.4 - Known-words growth chart.
 *
 * Renders the user's daily knowledge snapshots (written on first login of
 * the day by f-api notify-login) as a hand-rolled bar row - one bar per
 * snapshot day, height proportional to the `known` count - in the same
 * idiom as the EpubStatsPanel "Last 14 days" section.
 *
 * Rows written under definition v2 (one tier rule,
 * every deck read scoped to its language) carry def "v2"; where the window
 * crosses from older rows to v2 rows the chart marks the step, and the weekly
 * change is not computed across it (a jump in counting is not growth).
 *
 * Renders nothing for anonymous users or while snapshots are unavailable.
 */
import { useEffect, useState } from "react";
import { ChartBarIcon } from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest } from "@/utils/api";

interface Snapshot {
  date: string;
  known: number;
  learning: number;
  seen?: number;
  familiar?: number;
  mastered?: number;
  /** Definition version; absent on rows from before v2. */
  def?: string;
}

interface KnowledgeGrowthChartProps {
  idToken: string;
  lang?: "jp";
}

/** Index of the first v2 row that follows an older row, or -1 when the window holds no such step. */
export function definitionStep(snapshots: readonly Pick<Snapshot, "def">[]): number {
  for (let i = 1; i < snapshots.length; i++) {
    if (snapshots[i].def === "v2" && snapshots[i - 1].def !== "v2") return i;
  }
  return -1;
}

const MAX_BAR_PX = 56; // matches the EpubStatsPanel bar-row idiom (h-20 track)

export default function KnowledgeGrowthChart({ idToken, lang = "jp" }: KnowledgeGrowthChartProps) {
  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);

  useEffect(() => {
    if (!idToken) return;
    let cancelled = false;
    makeAuthenticatedRequest("GET", `/f-api/v1/knowledge-snapshots?days=90${lang === "jp" ? "" : `&lang=${lang}`}`, idToken)
      .then((data) => {
        if (!cancelled) {
          setSnapshots(Array.isArray(data?.snapshots) ? data.snapshots : []);
        }
      })
      .catch(() => {
        /* stay hidden when snapshots are unavailable */
      });
    return () => {
      cancelled = true;
    };
  }, [idToken, lang]);

  if (!idToken || snapshots === null) return null;

  const latest = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
  const step = definitionStep(snapshots);

  // "+N this week": latest vs the closest snapshot at least 7 days older,
  // never across a change in how words are counted.
  let weekDelta: number | null = null;
  if (latest) {
    const cutoff = new Date(`${latest.date}T00:00:00Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - 7);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    const baseline = [...snapshots].reverse().find((s) => s.date <= cutoffStr);
    if (baseline && (baseline.def === "v2") === (latest.def === "v2")) weekDelta = latest.known - baseline.known;
  }

  const maxKnown = Math.max(...snapshots.map((s) => s.known), 1);
  // Direct value label goes on the latest of the max-value bars.
  let labelIdx = 0;
  snapshots.forEach((s, i) => {
    if (s.known >= snapshots[labelIdx].known) labelIdx = i;
  });

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <ChartBarIcon className="w-5 h-5 mr-2" />
          Known words
        </h3>
        {weekDelta !== null && (
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${
              weekDelta > 0
                ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
                : "bg-gray-50 dark:bg-[#2e3440] text-gray-600 dark:text-[#d8dee9]"
            }`}
          >
            {weekDelta >= 0 ? `+${weekDelta}` : weekDelta} this week
          </span>
        )}
      </div>
      <div className="px-4 py-5 sm:p-6">
        {snapshots.length < 2 ? (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            Your growth chart starts tomorrow - snapshots are taken daily.
          </p>
        ) : (
          <>
          <div
            className="flex items-end gap-[2px] h-20"
            role="img"
            aria-label={`Known words per day, ${snapshots.length} snapshots, latest ${latest?.known}`}
          >
            {snapshots.map((s, i) => {
              const date = new Date(`${s.date}T00:00:00`);
              const label = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
              // Date labels at weekly intervals, anchored on the latest bar.
              const showDate = (snapshots.length - 1 - i) % 7 === 0;
              return (
                <div
                  key={s.date}
                  className={`flex-1 flex flex-col items-center gap-1 min-w-0 ${
                    i === step ? "self-stretch justify-end border-l border-dashed border-gray-300 dark:border-[#4c566a]" : ""
                  }`}
                >
                  {i === labelIdx && (
                    <span className="text-[9px] leading-none text-gray-500 dark:text-[#81a1c1] tabular-nums whitespace-nowrap">
                      {s.known.toLocaleString()}
                    </span>
                  )}
                  <div
                    title={`${label} · ${s.known.toLocaleString()} known`}
                    className="w-full rounded-t-[3px] bg-[#5e81ac] dark:bg-[#88c0d0] min-h-[2px]"
                    style={{ height: `${Math.max(4, (s.known / maxKnown) * MAX_BAR_PX)}px` }}
                  />
                  <span className="h-[9px] text-[9px] leading-none text-gray-400 dark:text-[#81a1c1] whitespace-nowrap">
                    {showDate ? label : ""}
                  </span>
                </div>
              );
            })}
          </div>
          {step > 0 && (
            <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">
              Counting changed on{" "}
              {new Date(`${snapshots[step].date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })} (dashed
              line): each language now counts only its own cards.
            </p>
          )}
          </>
        )}
      </div>
    </div>
  );
}
