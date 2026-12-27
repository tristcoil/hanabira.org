"use client";

/**
 * Progress › Detailed stats (#details): everything the pre-tabs dashboard
 * showed beyond the streak, Understanding and By tool, as an index - one
 * quiet row per stat under three small group labels. A row opens just that
 * stat (its body mounts, and fetches, only then; the choice is remembered),
 * so the depth stays one tap away without the old wall of boxes.
 * Group anchors: #knowledge-detail #activity-detail #immersion, plus #level.
 * The level card, state bar, grammar/kanji collections and leeches came
 * here from the retired /my-knowledge
 * Progress views (the rest of those views was already on the dashboard).
 * Every row reads the study language's own data: JLPT material (milestones,
 * kanji, the level profile) is Japanese only, the maps and the growth chart
 * ask for the language (API_LANG).
 */

import type { ReactNode } from "react";
import { ChartBarSquareIcon } from "@heroicons/react/24/outline";
import AlmostReadableCard from "@/components/AlmostReadableCard";
import CoverageMilestones from "@/components/CoverageMilestones";
import GrammarCollectionCard from "@/components/GrammarCollectionCard";
import GrammarMapSummary from "@/components/GrammarMapSummary";
import KanjiCollectionCard from "@/components/KanjiCollectionCard";
import KnowledgeGrowthChart from "@/components/KnowledgeGrowthChart";
import KnowledgeMapSummary from "@/components/KnowledgeMapSummary";
import KnowledgeStateBar from "@/components/knowledge/KnowledgeStateBar";
import LanguageProfile from "@/components/LanguageProfile";
import LeechClusters from "@/components/LeechClusters";
import LevelCard from "@/components/LevelCard";
import RecentActivityTimeline from "@/components/RecentActivityTimeline";
import VocabularyActivityGraph from "@/components/VocabularyActivityGraph";
import WeakPoints from "@/components/WeakPoints";
import YouTubeStats from "@/components/YouTubeStats";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import { API_LANG, type StudyLang } from "@/lib/studyLang";
import SectionBoundary from "../shell/SectionBoundary";
import Disclosure from "../shared/Disclosure";
import { langTables } from "../shared/langTables";
import { useCached } from "../shared/cachedRequest";
import { useDashboardSession } from "../shared/session";
import { card, hashTarget, muted, sectionHeader, sectionTitle } from "../shared/ui";
import { FLIPS_ENDPOINT, parseLifetimeFlips } from "./ByToolCard";
import MiningStatsCard from "./MiningStatsCard";
import { LoadingLines } from "./states";

/** Kanji, the JLPT milestones and level profile are Japanese material. */
const JAPANESE_DETAIL: Record<StudyLang, boolean> = {
  ja: true,
};

const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;
const NO_QUIZ = { totalGP: 0, completedGP: 0, partialGP: 0 };

/**
 * The JLPT level profile from the account's own knowledge: words known per
 * JLPT list (known-words jlptCoverage, the live Tanos lists) and grammar
 * known per level (grammar-status byLevel). Mounts only when its row opens.
 */
function LevelProfile() {
  const knowledge = useWordKnowledge("ja");
  const grammar = useGrammarStatus("ja");
  const flips = useCached(FLIPS_ENDPOINT, { parse: parseLifetimeFlips });
  const vocab = knowledge?.jlptCoverage ?? null;

  if (!knowledge || !grammar.ready) return <LoadingLines lines={4} />;
  const knownAny = vocab !== null && JLPT_LEVELS.some((level) => (vocab[level]?.known ?? 0) > 0);
  if (!vocab || !knownAny) {
    return <p className={`text-sm italic ${muted}`}>Your profile appears once you know a few words from the JLPT lists.</p>;
  }
  // Focus areas read "N5 Vocabulary" rows from the same counts.
  const known: Record<string, number> = {};
  const totals: Record<string, number> = {};
  for (const level of JLPT_LEVELS) {
    known[level] = vocab[level]?.known ?? 0;
    totals[level] = vocab[level]?.total ?? 0;
  }
  return (
    <div className="space-y-4">
      <LanguageProfile vocab={vocab} grammar={grammar.status?.counts.byLevel ?? null} totalFlips={flips.data ?? 0} />
      <WeakPoints knownWordCounts={known} totalWords={totals} quizStats={NO_QUIZ} />
    </div>
  );
}

