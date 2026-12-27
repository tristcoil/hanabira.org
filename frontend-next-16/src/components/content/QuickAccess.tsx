"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AcademicCapIcon,
  BookOpenIcon,
  LanguageIcon,
} from "@heroicons/react/24/outline";
import { COURSE_CATALOG, type Series } from "@/data/courseCatalog";

const GROUP_ICONS: Record<string, typeof BookOpenIcon> = {
  Grammar: BookOpenIcon,
  Vocabulary: LanguageIcon,
  Kanji: AcademicCapIcon,
};

/** Quick-access card on a content hub: one tab per content group, catalog-driven. */
export default function QuickAccess({
  catalog = COURSE_CATALOG,
}: {
  catalog?: Series[];
}) {
  const groups = Array.from(new Set(catalog.map((s) => s.group)));
  const [group, setGroup] = useState<string>(groups[0]);
  const series = catalog.filter((s) => s.group === group);
  // The hub and the active tab already name the language and group - strip both
  // so the differentiator (N5, Level 1, …) survives the narrow card without truncating
  const shortTitle = (t: string) => {
    let s = t.replace(/^JLPT\s+/, "").replace(/\bJapanese\s+/g, "");
    if (s.startsWith(`${group} `)) s = s.slice(group.length + 1);
    return s;
  };

  return (
    <div className="w-full py-5 lg:py-6 px-4 sm:px-6 lg:px-10 bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a]">
      <div className="w-full flex items-center justify-between mb-4 flex-wrap gap-3">
        <h2 className="text-base lg:text-lg font-semibold text-gray-900 dark:text-[#eceff4]">
          Quick Access
        </h2>
        <div
          className="flex gap-1 p-1 rounded-lg bg-gray-50 dark:bg-[#2e3440]"
          role="tablist"
          aria-label="Content type"
        >
          {groups.map((g) => (
            <button
              key={g}
              role="tab"
              aria-selected={group === g}
              onClick={() => setGroup(g)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                group === g
                  ? "bg-white dark:bg-[#434c5e] text-indigo-600 dark:text-[#88c0d0] shadow-sm"
                  : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-5 md:gap-3 md:overflow-visible md:pb-0">
        {series.map((s) => {
          const Icon = GROUP_ICONS[s.group] ?? BookOpenIcon;
          return (
            <Link
              key={s.id}
              href={s.href}
              className="group flex items-center gap-3 p-3 rounded-lg border border-gray-100 dark:border-[#4c566a] bg-gray-50 dark:bg-[#2e3440] hover:bg-indigo-50 dark:hover:bg-[#434c5e] hover:border-indigo-200 dark:hover:border-[#5e81ac] transition-colors flex-shrink-0 w-52 md:w-auto"
            >
              <div className="flex-shrink-0 w-8 h-8 rounded-md bg-indigo-100 dark:bg-[#5e81ac]/30 flex items-center justify-center">
                <Icon className="w-4 h-4 text-indigo-600 dark:text-[#88c0d0]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-700 dark:text-[#eceff4] group-hover:text-indigo-700 dark:group-hover:text-[#88c0d0] transition-colors truncate">
                  {shortTitle(s.title)}
                </p>
                <p className="text-xs text-gray-400 dark:text-[#81a1c1]">
                  {s.level} · {s.lessons.length} lesson
                  {s.lessons.length !== 1 ? "s" : ""}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
