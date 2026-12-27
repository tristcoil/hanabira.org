"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useUser } from "@/lib/localUser";
import { ChevronRightIcon } from "@heroicons/react/24/solid";
import { COURSE_CATALOG, type Series } from "@/data/courseCatalog";
import { PROGRESS_EVENT, seriesProgress } from "@/utils/contentProgress";
import { useSeriesKnowledge } from "@/features/knowledge/useSeriesKnowledge";
import {
  grammarDeckCaption,
  hasKnowledge,
  knownFraction,
  seriesKind,
  type SeriesKnowledge,
} from "@/features/knowledge/seriesCoverage";
import { KnowledgeHairline } from "./LessonGrid";
import { SERIES_COVER } from "./covers";
import { GROUP_GLYPH, TINT_BADGE, TINT_PROGRESS } from "./tints";

/** Series rows on a content hub, grouped by content type, with
 *  device-local progress bars. Signed-in learners see what they already
 *  know of each Japanese word or grammar series instead ("18/51 known"). */
export default function SeriesList({
  catalog = COURSE_CATALOG,
}: {
  catalog?: Series[];
}) {
  useUser();
  const knowable = catalog.some((s) => seriesKind(s) !== null);
  return knowable ? <KnownSeriesList catalog={catalog} /> : <SeriesListView catalog={catalog} knowledge={null} />;
}

function KnownSeriesList({ catalog }: { catalog: Series[] }) {
  const knowledge = useSeriesKnowledge(catalog);
  return <SeriesListView catalog={catalog} knowledge={knowledge ?? {}} />;
}

function SeriesListView({
  catalog,
  knowledge,
}: {
  catalog: Series[];
  /** null = guest (device progress only); {} = signed in, still loading. */
  knowledge: Record<string, SeriesKnowledge> | null;
}) {
  const [progress, setProgress] = useState<
    Record<string, { done: number; total: number }>
  >({});

  useEffect(() => {
    const refresh = () => {
      const next: Record<string, { done: number; total: number }> = {};
      catalog.forEach((s) => {
        next[s.id] = seriesProgress(s);
      });
      setProgress(next);
    };
    refresh();
    window.addEventListener(PROGRESS_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROGRESS_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [catalog]);

  const groups = Array.from(new Set(catalog.map((s) => s.group)));

  return (
    <div className="w-full">
      {groups.map((group) => (
        <div key={group}>
          <h3 className="mt-6 mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">
            {group}
          </h3>
          {catalog.filter((s) => s.group === group).map((series) => (
            <SeriesRow
              key={series.id}
              series={series}
              progress={progress[series.id]}
              knowledge={knowledge === null ? undefined : knowledge[series.id] ?? null}
              knowable={knowledge !== null && seriesKind(series) !== null}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function SeriesRow({
  series,
  progress,
  knowledge,
  knowable = false,
}: {
  series: Series;
  progress?: { done: number; total: number };
  /** undefined = guest; null = no reading (yet). */
  knowledge?: SeriesKnowledge | null;
  /** Signed in and the series has a knowledge reading: the hairline slot is reserved. */
  knowable?: boolean;
}) {
  const done = progress?.done ?? 0;
  const total = series.lessons.length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  // What the learner already knows replaces device-local "done" counts.
  const known = knowledge && hasKnowledge(knowledge.series) ? knowledge : null;
  const caption = known ? (known.kind === "grammar" ? grammarDeckCaption(known) : knownFraction(known.series)) : null;

  return (
    <Link
      href={series.href}
      className="group w-full flex flex-row items-center justify-between py-4 sm:py-5 border-b border-gray-100 dark:border-[#4c566a] hover:bg-gray-50 dark:hover:bg-[#2e3440]/50 -mx-2 px-2 rounded-lg transition-colors"
    >
      <div className="flex items-center min-w-0 flex-1">
        <div
          className="relative h-14 w-20 sm:h-16 sm:w-24 rounded-md mr-3 sm:mr-4 flex-shrink-0 overflow-hidden"
          aria-hidden="true"
        >
          <Image
            src={SERIES_COVER[series.id]}
            alt=""
            fill
            sizes="96px"
            className="object-cover saturate-[.85] dark:brightness-[.8]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent" />
          <span className="absolute inset-0 flex items-center justify-center text-xl font-bold text-white/30 select-none">
            {series.glyph ?? GROUP_GLYPH[series.group]}
          </span>
          <span className="absolute bottom-1 left-1.5 text-[10px] font-bold text-white/90">
            {series.levelShort}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-[#eceff4] group-hover:text-indigo-600 dark:group-hover:text-[#88c0d0] transition-colors line-clamp-2">
            {series.title}
          </h3>
          <div className="mt-1 flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${TINT_BADGE[series.tint]}`}
            >
              {series.level}
            </span>
            <span className="text-xs sm:text-sm text-gray-500 dark:text-[#81a1c1]">
              {total} lesson{total !== 1 ? "s" : ""}
            </span>
            {caption ? (
              <span className="text-xs text-gray-400 dark:text-[#81a1c1]">{caption}</span>
            ) : (
              done > 0 && (
                <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
                  {done}/{total} done
                </span>
              )
            )}
          </div>
          {knowable ? (
            <KnowledgeHairline count={known?.series ?? null} className="mt-2 max-w-xs" />
          ) : done > 0 && (
            <div
              className="mt-2 h-1 w-full max-w-xs rounded-full bg-gray-100 dark:bg-[#434c5e] overflow-hidden"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-all ${TINT_PROGRESS[series.tint]}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>
      </div>
      <div className="flex-shrink-0 ml-3">
        <div className="bg-gray-100 dark:bg-[#434c5e] group-hover:bg-indigo-100 dark:group-hover:bg-[#5e81ac]/30 h-9 w-9 sm:h-10 sm:w-10 rounded-full flex items-center justify-center transition-colors">
          <ChevronRightIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1] group-hover:text-indigo-600 dark:group-hover:text-[#88c0d0] transition-colors" />
        </div>
      </div>
    </Link>
  );
}
