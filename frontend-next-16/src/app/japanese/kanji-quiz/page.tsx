"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { getTokens } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import {
  FireIcon,
  Squares2X2Icon,
  SparklesIcon,
  BookOpenIcon,
  PencilIcon,
  LanguageIcon,
  ChatBubbleBottomCenterTextIcon,
  LinkIcon,
  MapIcon,
} from "@heroicons/react/24/outline";
import { Chip, ChipRow, Disclosure, LobbyHero, ModeChips, ModeOption, QuizHeader, useQuizSettings } from "@/components/quiz/Lobby";
import StatsDisclosure from "@/components/quiz/StatsDisclosure";
import QuizEngine from "@/components/quiz/QuizEngine";
import { confusedWithFor, withMixupLinks } from "@/features/mixups/pairs";
import MatchRound, { MatchResult } from "@/components/quiz/MatchRound";
import ResultsScreen from "@/components/quiz/ResultsScreen";
import { MasteryEntry, firstTry, isMasteredEntry, useQuizStore } from "@/components/quiz/useQuizStore";
import { QuizQuestion, SessionResult, type SessionEndInfo } from "@/components/quiz/types";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import { useWeakKanji } from "@/features/coverage/useWeakKanji";
import { queueKanji } from "@/features/coverage/kanjiQueue";
import {
  JlptLevel,
  KanjiDataset,
  KanjiInfo,
  LEVELS,
  PART_COUNT,
  buildKanjiWordIndex,
  fetchWordPool,
  loadKanjiDataset,
  partsFor,
} from "./kanjiData";
import {
  GenContext,
  MatchBoardPair,
  SessionMode,
  generateMatchBoards,
  generateSession,
  matchPairToResultQuestion,
  testedWordOf,
  toMatchPairs,
} from "./kanjiQuestionGen";

const ROUND_SIZE = 10;
const MATCH_BOARD_SIZE = 6;
const MATCH_BOARDS = 2;
const SETUP_KEY = "hanabira_kanji_quiz_setup_v1"; // level/mode/part

type PageMode = SessionMode | "match";

const MODE_OPTIONS: ModeOption<PageMode>[] = [
  { id: "mixed", label: "Mixed", jp: "ミックス", icon: SparklesIcon, desc: "Readings, spellings and meanings, rotating" },
  { id: "reading", label: "Reading", jp: "漢字読み", icon: BookOpenIcon, desc: "Pick the correct reading of a word" },
  { id: "typed", label: "Type it", jp: "読み入力", icon: PencilIcon, desc: "Type the reading yourself - romaji turns into kana" },
  { id: "orthography", label: "Spelling", jp: "表記", icon: LanguageIcon, desc: "Pick the correct kanji for a kana word" },
  { id: "meaning", label: "Meaning", jp: "意味", icon: ChatBubbleBottomCenterTextIcon, desc: "Pick the meaning of a kanji" },
  { id: "glyph", label: "Kanji pick", jp: "漢字選び", icon: Squares2X2Icon, desc: "Pick the kanji for a meaning, among look-alikes" },
  { id: "match", label: "Match", jp: "組合せ", icon: LinkIcon, desc: "Pair kanji with words that contain them" },
];

type Phase = "setup" | "loading" | "play" | "results";

/** What a round drills: a part of the level, the weakest first, or the
 *  kanji the learner is studying in their flashcards. */
type DrillScope = "part" | "weakest" | "mine";

/** Smart Mix: the account's weak kanji (leech, low drill accuracy, due)
 *  first, then this device's most-missed unmastered kanji, then unseen, then
 *  the rest. */
function pickWeakest(
  pool: KanjiInfo[],
  mastery: Record<string, MasteryEntry>,
  n: number,
  serverWeak: string[] = []
): KanjiInfo[] {
  const byLiteral = new Map(pool.map((k) => [k.literal, k]));
  const server = serverWeak.map((c) => byLiteral.get(c)).filter((k): k is KanjiInfo => !!k);
  const scored = pool.map((k) => {
    const m = mastery[`kanji:${k.literal}`];
    const ft = firstTry(m);
    return { k, attempts: ft.seen, correct: ft.correct, wrong: ft.wrong, mastered: isMasteredEntry(m) };
  });
  const weak = scored
    .filter((s) => s.attempts > 0 && !s.mastered)
    .sort((a, b) => b.wrong - a.wrong || a.correct - b.correct);
  // No history yet: new kanji in a fresh order, not level order every time.
  const fresh = [...scored.filter((s) => s.attempts === 0)].sort(() => Math.random() - 0.5);
  const picked: KanjiInfo[] = [];
  const seen = new Set<string>();
  for (const k of [...server, ...weak.map((s) => s.k), ...fresh.map((s) => s.k), ...scored.map((s) => s.k)]) {
    if (picked.length >= n) break;
    if (seen.has(k.literal)) continue;
    seen.add(k.literal);
    picked.push(k);
  }
  return picked;
}

