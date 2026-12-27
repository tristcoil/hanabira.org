"use client";

/**
 * Account > Study settings (#study-settings): the reading-memory switch
 * (lexeme encounters, this device), then streak protection and vacations.
 */

import { useId, useState } from "react";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";
import { isEncounterSyncEnabled, setEncounterSyncEnabled } from "@/features/knowledge/encounterSync";
import SectionBoundary from "../shell/SectionBoundary";
import { card, hashTarget, muted, primaryText, sectionHeaderCompact, sectionTitle } from "../shared/ui";
import StreakProtection from "./StreakProtection";
import Vacations from "./Vacations";

/**
 * The one switch for Hanabira's reading memory on this device: the same
 * localStorage key every encounter producer checks (sendLexemeEncounters
 * returns early when it is off). Panels mount on the client only, so the
 * stored value is read on the first render and nothing flips after paint.
 */
function ReadingMemory() {
  const id = useId();
  const [on, setOn] = useState(() => isEncounterSyncEnabled());
  const toggle = () => {
    const next = !on;
    setEncounterSyncEnabled(next);
    setOn(isEncounterSyncEnabled());
  };
  return (
    <div className="px-4 py-4 sm:px-6">
      <div className="flex items-center justify-between gap-4">
        <span id={`${id}-label`} className={`text-sm font-medium ${primaryText}`}>
          Remember the words I meet while reading and watching (this device)
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={`${id}-label`}
          aria-describedby={`${id}-note`}
          onClick={toggle}
          className="inline-flex h-10 shrink-0 items-center rounded-md px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]"
        >
          <span
            aria-hidden="true"
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
              on ? "bg-indigo-600 dark:bg-[#5e81ac]" : "bg-gray-300 dark:bg-[#4c566a]"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${on ? "translate-x-4" : "translate-x-0.5"}`}
            />
          </span>
        </button>
      </div>
      <p id={`${id}-note`} className={`mt-1 text-xs ${muted}`}>
        Only words and counts leave this device, never your text.
      </p>
    </div>
  );
}

export default function StudySettings() {
  const id = useId();
  return (
    <section id="study-settings" aria-labelledby={`${id}-title`} className={`${card} ${hashTarget}`}>
      <div className={sectionHeaderCompact}>
        <h2 id={`${id}-title`} className={sectionTitle}>
          <AdjustmentsHorizontalIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
          Study settings
        </h2>
      </div>
      <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
        <ReadingMemory />
        <SectionBoundary name="streak protection">
          <StreakProtection />
        </SectionBoundary>
        <SectionBoundary name="vacations">
          <Vacations />
        </SectionBoundary>
      </div>
    </section>
  );
}
