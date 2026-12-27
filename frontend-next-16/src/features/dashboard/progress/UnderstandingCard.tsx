"use client";

/**
 * Progress › Understanding (#understanding): am I understanding more?
 * Japanese: the share of what's said in our videos that is in words you know,
 * its growth line, words known and the Level, all from ONE
 * coverage-history?days=180 response (same newest snapshot everywhere).
 * Every words-known count opens the Words tab on those words;
 * the detail is in Detailed stats below.
 */

import { useEffect, type ComponentType } from "react";
import Link from "next/link";
import { ArrowTrendingUpIcon } from "@heroicons/react/24/outline";
import CoverageGrowthChart from "@/components/coverage/CoverageGrowthChart";
import { refreshLevel } from "@/hooks/useLevel";
import { bandFor } from "@/features/quest/level";
import { makeAuthenticatedRequest } from "@/utils/api";
import { API_LANG, LANG_NAME, type StudyLang } from "@/lib/studyLang";
import { invalidateCached, useCached } from "../shared/cachedRequest";
import { countLink, langTables, wordsHref, type LangLink, type UnderstandingSpec } from "../shared/langTables";
import { useDashboardSession } from "../shared/session";
import { card, cardBody, chip, hashTarget, muted, primaryBtn, secondaryText, sectionHeaderCompact, sectionTitle, skeleton, tint } from "../shared/ui";
import { COVERAGE_ENDPOINT, COVERAGE_REFRESH_ENDPOINT, parseCoverageHistory, parseKnownSnapshots, weeklyChange } from "./coverage";
import { todayKey } from "./localDate";
import { Door, RetryLine } from "./states";

