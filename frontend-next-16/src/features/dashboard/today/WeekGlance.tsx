"use client";

/**
 * This week: a one-line door to Progress > Understanding. Japanese reads the
 * same newest coverage snapshot as the Level in the top bar (useLevel).
 * Hidden until
 * the learner knows a word, so day one shows no zeros.
 */

import Link from "next/link";
import type { MouseEvent } from "react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { useLevel, weeklyDelta, type LevelData } from "@/hooks/useLevel";
import { API_LANG, LANG_NAME, type StudyLang } from "@/lib/studyLang";
import { langTables } from "../shared/langTables";
import { useCached } from "../shared/cachedRequest";
import { useDashboardSession } from "../shared/session";
import { card, focusRing, muted } from "../shared/ui";
import { dashboardHref } from "../shell/tabs";
import { goToDashboard } from "../shell/useDashboardTab";

/** The same request as Progress > Understanding, so the two share one cached answer. */
const snapshotsEndpoint = (lang: StudyLang) => `/f-api/v1/knowledge-snapshots?days=8&lang=${API_LANG[lang]}`;

export interface Glance {
  /** "This week", or "So far" before there is a week to compare. */
  label: string;
  value: string;
  /** The value is a gain (shown in the success tint). */
  growing: boolean;
  detail: string | null;
}

const fmt = (n: number) => n.toLocaleString("en-US");

function weekly(noun: string, total: number, delta: number | null, detail: (weekly: boolean) => string | null): Glance {
  if (delta === null) return { label: "So far", value: `${fmt(total)} ${noun}`, growing: false, detail: detail(false) };
  if (delta > 0) return { label: "This week", value: `+${fmt(delta)} ${noun}`, growing: true, detail: detail(true) };
  return { label: "This week", value: `no new ${noun} yet`, growing: false, detail: detail(true) };
}

/** Japanese: known words and how much of what's said in our videos they cover. */
export function japaneseGlance(level: LevelData | null): Glance | null {
  const known = level?.knownWords ?? 0;
  const pct = level?.coveragePct;
  if (!level || known <= 0 || typeof pct !== "number") return null;
  const change = level.coverageDelta7d;
  const coverage =
    `${pct.toFixed(1)}% of what's said in our Japanese videos is in words you know` +
    (typeof change === "number" && change !== 0 ? ` (${change > 0 ? "+" : "-"}${Math.abs(change).toFixed(1)})` : "");
  return weekly("words known", known, level.knownDelta7d ?? null, () => coverage);
}

/** Known words from the language's daily snapshots (ascending by date). */
export function snapshotsGlance(raw: unknown, lang: StudyLang, now: Date = new Date()): Glance | null {
  const rows = (raw as { snapshots?: unknown } | null)?.snapshots;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const newest = rows[rows.length - 1] as { known?: unknown } | null;
  const known = typeof newest?.known === "number" ? newest.known : 0;
  if (known <= 0) return null;
  const delta = weeklyDelta(rows, "known", known, now);
  const noun = `${LANG_NAME[lang]} words known`;
  return weekly(noun, known, delta, (isWeekly) => (isWeekly ? `${fmt(known)} ${noun} in all` : null));
}

const parseSnapshots = (raw: unknown) => (Array.isArray((raw as { snapshots?: unknown } | null)?.snapshots) ? raw : null);

function GlanceLink({ glance }: { glance: Glance }) {
  const href = dashboardHref("progress", "understanding");
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // a tab switch on the same page: no navigation round trip
    event.preventDefault();
    goToDashboard(href);
  };
  return (
    <Link
      href={href}
      onClick={open}
      className={`${card} group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e] ${focusRing}`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm">
          <span className="font-medium text-gray-900 dark:text-[#eceff4]">{glance.label}</span>
          <span aria-hidden="true" className={muted}>
            {" · "}
          </span>
          <span className={glance.growing ? "font-medium text-green-700 dark:text-[#a3be8c]" : "text-gray-700 dark:text-[#d8dee9]"}>
            {glance.value}
          </span>
        </span>
        {glance.detail && <span className={`mt-0.5 block text-xs ${muted}`}>{glance.detail}</span>}
      </span>
      <ChevronRightIcon
        className="h-4 w-4 shrink-0 text-gray-400 group-hover:text-indigo-500 dark:text-[#81a1c1] dark:group-hover:text-[#88c0d0]"
        aria-hidden="true"
      />
    </Link>
  );
}

function JapaneseWeek() {
  const { sub } = useDashboardSession();
  const { data } = useLevel(sub);
  const glance = japaneseGlance(data);
  return glance ? <GlanceLink glance={glance} /> : null;
}

function SnapshotsWeek({ lang }: { lang: StudyLang }) {
  const { data } = useCached(snapshotsEndpoint(lang), { parse: parseSnapshots });
  const glance = data ? snapshotsGlance(data, lang) : null;
  return glance ? <GlanceLink glance={glance} /> : null;
}

export default function WeekGlance({ lang }: { lang: StudyLang }) {
  const source = langTables.weekGlance[lang];
  if (source === "level") return <JapaneseWeek />;
  if (source === "snapshots") return <SnapshotsWeek lang={lang} />;
  return null;
}
