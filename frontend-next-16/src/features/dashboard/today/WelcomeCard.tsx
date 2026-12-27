"use client";

/**
 * Day one: the account owns no cards, no path progress, no video and no
 * class. Instead of a page of zeros, one clear start (the guided path) and
 * three quiet alternatives for learners who arrive with something already.
 * No streak line, checklist or counts.
 */

import { useEffect, useId, useState } from "react";
import { useUser } from "@/lib/localUser";
import { ArrowTrendingUpIcon, DocumentArrowUpIcon, RectangleStackIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { useStreak } from "@/hooks/useStreak";
import { refreshSrsDue } from "@/hooks/useSrsDue";
import { fetchFrequencyPreview } from "@/features/knowledge/headStart";
import { LANG_NAME, type StudyLang } from "@/lib/studyLang";
import { useDashboardModals } from "../shell/DashboardModals";
import { langTables } from "../shared/langTables";
import Row from "../shared/Row";
import { card } from "../shared/ui";
import LeadRow from "./LeadRow";
import TodayHeader from "./TodayHeader";

/** Up to this many active days the header still welcomes; after it, it is "Today". */
const WELCOME_DAYS = 2;
const CORPUS_TOP_N = 500;

// Public corpus statistics: one request per page session, nothing on failure.
let corpusShare: Promise<number | null> | null = null;
function topWordsShare(): Promise<number | null> {
  corpusShare ??= fetchFrequencyPreview(CORPUS_TOP_N).then((preview) => {
    const pct = preview?.predictedPct;
    return preview?.ready && typeof pct === "number" && pct > 0 ? Math.round(pct) : null;
  });
  return corpusShare;
}

function useCorpusShare(enabled: boolean): number | null {
  const [pct, setPct] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    topWordsShare().then((value) => {
      if (alive) setPct(value);
    });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return enabled ? pct : null;
}

export default function WelcomeCard({ lang }: { lang: StudyLang }) {
  const titleId = useId();
  const { user } = useUser();
  const { data: streak } = useStreak();
  const { openAnkiImport } = useDashboardModals();
  const welcome = langTables.welcome[lang];
  const share = useCorpusShare(welcome.corpusLine);
  const firstDays = (streak?.totalLogins ?? 0) <= WELCOME_DAYS;
  const name = typeof user?.given_name === "string" && user.given_name ? `, ${user.given_name}` : "";

  return (
    <section aria-labelledby={titleId} className={card}>
      <TodayHeader id={titleId} title={firstDays ? `Welcome${name} - let's get you started` : "Today"} date={!firstDays} />
      {share !== null && (
        <p className="px-4 pt-3 text-sm text-gray-600 dark:text-[#d8dee9] sm:px-6">
          The {CORPUS_TOP_N} most common words cover {share}% of what&apos;s said in our {LANG_NAME[lang]} videos.
        </p>
      )}
      <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
        <LeadRow
          icon={SparklesIcon}
          item={{
            kind: "path",
            key: "start",
            title: "Start the guided path",
            subtitle: "From zero to real content, one short lesson at a time",
            href: langTables.pathStart[lang],
            action: "Start",
          }}
        />
        {welcome.headStartHref && (
          <Row
            icon={ArrowTrendingUpIcon}
            title={`Already know some ${LANG_NAME[lang]}?`}
            subtitle="Set your level in 2 minutes"
            href={welcome.headStartHref}
            className="sm:px-6"
          />
        )}
        <Row
          icon={DocumentArrowUpIcon}
          title="Coming from Anki? Import your deck"
          onClick={() => openAnkiImport({ lang, onImported: () => void refreshSrsDue() })}
          className="sm:px-6"
        />
        {welcome.starterDeckHref && (
          <Row
            icon={RectangleStackIcon}
            title="Prefer flashcards? Add a starter deck"
            subtitle="Words, kanji and grammar for JLPT N5"
            href={welcome.starterDeckHref}
            className="sm:px-6"
          />
        )}
      </div>
    </section>
  );
}