const KanjiQuizPage: React.FC = () => {
  const store = useQuizStore();
  // Portal-wide kanji knowledge (flashcards + drawing) - adds
  // known/learning tints to the part map beside the device-local mastery.
  const serverKanji = useKnownKanji();
  const [dataset, setDataset] = useState<KanjiDataset | null>(null);
  const [phase, setPhase] = useState<Phase>("setup");
  const [level, setLevel] = useState<JlptLevel>("N5");
  const [partIdx, setPartIdx] = useState(0);
  const [scope, setScope] = useState<DrillScope>("part");
  const [mode, setMode] = useState<PageMode>("mixed");
  // The account's weak kanji (signed-in; empty for guests). pickWeakest keeps
  // only the ones in the level's pool.
  const weakKanji = useWeakKanji();
  const serverWeak = useMemo(
    () => [...weakKanji.leech, ...weakKanji.weak, ...weakKanji.due],
    [weakKanji]
  );

  const { user } = useUser();
  const userId = user?.sub || "";
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  useEffect(() => {
    if (userId) getTokens(setTokens).catch(() => {});
  }, [user, userId]);
  const { showToast } = useToast();
  const [settings, updateSettings] = useQuizSettings();
  const [loadError, setLoadError] = useState(false);
  const [setupLoaded, setSetupLoaded] = useState(false);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [matchBoards, setMatchBoards] = useState<MatchBoardPair[][]>([]);
  const [boardIdx, setBoardIdx] = useState(0);
  const [matchXP, setMatchXP] = useState(0);
  const [sessionId, setSessionId] = useState(0);
  const [lastResults, setLastResults] = useState<SessionResult[]>([]);
  const [lastXP, setLastXP] = useState(0);
  const [lastInfo, setLastInfo] = useState<SessionEndInfo | undefined>(undefined);
  const ctxRef = useRef<GenContext | null>(null);
  const matchResultsRef = useRef<SessionResult[]>([]);

  const loadData = useCallback(() => {
    setLoadError(false);
    loadKanjiDataset().then(setDataset).catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    loadData();
    // Restore last setup, then let ?level=/?mode= deep links override it.
    try {
      const stored = JSON.parse(localStorage.getItem(SETUP_KEY) || "null");
      if (stored) {
        if ((LEVELS as string[]).includes(stored.level)) setLevel(stored.level);
        if (MODE_OPTIONS.some((m) => m.id === stored.mode)) setMode(stored.mode);
        if (Number.isInteger(stored.partIdx) && stored.partIdx >= 0) {
          setPartIdx(stored.partIdx);
        }
        if (stored.scope === "weakest" || stored.scope === "mine") setScope(stored.scope);
        else if (stored.smartMix === true) setScope("weakest");
      }
    } catch {
      /* ignore */
    }
    const params = new URLSearchParams(window.location.search);
    const lvl = params.get("level")?.toUpperCase();
    if (lvl && (LEVELS as string[]).includes(lvl)) {
      setLevel(lvl as JlptLevel);
      setPartIdx(0);
    }
    const m = params.get("mode");
    if (m && MODE_OPTIONS.some((o) => o.id === m)) setMode(m as PageMode);
    setSetupLoaded(true);
  }, [loadData]);

  // Remember the setup across visits, and clear a stale error banner when the
  // user changes any selection (the error may not apply to the new choice).
  useEffect(() => {
    if (!setupLoaded) return;
    try {
      localStorage.setItem(SETUP_KEY, JSON.stringify({ level, mode, partIdx, scope }));
    } catch {
      /* ignore */
    }
    setLoadError(false);
  }, [level, mode, partIdx, scope, setupLoaded]);

  const parts = useMemo(
    () => dataset ? partsFor(level, dataset.byLevel) : [],
    [dataset, level]
  );
  const safePartIdx = Math.min(partIdx, Math.max(0, parts.length - 1));
  const partKanji = parts[safePartIdx] || [];
  const levelKanji = useMemo(() => dataset ? dataset.byLevel[level] : [], [dataset, level]);
  // "My kanji": this level's kanji the learner is learning or has queued in
  // their flashcards. The chip hides when there are none, and a
  // remembered "mine" scope falls back to the part.
  const myKanji = useMemo(
    () =>
      serverKanji
        ? levelKanji.filter((k) => serverKanji.learning.has(k.literal) || serverKanji.queued.has(k.literal))
        : [],
    [serverKanji, levelKanji]
  );
  const mine = scope === "mine" && myKanji.length > 0;
  const smartMix = scope === "weakest";
  const scopeKanji = mine ? myKanji : partKanji;

  const levelKeys = useMemo(
    () => levelKanji.map((k) => `kanji:${k.literal}`),
    [levelKanji]
  );

  const startSession = useCallback(
    async (targets?: KanjiInfo[]) => {
      if (!dataset) return;
      setPhase("loading");
      setLoadError(false);
      try {
        const words = await fetchWordPool(level);
        const ctx: GenContext = {
          level,
          partKanji: mine ? myKanji : parts[safePartIdx] || [],
          levelKanji: dataset.byLevel[level],
          allKanji: dataset.all,
          kanjiByLiteral: new Map(dataset.all.map((k) => [k.literal, k])),
          wordIndex: buildKanjiWordIndex(words),
          levelWords: words,
          wordSet: new Set(words.map((w) => w.word)),
        };
        ctxRef.current = ctx;

        const effectiveTargets =
          targets ??
          (smartMix
            ? pickWeakest(dataset.byLevel[level], store.stats.mastery, ROUND_SIZE, serverWeak)
            : undefined);

        if (mode === "match") {
          // Small retry sets make a trivial board - drill them as MCQ instead.
          const boards =
            !effectiveTargets || effectiveTargets.length >= 3
              ? generateMatchBoards(
                  ctx,
                  MATCH_BOARD_SIZE,
                  effectiveTargets
                    ? Math.ceil(effectiveTargets.length / MATCH_BOARD_SIZE)
                    : MATCH_BOARDS,
                  effectiveTargets
                )
              : [];
          if (boards.length > 0) {
            setMatchBoards(boards);
            setBoardIdx(0);
            setMatchXP(0);
            matchResultsRef.current = [];
            setSessionId((n) => n + 1);
            setPhase("play");
            return;
          }
          // Fall through to MCQ when no unambiguous board could be built -
          // say so instead of silently switching modes on the user.
          showToast({
            type: "info",
            message: "Not enough example words for a match board",
            description: "Running these as multiple-choice questions instead.",
          });
        }

        setMatchBoards([]);
        const qs = generateSession(
          ctx,
          mode === "match" ? "mixed" : mode,
          effectiveTargets ? Math.max(effectiveTargets.length, 1) : ROUND_SIZE,
          effectiveTargets
        );
        if (qs.length === 0) {
          setLoadError(true);
          setPhase("setup");
          return;
        }
        setQuestions(qs.map(withMixupLinks));
        setSessionId((n) => n + 1);
        setPhase("play");
      } catch {
        setLoadError(true);
        setPhase("setup");
      }
    },
    [dataset, level, mode, parts, safePartIdx, smartMix, mine, myKanji, serverWeak, store.stats.mastery, showToast]
  );

  // Misses join the kanji flashcards unrated, at the front of the next learn
  // session. Kanji already studied are left alone, so an existing card never
  // loses a stage here (queueKanji notifies the kanji plane itself).
  const sendMissesToFlashcards = useCallback(async () => {
    const missed = [
      ...new Set(
        lastResults
          .filter((r) => !r.firstTryCorrect)
          .map((r) => r.question.itemKey.replace(/^kanji:/, ""))
      ),
    ];
    if (missed.length === 0) return;
    let queued: Awaited<ReturnType<typeof queueKanji>> = null;
    try {
      queued = await queueKanji(missed);
    } catch (err) {
      showToast({
        type: "error",
        message: "Couldn't send to flashcards",
        description: "Please try again.",
      });
      throw err;
    }
    const res = queued;
    if (!res) {
      showToast({
        type: "error",
        message: "Not ready yet",
        description: "Please try again in a moment.",
      });
      throw new Error("not authenticated");
    }
    const count = (status: string) => res.results.filter((r) => r.status === status).length;
    const studying = count("studying") + count("known");
    const outside = count("not_in_deck");
    const notes = [
      studying > 0 ? `${studying} already in your flashcards` : "",
      outside > 0 ? `${outside} outside the N5-N3 decks` : "",
    ].filter(Boolean);
    showToast({
      type: "success",
      message: res.queued > 0 ? `${res.queued} kanji added to your flashcards` : "Nothing new to add",
      description:
        res.queued > 0
          ? ["They come first in your next learn session.", ...notes].join(" · ")
          : notes.join(" · ") || "These kanji are already in your flashcards.",
    });
  }, [lastResults, showToast]);

  const handleAnswer = useCallback(
    (q: QuizQuestion, correct: boolean, firstTry: boolean, xpDelta: number, streak: number, pickedId?: string) => {
      // "kanji:<c>" logs the kanji plane; the word the question showed gets
      // its own word evidence.
      store.recordAnswer(q.itemKey, correct, firstTry, correct ? undefined : confusedWithFor(q, pickedId), {
        production: !!q.typed,
        jlptLevel: `JLPT_${level}`,
        lang: "ja",
        word: testedWordOf(q) ?? undefined,
      });
      if (xpDelta > 0) store.addXP(xpDelta);
      if (streak > 0) store.reportStreak(streak);
    },
    [store, level]
  );

  const handleComplete = useCallback(
    (results: SessionResult[], sessionXP: number, info?: SessionEndInfo) => {
      // Round bonus scales with first-try accuracy (a 0/10 round is not
      // worth the same 50 XP as a clean sweep).
      const firstTry = results.filter((r) => r.firstTryCorrect).length;
      const bonus = results.length
        ? Math.round((50 * firstTry) / results.length)
        : 0;
      if (bonus > 0) store.addXP(bonus);
      store.recordRoundComplete();
      setLastResults(results);
      setLastXP(sessionXP + bonus);
      setLastInfo(info);
      setPhase("results");
    },
    [store]
  );

  // Leaving mid-round keeps what was answered: show it rather than drop it.
  const handleExit = useCallback(
    (results?: SessionResult[], sessionXP?: number) => {
      if (results && results.length > 0) handleComplete(results, sessionXP ?? 0, { endedEarly: true });
      else {
        setPhase("setup");
      }
    },
    [handleComplete]
  );

  // From the stats section: this level's trouble kanji as one round.
  const drillTrouble = useCallback(() => {
    const targets = levelKanji.filter((k) => {
      const m = store.stats.mastery[`kanji:${k.literal}`];
      return firstTry(m).wrong >= 2 && !isMasteredEntry(m);
    });
    if (targets.length === 0) {
      showToast({ type: "info", message: `No trouble kanji in ${level}`, description: "Kanji you miss twice or more show up here." });
      return;
    }
    startSession(targets.slice(0, ROUND_SIZE));
  }, [levelKanji, store.stats.mastery, level, showToast, startSession]);

  const retryMisses = useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const missed = [
      ...new Set(
        lastResults
          .filter((r) => !r.firstTryCorrect)
          .map((r) => r.question.itemKey.replace(/^kanji:/, ""))
      ),
    ]
      .map((lit) => ctx.kanjiByLiteral.get(lit))
      .filter((k): k is KanjiInfo => !!k);
    if (missed.length > 0) startSession(missed);
  }, [lastResults, startSession]);

  // ---- Match mode handlers ----
  const board = matchBoards[boardIdx];

  const handlePairAnswered = useCallback(
    (key: string, firstTryCorrect: boolean, xpDelta: number) => {
      const pair = board?.find((p) => p.key === key);
      store.recordAnswer(key, firstTryCorrect, true, undefined, {
        jlptLevel: `JLPT_${level}`,
        lang: "ja",
        word: pair && pair.word.word !== pair.kanji.literal ? pair.word.word : undefined,
      });
      if (xpDelta > 0) {
        store.addXP(xpDelta);
        setMatchXP((x) => x + xpDelta);
      }
    },
    [store, board, level]
  );

  const handleBoardComplete = useCallback(
    (results: MatchResult[]) => {
      const current = matchBoards[boardIdx];
      if (!current) return;
      const byKey = new Map(current.map((p) => [p.key, p]));
      const mapped: SessionResult[] = results
        .map((r) => {
          const p = byKey.get(r.key);
          return p
            ? { question: matchPairToResultQuestion(p), firstTryCorrect: r.firstTryCorrect }
            : null;
        })
        .filter((r): r is SessionResult => !!r);
      matchResultsRef.current = [...matchResultsRef.current, ...mapped];
      if (boardIdx + 1 < matchBoards.length) {
        setBoardIdx((i) => i + 1);
      } else {
        const all = matchResultsRef.current;
        const xp = all.filter((r) => r.firstTryCorrect).length * 10;
        handleComplete(all, xp);
      }
    },
    [matchBoards, boardIdx, handleComplete]
  );

  // The hero's focus glyph: the kanji Start is most about - the weakest in
  // Smart Mix, otherwise the part's first not-yet-mastered kanji.
  const focusKanji = useMemo(() => {
    if (!dataset) return null;
    if (smartMix)
      return pickWeakest(levelKanji, store.mounted ? store.stats.mastery : {}, 1, serverWeak)[0] ?? null;
    return scopeKanji.find((k) => !(store.mounted && store.isMastered(`kanji:${k.literal}`))) ?? scopeKanji[0] ?? null;
  }, [dataset, smartMix, levelKanji, scopeKanji, serverWeak, store]);
  const scopeKeys = smartMix ? levelKeys : scopeKanji.map((k) => `kanji:${k.literal}`);
  const scopeMastered = store.mounted ? store.masteredCount(scopeKeys) : 0;

  const help = (
    <>
      <p className="font-semibold text-gray-800 dark:text-[#eceff4]">How to play</p>
      <p>
        Pick a level, a part and a question type, then answer rounds of {ROUND_SIZE}. Tap a choice or press{" "}
        <kbd>1</kbd>–<kbd>4</kbd>; <kbd>Enter</kbd> continues.
      </p>
      <p>
        <strong>Type it</strong> asks for the reading itself: type romaji (<kbd>jikan</kbd>) or use a Japanese
        keyboard. Near misses - a missing っ, a short vowel - are named so you know what to fix.
      </p>
      <p>
        Every answer opens a mini-lesson: readings, example words with audio, stroke order and radicals. Misses come
        back later in the round; answer a kanji right 3 times to master it.
      </p>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-[#2e3440] transition-colors">
      <QuizHeader
        title="Kanji Quiz"
        store={store}
        showStats={phase !== "play"}
        settings={settings}
        onSettings={updateSettings}
        help={help}
      />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-12">
        {phase === "play" &&
          (matchBoards.length > 0 && board ? (
            <MatchRound
              key={`session-${sessionId}-board-${boardIdx}`}
              pairs={toMatchPairs(board)}
              boardLabel={`Board ${boardIdx + 1} / ${matchBoards.length}`}
              instructions="Tap a kanji, then tap a word that contains it"
              sfxEnabled={settings.sfxEnabled}
              sessionXP={matchXP}
              onPairAnswered={handlePairAnswered}
              onComplete={handleBoardComplete}
              rightLang="ja"
              onExit={() => handleExit()}
            />
          ) : (
            <QuizEngine
              key={`session-${sessionId}`}
              questions={questions}
              sfxEnabled={settings.sfxEnabled}
              autoAdvance={settings.autoAdvance}
              onAnswer={handleAnswer}
              onComplete={handleComplete}
              onExit={handleExit}
            />
          ))}

        {phase === "results" && (
          <ResultsScreen
            results={lastResults}
            sessionXP={lastXP}
            onRetryMisses={retryMisses}
            onNewRound={() => startSession()}
            onBackToSetup={() => setPhase("setup")}
            onSendMisses={tokens.idToken ? sendMissesToFlashcards : undefined}
            info={lastInfo}
            wordOf={testedWordOf}
            lang="ja"
          />
        )}

        {(phase === "setup" || phase === "loading") && (
          <div className="space-y-4">
            <LobbyHero
              focus={
                focusKanji
                  ? {
                      glyph: focusKanji.literal,
                      caption: focusKanji.meanings[0] || "",
                      label: smartMix ? "Weakest" : "Next to master",
                      href: `/kanji/${encodeURIComponent(focusKanji.literal)}`,
                    }
                  : undefined
              }
              title={`${level} kanji · ${smartMix ? "weakest first" : mine ? "my kanji" : PART_COUNT[level] > 1 ? `part ${safePartIdx + 1}` : "all"}`}
              mastered={scopeMastered}
              total={scopeKeys.length}
              startLabel={mode === "match" ? "Start matching" : `Start · ${ROUND_SIZE} questions`}
              onStart={() => startSession()}
              disabled={!dataset}
              loading={phase === "loading"}
              error={loadError ? "Couldn't load quiz content - check your connection." : null}
              onRetry={dataset ? undefined : loadData}
            >
              <ChipRow label="Level">
                {LEVELS.map((lvl) => (
                  <Chip
                    key={lvl}
                    active={level === lvl}
                    onClick={() => {
                      setLevel(lvl);
                      setPartIdx(0);
                    }}
                  >
                    {lvl}
                  </Chip>
                ))}
              </ChipRow>
              <ChipRow label="Kanji to drill">
                <Chip active={smartMix} onClick={() => setScope("weakest")} title="Your most-missed kanji first, then new ones">
                  <FireIcon className="w-4 h-4" />
                  Weakest
                </Chip>
                {myKanji.length > 0 && (
                  <Chip
                    active={mine}
                    onClick={() => setScope("mine")}
                    title="Kanji you are learning or have queued in your flashcards"
                  >
                    My kanji
                    <span className="text-xs opacity-60">{myKanji.length}</span>
                  </Chip>
                )}
                {parts.map((part, i) => (
                  <Chip
                    key={i}
                    active={!smartMix && !mine && safePartIdx === i}
                    onClick={() => {
                      setScope("part");
                      setPartIdx(i);
                    }}
                  >
                    {PART_COUNT[level] > 1 ? `Part ${i + 1}` : "All kanji"}
                    <span className="text-xs opacity-60">{part.length}</span>
                  </Chip>
                ))}
              </ChipRow>
              <ModeChips<PageMode> options={MODE_OPTIONS} value={mode} onChange={setMode} />
            </LobbyHero>

            {!smartMix && !mine && partKanji.length > 0 && (
              <Disclosure
                id="kanji-map"
                icon={MapIcon}
                title={`${level}${PART_COUNT[level] > 1 ? ` part ${safePartIdx + 1}` : ""} map`}
                meta={`${scopeMastered}/${partKanji.length}`}
              >
                <div className="px-4 py-4 sm:px-6 grid grid-cols-8 sm:grid-cols-10 md:grid-cols-12 gap-1.5">
                  {partKanji.map((k) => {
                    const mastered = store.mounted && store.isMastered(`kanji:${k.literal}`);
                    const srsKnown = serverKanji?.known.has(k.literal) ?? false;
                    const srsLearning = !srsKnown && (serverKanji?.learning.has(k.literal) ?? false);
                    return (
                      <Link
                        key={k.literal}
                        href={`/kanji/${encodeURIComponent(k.literal)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        lang="ja"
                        title={`${k.meanings[0] || k.literal}${srsKnown ? " · known in SRS" : srsLearning ? " · learning in SRS" : ""}`}
                        className={`w-full aspect-square flex items-center justify-center rounded-md text-base transition-colors ${
                          mastered || srsKnown
                            ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
                            : srsLearning
                              ? "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-800 dark:text-[#ebcb8b]"
                              : "bg-gray-50 dark:bg-[#2e3440] text-gray-700 dark:text-[#d8dee9] hover:bg-indigo-50 dark:hover:bg-[#434c5e]"
                        }`}
                      >
                        {k.literal}
                      </Link>
                    );
                  })}
                </div>
                <p className="px-4 pb-4 sm:px-6 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400 dark:text-[#81a1c1]">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-green-50 dark:bg-[#a3be8c]/30 ring-1 ring-green-200 dark:ring-[#a3be8c]/40" />
                    mastered or known
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-yellow-50 dark:bg-[#ebcb8b]/30 ring-1 ring-yellow-200 dark:ring-[#ebcb8b]/40" />
                    learning in SRS
                  </span>
                  <span>Tap a kanji to study it</span>
                </p>
              </Disclosure>
            )}
            <StatsDisclosure
              id="kanji-stats"
              store={store}
              prefix="kanji:"
              noun="kanji"
              onDrillTrouble={drillTrouble}
              drillLabel={`Drill trouble kanji in ${level}`}
            />
          </div>
        )}
      </main>
    </div>
  );
};

export default KanjiQuizPage;
