"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useUser } from "@/lib/localUser";
import {
  BookOpenIcon,
  CheckCircleIcon,
  ClockIcon,
} from "@heroicons/react/24/solid";
import type { Series } from "@/data/courseCatalog";
import { estimatedMinutes } from "@/data/courseCatalog";
import { isLessonCompleted, PROGRESS_EVENT } from "@/utils/contentProgress";
import { useSeriesKnowledge } from "@/features/knowledge/useSeriesKnowledge";
import {
  hairline,
  hasKnowledge,
  knownFraction,
  seriesKind,
  type KnowledgeCount,
  type SeriesKnowledge,
} from "@/features/knowledge/seriesCoverage";
import { TIER_META } from "@/features/knowledge/stateStyles";
import { lessonCover } from "./covers";
import { GROUP_GLYPH } from "./tints";

/**
 * A 2px known/learning hairline (the known-words palette). The track is
 * always drawn, so the segments arriving shift nothing.
 */
export function KnowledgeHairline({ count, className = "" }: { count: KnowledgeCount | null; className?: string }) {
  const w = count ? hairline(count) : { known: 0, learning: 0 };
  return (
    <div
      className={`flex h-0.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-[#434c5e] ${className}`}
      aria-hidden="true"
    >
      <div className={`h-full transition-all ${TIER_META.known.dot}`} style={{ width: `${w.known}%` }} />
      <div className={`h-full transition-all ${TIER_META.learning.dot}`} style={{ width: `${w.learning}%` }} />
    </div>
  );
}

/** Lesson cards for a series selection page, with device-local progress.
 *  Signed-in learners also see what they already know of each Japanese word
 *  or grammar lesson ("18/51 known" and a hairline). */
export default function LessonGrid({ series }: { series: Series }) {
  useUser();
  return seriesKind(series) !== null ? (
    <KnownLessonGrid series={series} />
  ) : (
    <LessonGridView series={series} knowledge={null} />
  );
}

function KnownLessonGrid({ series }: { series: Series }) {
  const catalog = useMemo(() => [series], [series]);
  const knowledge = useSeriesKnowledge(catalog);
  return <LessonGridView series={series} knowledge={knowledge?.[series.id] ?? undefined} />;
}

function LessonGridView({
  series,
  knowledge,
}: {
  series: Series;
  /** null = guest (device progress only); undefined = signed in, not loaded. */
  knowledge: SeriesKnowledge | null | undefined;
}) {
  const [completed, setCompleted] = useState<Record<string, boolean>>({});
  const knowable = knowledge !== null;

  useEffect(() => {
    const refresh = () => {
      const next: Record<string, boolean> = {};
      series.lessons.forEach((l) => {
        next[l.href] = isLessonCompleted(l.href);
      });
      setCompleted(next);
    };
    refresh();
    window.addEventListener(PROGRESS_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROGRESS_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [series]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {series.lessons.map((lesson, i) => {
        const done = completed[lesson.href];
        const count = knowledge?.lessons[lesson.href] ?? null;
        const known = hasKnowledge(count) ? count : null;
        return (
          <Link
            key={lesson.href}
            href={lesson.href}
            className="group rounded-xl shadow-lg hover:shadow-xl hover:-translate-y-1 transition-all overflow-hidden bg-white dark:bg-[#3b4252] dark:border dark:border-[#4c566a]"
          >
            {series.coverStyle === "glyph" ? (
              <div className="flex h-20 items-center justify-between bg-gray-50 px-4 dark:bg-[#2e3440]" aria-hidden="true">
                <span className="text-3xl font-semibold text-gray-300 dark:text-[#81a1c1]" lang="ja">{series.glyph ?? GROUP_GLYPH[series.group]}</span>
                <span className="flex items-center gap-2 text-sm tabular-nums text-gray-400 dark:text-[#81a1c1]">
                  {String(i + 1).padStart(2, "0")}
                  {done && <CheckCircleIcon className="h-5 w-5 text-green-500 dark:text-[#a3be8c]" />}
                </span>
              </div>
            ) : (
              <div className="relative h-24 overflow-hidden" aria-hidden="true">
                <Image src={lessonCover(i, series.id)} alt="" fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover transition-transform group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent" />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-4xl font-bold text-white/30 select-none">{series.glyph ?? GROUP_GLYPH[series.group]}</span>
                <span className="absolute left-4 bottom-2 text-sm font-bold tracking-wide text-white/90">{String(i + 1).padStart(2, "0")}</span>
                {done && <CheckCircleIcon className="absolute right-3 bottom-2 w-5 h-5 text-green-400 dark:text-[#a3be8c]" />}
              </div>
            )}

            <div className="p-4">
              <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] group-hover:text-indigo-600 dark:group-hover:text-[#88c0d0] transition-colors">
                {lesson.title}
              </h3>
              <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
                {lesson.rangeLabel ?? `${lesson.itemCount} ${series.itemLabel}`}
                {known && <span className="text-gray-400 dark:text-[#81a1c1]"> · {knownFraction(known)}</span>}
              </p>
              {knowable && <KnowledgeHairline count={known} className="mt-1.5" />}
              <div className="mt-3 flex items-center justify-between">
                <div className="flex items-center gap-3 text-xs text-gray-400 dark:text-[#81a1c1]">
                  <span className="inline-flex items-center gap-1">
                    <BookOpenIcon className="w-3.5 h-3.5" />
                    {lesson.itemCount}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ClockIcon className="w-3.5 h-3.5" />≈
                    {estimatedMinutes(series, lesson)} min
                  </span>
                </div>
                <span className="text-xs font-medium text-indigo-600 dark:text-[#88c0d0]">
                  {done ? "Review →" : "Start →"}
                </span>
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
