"use client";

/**
 * Account > Learning journal (#journal): folded, remembered, with the count
 * of answered questions on the fold. The answers load with the tab (the
 * count needs them); the questions render only when it is opened.
 */

import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { JournalFields, useLearningJournal } from "@/components/MotivationForm";
import Disclosure from "../shared/Disclosure";
import { useDashboardSession } from "../shared/session";

export default function LearningJournal() {
  const session = useDashboardSession();
  const journal = useLearningJournal(session);
  const summary =
    journal.answered > 0
      ? `${journal.answered} of ${journal.total} answered`
      : journal.status === "loading"
        ? undefined
        : "goals, habits and motivation";

  return (
    <Disclosure id="journal" title="Learning journal" summary={summary} icon={PencilSquareIcon}>
      <JournalFields journal={journal} />
    </Disclosure>
  );
}
