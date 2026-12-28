"use client";

/**
 * Progress › By tool (#tools): practice and the decks behind it. The practice
 * milestone (the old flip ranks, from the server's lifetime flip total) with
 * the whole ladder one tap away, the last 30 days by kind of activity, and
 * every flashcard deck as one split bar (known, learning, struggling, not
 * started). Decks come from useSrsDue, so they cost no request of their own.
 */

import { useState } from "react";
import { CheckIcon, Squares2X2Icon } from "@heroicons/react/24/outline";
import { useSrsDue } from "@/hooks/useSrsDue";
import { useCached } from "../shared/cachedRequest";
import { useRemembered } from "../shared/useRemembered";
import { textLinkXs } from "../plan/planUi";
import { card, cardBody, hashTarget, inset, muted, primaryText, secondaryText, sectionHeader, sectionTitle } from "../shared/ui";
import { deckRows, type DeckRow } from "./deckLabels";
import { MILESTONES, milestoneFor } from "./milestones";
import { LoadingLines } from "./states";
import { ACTIVITY_BREAKDOWN_ENDPOINT, kindTotals, parseBreakdown } from "./tools/activity";

export const FLIPS_ENDPOINT = "/f-api/v1/vocabulary-activity/stats?days=1&lifetime=1";

export function parseLifetimeFlips(raw: unknown): number | null {
  const flips = (raw as { summary?: { lifetimeFlips?: unknown } } | null)?.summary?.lifetimeFlips;
  return typeof flips === "number" && Number.isFinite(flips) ? flips : null;
}

const fmt = (n: number) => n.toLocaleString("en-US");

const SPLIT = [
  { key: "known", label: "known", bar: "bg-green-400 dark:bg-[#a3be8c]" },
  {
    key: "learning",
    label: "learning",
    bar: "bg-indigo-300 dark:bg-[#5e81ac]",
  },
  {
    key: "struggling",
    label: "struggling",
    bar: "bg-orange-300 dark:bg-[#d08770]",
  },
  {
    key: "notStarted",
    label: "not started",
    bar: "bg-gray-200 dark:bg-[#4c566a]",
  },
] as const;

