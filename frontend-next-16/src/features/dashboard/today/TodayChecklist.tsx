"use client";

/**
 * Today's checklist (useDailyQuest): one 40px link per daily habit, its
 * state in the icon and the accessible name, never in colour alone. Lesson
 * shows for path learners, Flip cards for flippers. Immersion counts books
 * read and videos watched on this device, or the words the account met
 * today on any device; one muted line says which ("met 140 words today").
 */

import Link from "next/link";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import type { DailyQuest, QuestItem } from "@/features/quest/useDailyQuest";
import type { StudyLang } from "@/lib/studyLang";
import { focusRing } from "../shared/ui";
import { langTables } from "../shared/langTables";

const LABEL: Record<QuestItem["id"], string> = {
  reviews: "Reviews",
  path: "Lesson",
  immersion: "Immersion",
  vocab: "Flip cards",
};

const FLIP_CARDS_HREF: Record<StudyLang, string> = {
  ja: "/japanese/quick_vocab",
};

/** Each habit's door in the study language. */
function hrefFor(id: QuestItem["id"], lang: StudyLang): string {
  switch (id) {
    case "reviews":
      return langTables.reviewHref[lang];
    case "path":
      return langTables.pathHome[lang];
    case "immersion":
      return langTables.comprehensibleHref[lang];
    case "vocab":
      return FLIP_CARDS_HREF[lang];
  }
}

/**
 * The muted line under the checklist: the words the account met today, or,
 * when that count is unknown, the note that Immersion is counted on this
 * device. Nothing on a day with no words met yet.
 */
export function immersionNote(quest: Pick<DailyQuest, "items" | "immersionWords">): string | null {
  if (!quest.items.some((item) => item.id === "immersion")) return null;
  const words = quest.immersionWords;
  if (words === null || words === undefined) return "Immersion is counted on this device.";
  if (words <= 0) return null;
  return `Met ${words.toLocaleString()} ${words === 1 ? "word" : "words"} today`;
}

export default function TodayChecklist({ quest, lang }: { quest: DailyQuest; lang: StudyLang }) {
  const note = immersionNote(quest);
  return (
    <div className="border-t border-gray-200 px-3 py-2 dark:border-[#4c566a] sm:px-5">
      <h3 className="sr-only">Today&apos;s checklist</h3>
      <ul className="flex flex-wrap items-center gap-x-1">
        {quest.items.map((item) => (
          <li key={item.id}>
            <Link
              href={hrefFor(item.id, lang)}
              aria-label={item.done ? `${LABEL[item.id]}, done` : LABEL[item.id]}
              className={`inline-flex h-10 items-center gap-1 rounded-md px-1.5 text-xs transition-colors hover:bg-gray-50 dark:hover:bg-[#434c5e] ${focusRing} ${
                item.done ? "text-green-700 dark:text-[#a3be8c]" : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
              }`}
            >
              {item.done ? (
                <CheckCircleIcon className="h-4 w-4 shrink-0 text-green-600 dark:text-[#a3be8c]" aria-hidden="true" />
              ) : (
                <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-gray-300 dark:border-[#4c566a]" aria-hidden="true" />
              )}
              {LABEL[item.id]}
            </Link>
          </li>
        ))}
      </ul>
      {note && <p className="px-1.5 pb-1 text-xs text-gray-500 dark:text-[#81a1c1]">{note}</p>}
    </div>
  );
}
