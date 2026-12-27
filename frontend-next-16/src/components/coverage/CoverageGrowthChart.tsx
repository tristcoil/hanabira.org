"use client";

/**
 * Coverage growth over time (BEST_ON_MARKET_INSIGHTS §2).
 *
 * "Three months ago you understood 41% of Japanese, today 78%." Streaks measure
 * obedience; this measures comprehension, which is the stated mission - and it
 * is the one progress chart no competitor can draw, because it needs both a
 * knowledge profile and a corpus to measure against.
 *
 * Form: one measure over time -> line chart, with the current value as a hero
 * number above it (the bonsai). One series, so no legend - the title names it;
 * the latest point is direct-labelled instead. Grid and axes stay recessive,
 * pointing or dragging (mouse, pen or finger) reads a day, and a table view
 * carries the same data for screen readers and for the colorblind case.
 *
 * Two uses: with `data` (Progress › Understanding, which owns the one
 * coverage-history response) it draws only the chart; with `idToken` it is a
 * standalone card that fetches its own history. The plot stretches to its
 * box with non-scaling strokes, and every label is HTML at 12px, so nothing
 * shrinks to 5px on a phone the way SVG text in a scaled viewBox did.
 *
 * Series color is the design system's accent (indigo-600 / Nord #88c0d0). Nord
 * is a deliberately desaturated palette, so it does not clear the dataviz
 * chroma floor - that check governs telling *categorical hues apart*, which a
 * single-series line has no need of. Contrast against both surfaces passes,
 * which is the check that binds here, and CLAUDE.md forbids inventing hexes.
 */

import { useEffect, useId, useMemo, useState, type PointerEvent } from "react";
import { ArrowTrendingUpIcon, ChartBarIcon, TableCellsIcon } from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest } from "@/utils/api";
import {
  COVERAGE_ENDPOINT,
  COVERAGE_REFRESH_ENDPOINT,
  parseCoverageHistory,
  type CoverageHistory,
  type CoverageSnapshot,
} from "@/features/dashboard/progress/coverage";
import { formatDay } from "@/features/dashboard/progress/localDate";
import { iconBtn } from "@/features/dashboard/shared/ui";

interface Props {
  /** Standalone card: fetches coverage-history with this token. */
  idToken?: string;
  /** A coverage-history response the caller already holds: renders the chart (or its table) only. */
  data?: CoverageHistory;
  className?: string;
}

const MUTED = "text-gray-500 dark:text-[#81a1c1]";

// a brand-new account is snapshotted once per page session, not on every visit
let refreshTried = false;

function Dot({ x, y, large = false }: { x: number; y: number; large?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#4f46e5] ring-2 ring-white dark:bg-[#88c0d0] dark:ring-[#3b4252] ${large ? "h-2.5 w-2.5" : "h-2 w-2"}`}
      style={{ left: `${x}%`, top: `${y}%` }}
    />
  );
}

