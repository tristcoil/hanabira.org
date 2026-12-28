import Image from "next/image";
import type { Lesson, Series } from "@/data/courseCatalog";
import { estimatedMinutes, totalItems } from "@/data/courseCatalog";
import {
  BookOpenIcon,
  ClockIcon,
  Squares2X2Icon,
} from "@heroicons/react/24/outline";
import { SERIES_COVER } from "./covers";
import { GROUP_GLYPH, TINT_BADGE } from "./tints";

/**
 * Header card for selection and lesson pages. Fully catalog-driven -
 * replaces the old hardcoded GrammarHead / VocabularyHead.
 */
export default function SeriesHeader({
  series,
  lesson,
}: {
  series: Series;
  lesson?: Lesson;
}) {
  const items = lesson ? lesson.itemCount : totalItems(series);
  const minutes = lesson
    ? estimatedMinutes(series, lesson)
    : Math.round(totalItems(series) * series.minutesPerItem);

  return (
    <div className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
      <div className="flex flex-col sm:flex-row">
        {series.coverStyle === "glyph" ? (
          <div className="flex h-28 flex-shrink-0 items-center justify-center bg-gray-50 text-5xl font-bold text-gray-400 dark:bg-[#2e3440] dark:text-[#81a1c1] sm:h-auto sm:w-44" aria-hidden="true">
            <span lang="ja">{series.glyph ?? GROUP_GLYPH[series.group]}</span>
          </div>
        ) : (
          <div className="relative flex-shrink-0 sm:w-56 lg:w-64 h-28 sm:h-auto overflow-hidden" aria-hidden="true">
            <Image src={SERIES_COVER[series.id]} alt="" fill sizes="(max-width: 640px) 100vw, 256px" className="object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
            <span className="absolute inset-0 flex items-center justify-center text-6xl font-bold text-white/30 select-none">{series.glyph ?? GROUP_GLYPH[series.group]}</span>
            <span className={`absolute bottom-3 left-4 inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${TINT_BADGE[series.tint]}`}>
              {series.levelShort === series.level ? series.level : `${series.levelShort} · ${series.level}`}
            </span>
          </div>
        )}

        {/* Info */}
        <div className="flex-1 p-5 lg:p-6 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-[#81a1c1]">
            {series.group} · {series.collection ?? "JLPT Essentials"}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-gray-900 dark:text-[#eceff4]">
            {lesson ? lesson.title : series.title}
          </h1>
          {lesson && (
            <p className="mt-0.5 text-sm text-gray-500 dark:text-[#81a1c1]">
              {series.title}
              {lesson.rangeLabel ? ` · ${lesson.rangeLabel}` : ""}
            </p>
          )}

          <div className="flex flex-wrap gap-2 mt-4">
            <StatBadge
              icon={<BookOpenIcon className="w-3.5 h-3.5" />}
              label={`${items} ${series.itemLabel}`}
            />
            <StatBadge
              icon={<ClockIcon className="w-3.5 h-3.5" />}
              label={`≈ ${minutes} min`}
            />
            {!lesson && (
              <StatBadge
                icon={<Squares2X2Icon className="w-3.5 h-3.5" />}
                label={`${series.lessons.length} lessons`}
              />
            )}
          </div>

          <p className="mt-4 text-sm text-gray-500 dark:text-[#81a1c1] leading-relaxed">
            {series.description}
          </p>
        </div>
      </div>
    </div>
  );
}

function StatBadge({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 py-1.5 px-3 rounded-md text-xs bg-gray-50 dark:bg-[#2e3440] border border-gray-100 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9]">
      <span className="text-indigo-600 dark:text-[#88c0d0]">{icon}</span>
      {label}
    </span>
  );
}