/** One index row: a quiet full-width toggle; its stat renders on an inset panel below. */
function Row({ id, title, anchors, children }: { id: string; title: string; anchors?: string[]; children: ReactNode }) {
  return (
    <Disclosure id={id} anchors={anchors} title={title} level={3} variant="plain" dense bodyClassName="bg-gray-50 p-3 dark:bg-[#2e3440] sm:p-4">
      <SectionBoundary name={title}>{children}</SectionBoundary>
    </Disclosure>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className={`px-4 pb-1 pt-4 text-xs font-medium sm:px-6 ${muted}`}>{label}</p>
      <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">{children}</div>
    </div>
  );
}

export default function MoreStats({ lang }: { lang: StudyLang }) {
  const { idToken } = useDashboardSession();
  const japanese = JAPANESE_DETAIL[lang];
  const wordMap = langTables.wordMapHref[lang] !== null;

  return (
    <section id="details" aria-labelledby="details-title" className={`${hashTarget} ${card} pb-2`}>
      <div className={sectionHeader}>
        <h2 id="details-title" className={sectionTitle}>
          <ChartBarSquareIcon className="h-5 w-5" aria-hidden="true" />
          Detailed stats
        </h2>
      </div>
      <Group label="Knowledge">
        {japanese && (
          <Row id="stat-hanabira-level" title="Level" anchors={["level"]}>
            <LevelCard />
          </Row>
        )}
        {japanese && (
          <Row id="stat-states" title="Vocabulary by state">
            <KnowledgeStateBar idToken={idToken} />
          </Row>
        )}
        
        {/* #knowledge-detail opens the group's first row in every language */}
        <Row id="stat-growth" title="Known words over time" anchors={japanese ? undefined : ["knowledge-detail"]}>
            <KnowledgeGrowthChart idToken={idToken} lang={API_LANG[lang]} />
        </Row>
        {japanese && (
          <Row id="stat-milestones" title="Vocabulary milestones" anchors={["knowledge-detail"]}>
            <CoverageMilestones idToken={idToken} />
          </Row>
        )}
        {wordMap && (
          <Row id="stat-word-map" title="Word map">
            <KnowledgeMapSummary token={idToken} lang={lang} />
          </Row>
        )}
        <Row id="stat-grammar-map" title="Grammar map">
          <GrammarMapSummary token={idToken} lang={lang} />
        </Row>
        {japanese && (
          <>
            <Row id="stat-grammar-known" title="Grammar points known">
              <GrammarCollectionCard />
            </Row>
            <Row id="stat-kanji" title="Kanji collection">
              <div className="space-y-4">
                <KanjiCollectionCard />
                <AlmostReadableCard variant="compact" />
              </div>
            </Row>
            <Row id="stat-leeches" title="Leech clusters">
              <LeechClusters idToken={idToken} />
            </Row>
            <Row id="stat-level" title="JLPT level profile">
              <LevelProfile />
            </Row>
          </>
        )}
      </Group>
      <Group label="Activity">
        <Row id="stat-vocab-activity" title="Card flips and words learned" anchors={["activity-detail"]}>
            <div className="rounded-lg bg-white p-3 dark:bg-[#3b4252]">
              <VocabularyActivityGraph authToken={idToken} embedded />
            </div>
        </Row>
        <Row id="stat-timeline" title="Recent activity">
          <RecentActivityTimeline idToken={idToken} />
        </Row>
      </Group>
      <Group label="Immersion">
        <Row id="stat-youtube" title="YouTube immersion" anchors={["immersion"]}>
          <YouTubeStats idToken={idToken} />
        </Row>
        <Row id="stat-mining" title="Sentence mining">
          <MiningStatsCard lang={lang} />
        </Row>
      </Group>
    </section>
  );
}
