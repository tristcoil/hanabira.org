"use client";

/**
 * Discover > Jump to: the study tools as one wrapping row of chips, per
 * study language (langTables.jumpLinks).
 */

import Link from "next/link";
import type { StudyLang } from "@/lib/studyLang";
import { langTables } from "../shared/langTables";
import { focusRing } from "../shared/ui";

export default function JumpChips({ lang }: { lang: StudyLang }) {
  const links = langTables.jumpLinks[lang];
  return (
    <nav aria-labelledby={`jump-to-${lang}`}>
      <h3 id={`jump-to-${lang}`} className="mb-2 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
        Jump to
      </h3>
      <ul className="flex flex-wrap gap-2">
        {links.map(({ label, href, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3 text-sm text-gray-700 transition-colors hover:border-indigo-300 hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#d8dee9] dark:hover:border-[#5e81ac] dark:hover:bg-[#4c566a] ${focusRing}`}
            >
              <Icon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
