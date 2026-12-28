"use client";

/**
 * Today: the Today card (everything due today, one filled button), then the
 * item under study (today's sentence) and a one-line door to this week's
 * progress, then Discover, folded. Phones stack them in that order; from lg
 * the card takes two thirds and the sentence and week line sit beside it, so
 * every daily action is in the first screen. Each section has its own
 * boundary: one that fails to render never blanks the tab.
 */

import TodaysSentence from "@/components/TodaysSentence";
import type { PanelProps } from "../shell/types";
import SectionBoundary from "../shell/SectionBoundary";
import { langTables } from "../shared/langTables";
import { useStudyLang } from "../shared/useStudyLang";
import DiscoverFold from "./DiscoverFold";
import TodayCard from "./TodayCard";
import WeekGlance from "./WeekGlance";

export default function TodayTab({ anchor }: PanelProps) {
  void anchor; // Today has no hash targets of its own; the shell reveals any
  const { lang } = useStudyLang();
  // a side column only where the language has something to put in it
  const side = langTables.sentence[lang] || langTables.weekGlance[lang] !== null;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className={side ? "grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3 lg:items-start" : undefined}>
        <div className={side ? "min-w-0 lg:col-span-2" : undefined}>
          <SectionBoundary name="Today card">
            <TodayCard lang={lang} />
          </SectionBoundary>
        </div>
        {side && (
          // empty (nothing to show yet) -> gone, so phones get no stray gap
          <div className="min-w-0 space-y-4 empty:hidden sm:space-y-6">
            <SectionBoundary name="Today's sentence">
              <TodaysSentence lang={lang} />
            </SectionBoundary>
            <SectionBoundary name="This week">
              <WeekGlance lang={lang} />
            </SectionBoundary>
          </div>
        )}
      </div>
      <SectionBoundary name="Discover">
        <DiscoverFold lang={lang} />
      </SectionBoundary>
    </div>
  );
}
