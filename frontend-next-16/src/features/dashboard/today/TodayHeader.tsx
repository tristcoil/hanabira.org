"use client";

/**
 * The Today card's header: the h2 ("Today", or the day-one welcome) with the
 * local date.
 */

import { sectionHeaderCompact } from "../shared/ui";

export interface TodayHeaderProps {
  /** The h2's id, for the card's aria-labelledby. */
  id: string;
  title: string;
  /** Show today's local date ("Fri 23 Oct") beside the title. */
  date?: boolean;
}

export default function TodayHeader({ id, title, date = true }: TodayHeaderProps) {
  const today = new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  return (
    <div className={sectionHeaderCompact}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <h2 id={id} className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
          {title}
        </h2>
        {date && <span className="text-sm text-gray-500 dark:text-[#81a1c1]">{today}</span>}
      </div>
    </div>
  );
}
