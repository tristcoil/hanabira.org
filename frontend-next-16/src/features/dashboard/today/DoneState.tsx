"use client";

/**
 * The calm end of the day: every checklist item done. One quiet suggestion
 * follows - a book from the learner's own library they can follow (local
 * reads only), else the door to what they can follow.
 */

import Link from "next/link";
import { CheckCircleIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { bookHref, useForYouPick } from "@/components/ForYouRow";
import type { StudyLang } from "@/lib/studyLang";
import { langTables } from "../shared/langTables";
import { textLink } from "../shared/ui";

export default function DoneState({ lang }: { lang: StudyLang }) {
  const { book, ready } = useForYouPick();
  return (
    <div className="border-t border-gray-200 bg-green-50 px-4 py-3 dark:border-[#4c566a] dark:bg-[#a3be8c]/30 sm:px-6">
      <p className="flex items-center gap-2 text-sm font-medium text-green-700 dark:text-[#a3be8c]">
        <CheckCircleIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
        Done for today - see you tomorrow
      </p>
      {ready && (
        <Link
          href={book ? bookHref(book.id) : langTables.comprehensibleHref[lang]}
          className={`${textLink} mt-1 inline-flex min-h-10 max-w-full items-center gap-1`}
        >
          <span className="truncate">
            {book ? `Something you can follow next: ${book.title} · ${book.pct}% known` : "Find something you can follow"}
          </span>
          <ChevronRightIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