/** The line (or its table) for two or more snapshots. */
function CoveragePlot({ snapshots, className = "" }: { snapshots: CoverageSnapshot[]; className?: string }) {
  const [showTable, setShowTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const gradientId = useId();

  const geometry = useMemo(() => {
    const values = snapshots.map((s) => s.pct);
    const min = Math.min(...values);
    const max = Math.max(...values);
    // Pad the domain so a flat-ish line does not hug an edge, and never invert.
    const lo = Math.max(0, Math.floor(min - 2));
    const hi = Math.min(100, Math.ceil(max + 2));
    const span = hi - lo || 1;
    const n = snapshots.length;
    const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
    const y = (v: number) => 100 - ((v - lo) / span) * 100;
    const line = snapshots.map((s, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(s.pct)}`).join(" ");
    const area = `M0,100 ${snapshots.map((s, i) => `L${x(i)},${y(s.pct)}`).join(" ")} L100,100 Z`;
    // Three recessive gridlines is enough to read level without stripes.
    const ticks = Array.from(new Set([lo, Math.round((lo + hi) / 2), hi]));
    return { x, y, line, area, ticks };
  }, [snapshots]);

  const n = snapshots.length;
  const first = snapshots[0];
  const last = snapshots[n - 1];
  const hovered = hover !== null ? snapshots[hover] : null;

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = (e.clientX - rect.left) / rect.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1)))));
  };

  const hoverX = hover !== null ? geometry.x(hover) : 0;
  // keep the readout inside the plot at both ends
  const tipShift = hoverX < 25 ? "translate-x-0" : hoverX > 75 ? "-translate-x-full" : "-translate-x-1/2";

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-3">
        {/* Endpoint dates only - a tick per day would be stripes. */}
        <p className={`text-xs ${MUTED}`}>
          {formatDay(first.date, "short")} to {formatDay(last.date, "short")}
        </p>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          aria-pressed={showTable}
          aria-label={showTable ? "Show as a chart" : "Show as a table"}
          className={`${iconBtn} -mr-2`}
        >
          {showTable ? <ChartBarIcon className="h-5 w-5" aria-hidden="true" /> : <TableCellsIcon className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {showTable ? (
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Share of our Japanese videos in words you know, by date</caption>
            <thead className="sticky top-0 bg-white dark:bg-[#3b4252]">
              <tr className={`text-left text-xs ${MUTED}`}>
                <th scope="col" className="py-1.5 font-medium">
                  Date
                </th>
                <th scope="col" className="py-1.5 text-right font-medium">
                  Words you know
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-[#4c566a]">
              {[...snapshots].reverse().map((s) => (
                <tr key={s.date}>
                  <td className="py-1.5 text-gray-700 dark:text-[#d8dee9]">{formatDay(s.date, "long")}</td>
                  <td className="py-1.5 text-right tabular-nums text-gray-900 dark:text-[#eceff4]">{s.pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative mt-3 pl-9 pr-14">
          <div
            role="img"
            aria-label={`Words you know covered ${first.pct}% of our Japanese videos on ${formatDay(first.date, "long")} and ${last.pct}% on ${formatDay(last.date, "long")}`}
            className="relative h-36 cursor-crosshair touch-pan-y sm:h-40"
            onPointerDown={pick}
            onPointerMove={(e) => {
              if (e.pointerType === "mouse" || e.buttons > 0) pick(e);
            }}
            onPointerLeave={(e) => {
              // a finger's reading stays after it lifts; a mouse's goes with it
              if (e.pointerType === "mouse") setHover(null);
            }}
          >
            <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" className="[stop-color:#4f46e5] dark:[stop-color:#88c0d0]" stopOpacity="0.18" />
                  <stop offset="100%" className="[stop-color:#4f46e5] dark:[stop-color:#88c0d0]" stopOpacity="0" />
                </linearGradient>
              </defs>
              {/* Recessive grid - level reference, not decoration. */}
              {geometry.ticks.map((t) => (
                <line
                  key={t}
                  x1="0"
                  x2="100"
                  y1={geometry.y(t)}
                  y2={geometry.y(t)}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="1"
                  className="stroke-gray-200 dark:stroke-[#4c566a]"
                />
              ))}
              <path d={geometry.area} fill={`url(#${gradientId})`} />
              <path
                d={geometry.line}
                fill="none"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="stroke-[#4f46e5] dark:stroke-[#88c0d0]"
              />
              {hover !== null && (
                <line
                  x1={hoverX}
                  x2={hoverX}
                  y1="0"
                  y2="100"
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="1"
                  className="stroke-gray-300 dark:stroke-[#4c566a]"
                />
              )}
            </svg>

            {geometry.ticks.map((t) => (
              <span
                key={t}
                aria-hidden="true"
                className={`absolute right-full mr-2 -translate-y-1/2 text-xs tabular-nums ${MUTED}`}
                style={{ top: `${geometry.y(t)}%` }}
              >
                {t}
              </span>
            ))}

            {/* Direct label on the latest point - identity without a legend. */}
            <Dot x={geometry.x(n - 1)} y={geometry.y(last.pct)} />
            <span
              aria-hidden="true"
              className="absolute left-full ml-2 -translate-y-1/2 whitespace-nowrap text-xs font-semibold tabular-nums text-gray-900 dark:text-[#eceff4]"
              style={{ top: `${geometry.y(last.pct)}%` }}
            >
              {last.pct}%
            </span>

            {hovered && hover !== null && (
              <>
                <Dot x={hoverX} y={geometry.y(hovered.pct)} large />
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute -top-2 ${tipShift} whitespace-nowrap rounded-md border border-gray-200 bg-white px-2 py-1 text-xs shadow dark:border-[#4c566a] dark:bg-[#434c5e]`}
                  style={{ left: `${hoverX}%` }}
                >
                  <span className={MUTED}>{formatDay(hovered.date)}</span>{" "}
                  <span className="font-semibold tabular-nums text-gray-900 dark:text-[#eceff4]">{hovered.pct}%</span>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function CoverageGrowthChart({ idToken, data, className = "" }: Props) {
  const [own, setOwn] = useState<CoverageHistory | null>(null);
  const [loading, setLoading] = useState(!data);

  useEffect(() => {
    if (data || !idToken) return;
    let cancelled = false;
    (async () => {
      try {
        const history = parseCoverageHistory(await makeAuthenticatedRequest("GET", COVERAGE_ENDPOINT, idToken));
        if (cancelled || !history) return;
        setOwn(history);
        // A brand-new user has no snapshot yet - take one now so the card shows
        // a real number on first visit instead of an empty state.
        if (history.snapshots.length === 0 && history.latest === null && !refreshTried) {
          refreshTried = true;
          const fresh = await makeAuthenticatedRequest("POST", COVERAGE_REFRESH_ENDPOINT, idToken, {});
          if (!cancelled && typeof fresh?.pct === "number") setOwn({ ...history, latest: fresh.pct });
        }
      } catch {
        /* the card hides itself below */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [data, idToken]);

  if (data) return data.snapshots.length >= 2 ? <CoveragePlot snapshots={data.snapshots} className={className} /> : null;

  const shell = `bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden ${className}`;
  if (loading) {
    // static, at the card's final height: no pop-in, no pulse
    return <div className={`${shell} h-72`} aria-hidden="true" />;
  }
  // 0% is a real number (a new learner's first snapshot); only "no number at all" hides the card
  if (!own || (own.latest === null && own.snapshots.length === 0)) return null;

  const current = own.latest ?? own.snapshots[own.snapshots.length - 1].pct;
  const delta = own.delta7d;

  return (
    <div className={shell}>
      <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
          <ArrowTrendingUpIcon className="w-5 h-5 mr-2" aria-hidden="true" />
          Understanding
        </h3>
      </div>
      <div className="px-4 py-5 sm:p-6">
        {/* Hero: the number, not the chart. */}
        <div className="flex items-baseline gap-3">
          <span className="text-5xl font-bold text-gray-900 dark:text-[#eceff4] tabular-nums">{current}%</span>
          {delta !== null && delta !== 0 && (
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${
                delta > 0
                  ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
                  : "bg-gray-100 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9]"
              }`}
            >
              {delta > 0 ? "+" : ""}
              {delta} this week
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
          of what&apos;s said in our Japanese videos is in words you know · updated nightly
        </p>
        {own.snapshots.length < 2 ? (
          <p className={`mt-6 text-sm italic ${MUTED}`}>Your line appears after a few days.</p>
        ) : (
          <CoveragePlot snapshots={own.snapshots} className="mt-4" />
        )}
      </div>
    </div>
  );
}
