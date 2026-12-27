"use client";

/**
 * Progress: am I keeping at it (Your streak: the week, the calendar or the
 * weekly bars, freezes, achievements) and am I understanding more
 * (Understanding: the coverage line, words known, doors to the detail).
 * Side by side from lg, stacked on phones. Then By tool (practice milestone,
 * the last 30 days, every deck) and the folded detail (MoreStats). The
 * shell's useHashTarget reveals #habit #achievements #understanding #tools
 * and opens #knowledge-detail #activity-detail #immersion.
 */

import type { PanelProps } from "../shell/types";
import SectionBoundary from "../shell/SectionBoundary";
import { useStudyLang } from "../shared/useStudyLang";
import ByToolCard from "./ByToolCard";
import MoreStats from "./MoreStats";
import StreakCard from "./StreakCard";
import UnderstandingCard from "./UnderstandingCard";

export default function ProgressTab({ anchor }: PanelProps) {
  void anchor;
  const { lang } = useStudyLang();

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-2">
        <SectionBoundary name="streak">
          <StreakCard />
        </SectionBoundary>
        <SectionBoundary name="understanding">
          <UnderstandingCard lang={lang} />
        </SectionBoundary>
      </div>
      <SectionBoundary name="by tool">
        <ByToolCard />
      </SectionBoundary>
      <MoreStats lang={lang} />
    </div>
  );
}
