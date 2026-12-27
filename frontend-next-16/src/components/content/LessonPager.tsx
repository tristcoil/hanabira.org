import Link from "next/link";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
} from "@heroicons/react/24/outline";
import type { Series } from "@/data/courseCatalog";

/** Prev / next lesson navigation at the bottom of a lesson page. */
export default function LessonPager({
  series,
  index,
}: {
  series: Series;
  index: number;
}) {
  const prev = index > 0 ? series.lessons[index - 1] : undefined;
  const next =
    index < series.lessons.length - 1 ? series.lessons[index + 1] : undefined;

  return (
    <div className="mt-8 flex items-stretch gap-3">
      {prev ? (
        <Link
          href={prev.href}
          className="flex-1 flex items-center gap-2 px-4 py-3 rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors min-w-0"
        >
          <ArrowLeftIcon className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1]" />
          <span className="min-w-0">
            <span className="block text-xs text-gray-400 dark:text-[#81a1c1]">
              Previous
            </span>
            <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate">
              {prev.title}
            </span>
          </span>
        </Link>
      ) : (
        <span className="flex-1" />
      )}
      {next ? (
        <Link
          href={next.href}
          className="flex-1 flex items-center justify-end gap-2 px-4 py-3 rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors text-right min-w-0"
        >
          <span className="min-w-0">
            <span className="block text-xs text-gray-400 dark:text-[#81a1c1]">
              Next
            </span>
            <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate">
              {next.title}
            </span>
          </span>
          <ArrowRightIcon className="w-4 h-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1]" />
        </Link>
      ) : (
        <span className="flex-1" />
      )}
    </div>
  );
}
