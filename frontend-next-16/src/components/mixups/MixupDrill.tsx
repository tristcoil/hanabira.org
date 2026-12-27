"use client";

// Contrast drill over a set of Mix-ups groups: shared QuizEngine + results,
// mastery in the shared quiz store under "mixup:<slug>". A group that crosses
// into mastery during the round gets its 済 stamped above the results.

import { useCallback, useEffect, useRef, useState } from "react";
import QuizEngine from "@/components/quiz/QuizEngine";
import ResultsScreen from "@/components/quiz/ResultsScreen";
import type { QuizStoreApi } from "@/components/quiz/useQuizStore";
import type { QuizQuestion, SessionResult } from "@/components/quiz/types";
import type { MixupGroup } from "@/data/mixups/types";
import { buildRound, type StrokeMap } from "@/features/mixups/questions";
import {
  groupBySlug,
  groupGlyphs,
  isToldApart,
  levelOf,
} from "@/features/mixups/data";
import { schedulePushMixups } from "@/features/mixups/sync";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import Seal from "./Seal";
import { mincho } from "./fonts";

/** The groups a round just carried into mastery, each stamped in turn. */
function ToldApart({ groups }: { groups: MixupGroup[] }) {
  return (
    <div className="mb-4 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-5 text-center">
      <p className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
        {groups.length === 1
          ? "You can tell these apart now"
          : `${groups.length} groups told apart`}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-4">
        {groups.slice(0, 8).map((g, i) => (
          <span
            key={g.slug}
            className="relative inline-flex items-center pl-4 pr-6 py-2.5 rounded-lg bg-gray-50 dark:bg-[#2e3440]"
          >
            <span
              lang="ja"
              className={`text-2xl font-bold text-gray-900 dark:text-[#eceff4] ${mincho.className}`}
            >
              {groupGlyphs(g)}
            </span>
            <Seal
              size="md"
              stamp={450 + i * 300}
              sound={i < 4}
              className="absolute -top-2.5 -right-2.5"
            />
          </span>
        ))}
      </div>
    </div>
  );
}

interface Props {
  groups: MixupGroup[];
  size: number;
  store: QuizStoreApi;
  onClose: () => void;
  /** Stroke paths for tap-the-stroke questions. Group pages pass their own;
   *  otherwise they're fetched per level (/api/mixups/strokes/<level>). */
  strokes?: StrokeMap;
}

export default function MixupDrill({
  groups,
  size,
  store,
  onClose,
  strokes,
}: Props) {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [session, setSession] = useState(0);
  const [results, setResults] = useState<SessionResult[] | null>(null);
  const [sessionXP, setSessionXP] = useState(0);
  // Groups already mastered when the round began - the rest can earn a stamp.
  const masteredBefore = useRef<Set<string>>(new Set());

  const kanjiLevels = [
    ...new Set(groups.filter((g) => g.family === "kanji").map(levelOf)),
  ]
    .sort()
    .join(",");
  const [fetched, setFetched] = useState<StrokeMap | null>(null);
  useEffect(() => {
    if (strokes) return;
    if (!kanjiLevels) {
      setFetched({});
      return;
    }
    let cancelled = false;
    Promise.all(
      kanjiLevels.split(",").map((l) =>
        fetch(`/api/mixups/strokes/${l}`)
          .then((r) => (r.ok ? r.json() : {}))
          .catch(() => ({})),
      ),
    ).then((parts) => {
      // A failed fetch just means no tap-the-stroke questions this round.
      if (!cancelled) setFetched(Object.assign({}, ...parts));
    });
    return () => {
      cancelled = true;
    };
  }, [strokes, kanjiLevels]);
  const strokeMap = strokes ?? fetched;

  const start = useCallback(
    (only?: MixupGroup[]) => {
      const pool = only ?? groups;
      masteredBefore.current = new Set(
        pool
          .filter((g) => isToldApart(store.stats.mastery, g.slug))
          .map((g) => g.slug),
      );
      setResults(null);
      setSessionXP(0);
      setSession((n) => n + 1);
      setQuestions(
        buildRound(
          pool,
          size,
          only ? {} : store.stats.mastery,
          Math.random,
          strokeMap ?? undefined,
        ),
      );
    },
    [groups, size, store.stats.mastery, strokeMap],
  );

  // Build once the store (weak groups first) and the strokes have loaded.
  useEffect(() => {
    if (store.mounted && strokeMap && session === 0) start();
  }, [store.mounted, strokeMap, session, start]);

  if (results) {
    const stamped = [
      ...new Set(results.map((r) => r.question.itemKey.replace(/^mixup:/, ""))),
    ]
      .filter(
        (slug) =>
          !masteredBefore.current.has(slug) &&
          isToldApart(store.stats.mastery, slug),
      )
      .map(groupBySlug)
      .filter((g): g is MixupGroup => !!g);
    return (
      <>
        {stamped.length > 0 && <ToldApart groups={stamped} />}
        <ResultsScreen
          results={results}
          sessionXP={sessionXP}
          onRetryMisses={() => {
            const missed = [
              ...new Set(
                results
                  .filter((r) => !r.firstTryCorrect)
                  .map((r) => r.question.itemKey.replace(/^mixup:/, "")),
              ),
            ]
              .map(groupBySlug)
              .filter((g): g is MixupGroup => !!g);
            start(missed.length ? missed : undefined);
          }}
          onNewRound={() => start()}
          onBackToSetup={onClose}
        />
      </>
    );
  }

  if (!questions.length)
    return (
      <p className="text-sm text-gray-500 dark:text-[#81a1c1]">Loading…</p>
    );

  return (
    <QuizEngine
      key={session}
      questions={questions}
      sfxEnabled
      autoAdvance={false}
      onAnswer={(q, correct, firstTry, xpDelta, streak, pickedId) => {
        store.recordAnswer(q.itemKey, correct, firstTry);
        // Remember which look-alike or sound-alike was picked - it feeds the
        // personal "Your mix-ups" card (locally and on the server). Skipped for
        // meaning choices (English) and 読 readings (kana, not words).
        const group = groupBySlug(q.itemKey.replace(/^mixup:/, ""));
        const family = group?.family;
        const picked = q.choices.find((c) => c.id === pickedId);
        const target = q.choices.find((c) => c.id === q.correctId);
        // Log the words themselves: 自他 labels carry their reading
        // ("開く（あく）") and ear pairs show the kana (でんき is 電気).
        const word = (label: string) => {
          const bare = label.replace(/（[^）]*）$/, "");
          const member = group?.members.find(
            (m) => m.text === bare || (family === "minimal" && (m.reading ?? m.text) === bare),
          );
          return member?.text ?? bare;
        };
        const between = family !== "dokei" && picked?.lang === "ja" && target?.lang === "ja";
        // A kanji group's answer is a character: the kanji plane.
        const tags = { lang: "ja" as const, ...(family === "kanji" ? { subject: "kanji" as const } : {}) };
        if (!correct && between && picked && target)
          store.recordConfusion(word(target.label), word(picked.label), firstTry, tags);
        // Telling the look-alikes apart on the first try is evidence for the
        // word itself.
        if (correct && firstTry && between && target)
          vocabularyActivityLogger.logQuizCorrect(word(target.label), "", undefined, tags);
        if (xpDelta > 0) store.addXP(xpDelta);
        if (streak > 0) store.reportStreak(streak);
      }}
      onComplete={(r, xp) => {
        setResults(r);
        setSessionXP(xp);
        store.recordRoundComplete();
        schedulePushMixups();
      }}
      onExit={onClose}
    />
  );
}