interface BodyProps {
  lang: StudyLang;
  spec: UnderstandingSpec;
}

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${Math.abs(n).toLocaleString("en-US")}`;

/** The knowledge home first, the rest quieter. */
function Doors({ doors }: { doors: LangLink[] }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      {doors.map((door, i) => (
        <Door key={door.href} href={door.href} quiet={i > 0}>
          {door.label}
        </Door>
      ))}
    </div>
  );
}

function Loading() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className={`${skeleton} h-9 w-32`} />
      <div aria-hidden="true" className={`${skeleton} h-3 w-3/4`} />
      <div aria-hidden="true" className={`${skeleton} h-36 w-full`} />
    </div>
  );
}

// a new account's first snapshot is taken once per page session and account
const refreshTried = new Set<string>();

/** Coverage of our (Japanese) video corpus, its line, words known, the Level. */
function CoverageBody({ lang, spec }: BodyProps) {
  const { sub, idToken } = useDashboardSession();
  const { data, loading, reload } = useCached(COVERAGE_ENDPOINT, { parse: parseCoverageHistory });

  // A brand-new learner has no snapshot until the nightly pass: take the first one now.
  const empty = data !== null && data.snapshots.length === 0 && data.latest === null;
  useEffect(() => {
    if (!empty || refreshTried.has(sub)) return;
    refreshTried.add(sub);
    makeAuthenticatedRequest("POST", COVERAGE_REFRESH_ENDPOINT, idToken, {})
      .then((fresh: { pct?: unknown } | null) => {
        if (typeof fresh?.pct !== "number") return;
        invalidateCached(COVERAGE_ENDPOINT);
        // Today's week line and the chrome's Level read the same snapshots
        void refreshLevel();
      })
      .catch(() => {
        /* the explanation below stays; the nightly pass will catch up */
      });
  }, [empty, sub, idToken]);

  if (!data) return loading ? <Loading /> : <RetryLine onRetry={() => void reload()}>Couldn&apos;t load your understanding numbers</RetryLine>;

  const newest = data.snapshots[data.snapshots.length - 1];
  const pct = data.latest ?? newest?.pct ?? null;
  const known = data.knownWords ?? newest?.knownWords ?? null;
  const knownChange = weeklyChange(
    data.snapshots.map((s) => ({ date: s.date, value: s.knownWords })),
    todayKey(),
  );

  // Before any known words there is nothing to measure yet: say what the number will be.
  if (pct === null || (pct === 0 && !known)) {
    return (
      <div className="space-y-4">
        <p className={`text-base ${secondaryText}`}>Your number appears once you know a few words.</p>
        <p className={`text-sm ${muted}`}>
          It is how much of what&apos;s said in our Japanese videos is in words you know, updated every night.
        </p>
        <Link href={langTables.pathStart[lang]} className={primaryBtn}>
          Start the guided path
        </Link>
        <Doors doors={spec.doors} />
      </div>
    );
  }

  const delta = data.delta7d;
  const level = data.level;
  const band = level !== null ? bandFor(level) : null;

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-3xl font-bold tabular-nums text-gray-900 dark:text-[#eceff4]">{pct}%</span>
          {delta !== null && delta !== 0 && (
            <span className={`${chip} ${delta > 0 ? tint.success : tint.neutral}`}>{signed(delta)} this week</span>
          )}
        </div>
        <p className={`mt-1 text-sm ${secondaryText}`}>
          of what&apos;s said in our Japanese videos is in words you know
          <span className={muted}> · updated nightly</span>
        </p>
      </div>

      {data.snapshots.length >= 2 ? (
        <CoverageGrowthChart data={data} />
      ) : (
        <p className={`text-sm italic ${muted}`}>Your line appears after a few days.</p>
      )}

      {(known !== null || (level !== null && band)) && (
        <div className="space-y-1 text-sm text-gray-700 dark:text-[#d8dee9]">
          {known !== null && (
            <p>
              <Link href={wordsHref({ status: "known" })} className={countLink}>
                {known.toLocaleString("en-US")} words known
              </Link>
              {knownChange !== null && knownChange !== 0 && <span className={muted}> ({signed(knownChange)} this week)</span>}
            </p>
          )}
          {level !== null && band && (
            <p>
              Level {level}{" "}
              <span lang="ja">{band.jp}</span> {band.romaji}
              <span className={muted}>
                {" · "}
                {data.toNextLevel !== null ? `${data.toNextLevel.toLocaleString("en-US")} words to Level ${level + 1}` : "the top Level"}
              </span>
            </p>
          )}
        </div>
      )}

      <Doors doors={spec.doors} />
    </div>
  );
}

/** Words known from the language's nightly snapshots. */
function SnapshotsBody({ lang, spec }: BodyProps) {
  // days=8: the same request as Today's week line, so the two share one cached answer
  const { data, loading, reload } = useCached(`/f-api/v1/knowledge-snapshots?days=8&lang=${API_LANG[lang]}`, {
    parse: parseKnownSnapshots,
  });
  if (!data) return loading ? <Loading /> : <RetryLine onRetry={() => void reload()}>Couldn&apos;t load your {LANG_NAME[lang]} numbers</RetryLine>;

  const newest = data[data.length - 1];
  const change = weeklyChange(
    data.map((s) => ({ date: s.date, value: s.known })),
    todayKey(),
  );
  return (
    <div className="space-y-4">
      {newest ? (
        <p className="text-gray-900 dark:text-[#eceff4]">
          <Link href={wordsHref({ status: "known" })} className={countLink}>
            <span className="text-3xl font-bold tabular-nums">{newest.known.toLocaleString("en-US")}</span>
            <span className="text-base font-medium"> {LANG_NAME[lang]} words known</span>
          </Link>
          {change !== null && change !== 0 && <span className={`text-sm ${muted}`}> · {signed(change)} this week</span>}
        </p>
      ) : (
        <p className={`text-base ${secondaryText}`}>Your {LANG_NAME[lang]} word count appears once you know a few words.</p>
      )}
      <Doors doors={spec.doors} />
    </div>
  );
}

const BODY: Record<UnderstandingSpec["source"], ComponentType<BodyProps>> = {
  coverage: CoverageBody,
  snapshots: SnapshotsBody,
};

export default function UnderstandingCard({ lang }: { lang: StudyLang }) {
  const spec = langTables.understanding[lang];
  const Body = BODY[spec.source];
  return (
    <section id="understanding" aria-labelledby="understanding-title" className={`${card} ${hashTarget}`}>
      <div className={sectionHeaderCompact}>
        <h2 id="understanding-title" className={sectionTitle}>
          <ArrowTrendingUpIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
          Understanding
        </h2>
      </div>
      <div className={cardBody}>
        <Body lang={lang} spec={spec} />
      </div>
    </section>
  );
}