function Milestone({ flips }: { flips: number }) {
  const { current, next, pctToNext, toNext } = milestoneFor(flips);
  const [ladder, setLadder] = useRemembered("progress-milestone-ladder", false);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className={`text-sm ${primaryText}`}>
          <span lang="ja" className="font-medium">
            {current.jp}
          </span>{" "}
          {current.en}
        </p>
        <p className={`text-xs ${muted}`}>{fmt(flips)} cards flipped</p>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-[#434c5e]" aria-hidden="true">
        {/* eslint-disable-next-line react/forbid-dom-props */}
        <div className="h-full rounded-full bg-indigo-400 dark:bg-[#88c0d0]" style={{ width: `${pctToNext}%` }} />
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <p className={`text-xs ${muted}`}>{next ? `${fmt(toNext)} to ${next.en}` : "The top of the ladder."}</p>
        <button type="button" aria-expanded={ladder} onClick={() => setLadder(!ladder)} className={textLinkXs}>
          {ladder ? "Hide milestones" : "All milestones"}
        </button>
      </div>
      {ladder && (
        <ol className={`${inset} grid grid-cols-1 gap-x-6 gap-y-1 p-3 text-xs sm:grid-cols-2`}>
          {MILESTONES.map((m) => {
            const reached = flips >= m.threshold;
            return (
              <li key={m.number} className={`flex items-center justify-between gap-2 ${reached ? secondaryText : muted}`}>
                <span className="flex items-center gap-1.5">
                  {reached ? (
                    <CheckIcon className="h-3.5 w-3.5 text-green-600 dark:text-[#a3be8c]" aria-label="reached" />
                  ) : (
                    <span className="w-3.5" />
                  )}
                  <span lang="ja">{m.jp}</span> {m.en}
                </span>
                <span className="tabular-nums">{fmt(m.threshold)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Deck({ row }: { row: DeckRow }) {
  return (
    <li className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className={`truncate ${secondaryText}`}>{row.label}</span>
        <span className={`shrink-0 text-xs ${muted}`}>
          {row.due > 0 && <span className="mr-2 text-indigo-600 dark:text-[#88c0d0]">{fmt(row.due)} due</span>}
          {fmt(row.known)}/{fmt(row.total)} known
        </span>
      </div>
      <div
        className="flex h-1.5 w-full overflow-hidden rounded-full"
        role="img"
        aria-label={SPLIT.map((s) => `${row[s.key]} ${s.label}`).join(", ")}
      >
        {SPLIT.map((s) =>
          row[s.key] > 0 ? (
            // eslint-disable-next-line react/forbid-dom-props
            <div key={s.key} className={s.bar} style={{ width: `${(row[s.key] / row.total) * 100}%` }} />
          ) : null,
        )}
      </div>
    </li>
  );
}

const DECKS_SHOWN = 4;

export default function ByToolCard() {
  const flips = useCached(FLIPS_ENDPOINT, { parse: parseLifetimeFlips });
  const breakdown = useCached(ACTIVITY_BREAKDOWN_ENDPOINT, {
    parse: parseBreakdown,
  });
  const srs = useSrsDue();
  const [allDecks, setAllDecks] = useState(false);

  const totals = breakdown.data ? kindTotals(breakdown.data) : [];
  const decks = srs.data?.tags ? deckRows(srs.data.tags) : [];
  const shown = allDecks ? decks : decks.slice(0, DECKS_SHOWN);

  return (
    <section id="tools" aria-labelledby="tools-title" className={`${hashTarget} ${card}`}>
      <div className={sectionHeader}>
        <h2 id="tools-title" className={sectionTitle}>
          <Squares2X2Icon className="h-5 w-5" aria-hidden="true" />
          By tool
        </h2>
      </div>
      <div className={`${cardBody} space-y-6`}>
        <div>
          <h3 className={`mb-2 text-sm font-semibold ${primaryText}`}>Practice</h3>
          {flips.data !== null ? (
            <Milestone flips={flips.data} />
          ) : flips.loading ? (
            <LoadingLines lines={2} />
          ) : (
            <p className={`text-sm italic ${muted}`}>Flip counts are unavailable right now.</p>
          )}
        </div>

        <div>
          <h3 className={`mb-2 text-sm font-semibold ${primaryText}`}>Last 30 days</h3>
          {breakdown.loading && !breakdown.data ? (
            <LoadingLines lines={1} />
          ) : totals.length ? (
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
              {totals.map((t) => (
                <div key={t.kind}>
                  <dt className={`text-xs ${muted}`}>{t.label}</dt>
                  <dd className={`text-sm tabular-nums ${primaryText}`}>{t.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className={`text-sm italic ${muted}`}>Nothing logged in the last 30 days yet.</p>
          )}
        </div>

        <div>
          <h3 className={`mb-2 text-sm font-semibold ${primaryText}`}>Decks</h3>
          {srs.loading && !srs.data ? (
            <LoadingLines lines={3} />
          ) : decks.length ? (
            <div className="space-y-3">
              <ul className="space-y-3">
                {shown.map((row) => (
                  <Deck key={row.label} row={row} />
                ))}
              </ul>
              <div className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 text-xs ${inset} ${muted}`}>
                <span className="flex flex-wrap gap-x-3 gap-y-1">
                  {SPLIT.map((s) => (
                    <span key={s.key} className="inline-flex items-center gap-1">
                      <span className={`h-2 w-2 rounded-full ${s.bar}`} aria-hidden="true" />
                      {s.label}
                    </span>
                  ))}
                </span>
                {decks.length > DECKS_SHOWN && (
                  <button type="button" onClick={() => setAllDecks((v) => !v)} className={textLinkXs}>
                    {allDecks ? "Show fewer" : `All ${decks.length} decks`}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className={`text-sm italic ${muted}`}>No flashcard decks yet.</p>
          )}
        </div>
      </div>
    </section>
  );
}
