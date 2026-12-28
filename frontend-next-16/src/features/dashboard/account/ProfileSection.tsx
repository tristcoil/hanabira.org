"use client";

/**
 * Account > You (#profile, #classes): the learner's classes (never folded: a
 * class code and the Leave control must be findable at once) and the doors to
 * settings that live on their own pages.
 */

import { useId } from "react";
import Link from "next/link";
import { UserCircleIcon } from "@heroicons/react/24/outline";
import { card, hashTarget, sectionHeaderCompact, sectionTitle, textLink } from "../shared/ui";

const door = `${textLink} inline-flex min-h-10 items-center`;

export default function ProfileSection() {
  const id = useId();

  return (
    <section id="profile" aria-labelledby={`${id}-title`} className={`${card} ${hashTarget}`}>
      <div className={sectionHeaderCompact}>
        <h2 id={`${id}-title`} className={sectionTitle}>
          <UserCircleIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
          You
        </h2>
      </div>

      <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
        <nav aria-label="More account settings" className="flex flex-wrap gap-x-6 px-4 py-1 sm:px-6">
          <Link href="/settings/notifications" className={door}>
            Reminders and emails →
          </Link>
        </nav>
      </div>
    </section>
  );
}
