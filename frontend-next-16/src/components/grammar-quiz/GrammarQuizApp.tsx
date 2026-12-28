"use client";

// The grammar quiz (/japanese/grammar-quiz). Everything language-specific
// comes in through GrammarQuizConfig.

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { DndProvider } from "react-dnd";
import { MultiBackend } from "react-dnd-multi-backend";
import { HTML5toTouch } from "rdndmb-html5-to-touch";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import {
  ArrowLeftIcon,
  LanguageIcon,
  PencilSquareIcon,
  PuzzlePieceIcon,
  QueueListIcon,
  SpeakerWaveIcon,
  BoltIcon,
} from "@heroicons/react/24/solid";
import type { GrammarPointPayload, QuizLevel } from "@/data/grammar-quiz";
import {
  InputMode,
  ExerciseResult,
  INPUT_MODE_KEY,
  LISTENING_MODE_KEY,
  quizStorageKey,
  loadCompleted,
  saveCompleted,
  loadBookmarks,
  saveBookmarks,
  loadAccuracy,
  saveAccuracy,
  mergeCompleted,
  mergeAccuracy,
  aggregateGpResult,
  gpAccuracyPercent,
  selectWeakExercises,
  WeakExercise,
} from "@/components/grammar-quiz/logic";
import { FuriganaProvider, useFurigana } from "@/components/grammar-quiz/furigana";
import { CustomDragLayer } from "@/components/grammar-quiz/dnd";
import { BookmarkIcon } from "@/components/grammar-quiz/BookmarkIcon";
import { Exercise } from "@/components/grammar-quiz/Exercise";
import { GrammarPointCard } from "@/components/grammar-quiz/GrammarPointCard";
import { GrammarPointExercises } from "@/components/grammar-quiz/GrammarPointExercises";
import { PracticeSession } from "@/components/grammar-quiz/PracticeSession";
import QuizOptions from "./QuizOptions";
import { QuizLangProvider, useQuizLang, type QuizLang } from "@/components/grammar-quiz/langContext";
import { rateGrammarSrs } from "@/components/grammar-quiz/srsRating";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import { pointsForLang } from "@/features/knowledge/grammarStatus";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";


export interface GrammarQuizConfig {
  /** Server progress id (quiz-progress quizId). */
  quizId: string;
  /** localStorage namespace; undefined keeps the original Japanese keys. */
  storageNs?: string;
  levels: QuizLevel[];
  levelLabel: (id: string) => string;
  defaultLevelData: Record<string, GrammarPointPayload[]>;
  loadLevelData: (level: string) => Promise<GrammarPointPayload[]>;
  title: string;
  subtitle: string;
  about: React.ReactNode;
  footer: string;
  /** Grammar SRS review page; omitted hides the link and due count. */
  srsReviewHref?: string;
  /** Due count beside the review link: false hides it. The count is this
   *  language's grammar status (pTagPrefix is kept for older configs). */
  srsDueCount?: false | { pTagPrefix: string };
  /** Where a not-yet-ready level sends learners instead (JLPT Drills). */
  unreadyLevel?: { href: (id: string) => string; label: string; title: (id: string) => string };
  quizLang: QuizLang;
  /** Show the furigana toggle (Japanese only). */
  furigana: boolean;
  /** After a wrong answer, show the rule and why. Unset: unchanged behavior. */
  explainOnMiss?: boolean;
  /** Rendered above the quiz header. Unset: nothing. */
  nav?: React.ReactNode;
  /** Rendered after the main content, before the footer. Unset: nothing. */
  afterMain?: React.ReactNode;
}

const GrammarQuizBody: React.FC<{ config: GrammarQuizConfig }> = ({ config }) => {
  const ns = config.storageNs;
  const { compactLobby = false, flag: lang } = useQuizLang();
  // The learner's grammar deck in this language: point dots, the due count,
  // and the add-only review control all read this one request.
  const grammar = useGrammarStatus(lang);
  const { user } = useUser();
  const { showToast } = useToast();
  const { showFurigana, setShowFurigana } = useFurigana();
  const [tokens, setTokens] = useState<{ idToken: string; accessToken: string }>({
    idToken: "",
    accessToken: "",
  });

  useEffect(() => {
    getTokens(setTokens).catch(() => {});
  }, [user]);

  const [level, setLevel] = useState(() => config.levels.find((l) => l.ready)?.id || config.levels[0].id);

  // Exercise content - default level ships with the bundle (server-rendered),
  // any other ready levels load via dynamic import after mount.
  const [grammarData, setGrammarData] = useState<Record<string, GrammarPointPayload[]>>(
    () => config.defaultLevelData
  );
  const grammarDataRef = useRef(grammarData);
  grammarDataRef.current = grammarData;

  useEffect(() => {
    let cancelled = false;
    config.levels.filter((l) => l.ready && !grammarDataRef.current[l.id]).forEach(async (l) => {
      const data = await config.loadLevelData(l.id);
      if (!cancelled) setGrammarData((prev) => ({ ...prev, [l.id]: data }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Deep link from a classroom assignment: /japanese/grammar-quiz?level=N5&gp=N5-gp1
  // selects the level and opens that grammar point once its data is loaded.
  const deepLinkRef = useRef<{ level: string; gp: string } | null>(null);
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const l = params.get("level");
      const gp = params.get("gp");
      if (l && config.levels.some((x) => x.id === l && x.ready)) {
        // ?level alone just selects the level (links from a grammar library)
        if (gp) deepLinkRef.current = { level: l, gp };
        setLevel(l);
      }
    } catch {}
  }, []);
  useEffect(() => {
    const link = deepLinkRef.current;
    if (!link) return;
    const gp = (grammarData[link.level] || []).find((x) => x.id === link.gp);
    if (gp) {
      deepLinkRef.current = null;
      setSelectedGP(gp);
    }
  }, [grammarData]);

  // Input mode (word bank / typing / arrange) and listening mode
  const [inputMode, setInputMode] = useState<InputMode>("bank");
  const setInputModePersist = useCallback((mode: InputMode) => {
    setInputMode(mode);
    try {
      localStorage.setItem(quizStorageKey(INPUT_MODE_KEY, ns), mode);
    } catch {}
  }, []);

  const [listening, setListening] = useState(false);
  const toggleListening = useCallback(() => {
    setListening((prev) => !prev);
  }, []);

  // Progress state - loaded from localStorage after mount (SSR renders empty),
  // then merged with the server copy once tokens resolve.
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [showBookmarksOnly, setShowBookmarksOnly] = useState(false);
  const [selectedGP, setSelectedGP] = useState<GrammarPointPayload | null>(null);
  const [completed, setCompleted] = useState<Record<string, string[]>>({});
  const [accuracy, setAccuracy] = useState<Record<string, ExerciseResult>>({});
  const [localLoaded, setLocalLoaded] = useState(false);
  const [remoteSynced, setRemoteSynced] = useState(false);
  const lastPushedRef = useRef<string | null>(null);

  // Refs mirror completed/accuracy so the completion handler can make
  // same-tick decisions (per-point SRS rating) without stale state.
  const completedRef = useRef(completed);
  const accuracyRef = useRef(accuracy);
  useEffect(() => {
    completedRef.current = completed;
  }, [completed]);
  useEffect(() => {
    accuracyRef.current = accuracy;
  }, [accuracy]);

  // Grammar points already rated in this page session (one rating per point)
  const srsRatedRef = useRef<Set<string>>(new Set());

  // Exercises completed this visit - at 5 we signal the learning path (see handleComplete)
  const pathStepCountRef = useRef(0);

  useEffect(() => {
    setCompleted(loadCompleted(ns));
    setBookmarks(loadBookmarks(ns));
    setAccuracy(loadAccuracy(ns));
    try {
      const storedMode = localStorage.getItem(quizStorageKey(INPUT_MODE_KEY, ns));
      if (storedMode === "bank" || storedMode === "typing" || storedMode === "arrange") {
        setInputMode(storedMode);
      }
      setListening(localStorage.getItem(quizStorageKey(LISTENING_MODE_KEY, ns)) === "true");
    } catch {}
    setLocalLoaded(true);
  }, []);

  // Persist the listening toggle outside the state updater (React may invoke
  // updaters twice); gated on localLoaded so the stored value isn't clobbered
  // by the initial false before the load effect runs.
  useEffect(() => {
    if (!localLoaded) return;
    try {
      localStorage.setItem(quizStorageKey(LISTENING_MODE_KEY, ns), String(listening));
    } catch {}
  }, [listening, localLoaded]);

  // Pull server progress once and merge it into local state
  useEffect(() => {
    if (!tokens.idToken || !localLoaded || remoteSynced) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/quiz-progress?quizId=${config.quizId}`,
          tokens.idToken
        );
        if (cancelled) return;
        const remote = res?.data;
        if (remote) {
          setCompleted((prev) => {
            const merged = mergeCompleted(prev, remote.completed);
            saveCompleted(merged, ns);
            return merged;
          });
          setBookmarks((prev) => {
            const merged = Array.from(new Set([...prev, ...(remote.bookmarks || [])]));
            saveBookmarks(merged, ns);
            return merged;
          });
          setAccuracy((prev) => {
            const merged = mergeAccuracy(prev, remote.accuracy);
            saveAccuracy(merged, ns);
            return merged;
          });
        }
        // Only mark synced after a successful merge. A failed GET must NOT
        // enable the push effect, or the unmerged local blob (empty on a fresh
        // device) would overwrite the server copy.
        if (!cancelled) setRemoteSynced(true);
      } catch (err) {
        console.error("Failed to fetch quiz progress:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, tokens.idToken, localLoaded, remoteSynced]);

  // Push progress to the server (debounced) after the initial merge
  useEffect(() => {
    if (!remoteSynced || !tokens.idToken) return;
    const payload = JSON.stringify({ completed, bookmarks, accuracy });
    if (payload === lastPushedRef.current) return;
    const timer = setTimeout(() => {
      lastPushedRef.current = payload;
      makeAuthenticatedRequest("POST", "/f-api/v1/quiz-progress", tokens.idToken, {
        userId: user.sub || "",
        quizId: config.quizId,
        data: { completed, bookmarks, accuracy },
      }).catch((err) => console.error("Quiz progress sync failed:", err));
    }, 2000);
    return () => clearTimeout(timer);
  }, [completed, bookmarks, accuracy, remoteSynced, tokens.idToken, user]);

  // Due grammar reviews badge (this language's cards only)
  const dueGrammar = useMemo(() => {
    if (!config.srsReviewHref || config.srsDueCount === false || !grammar.status) return null;
    return (
      grammar.status.counts.due ??
      Object.values(pointsForLang(grammar.status, lang)).filter((p) => p.due && p.s !== 2).length
    );
  }, [config.srsReviewHref, config.srsDueCount, grammar.status, lang]);

  const handleToggleBookmark = useCallback((exerciseId: string) => {
    setBookmarks((prev) => {
      const newBookmarks = prev.includes(exerciseId)
        ? prev.filter((id) => id !== exerciseId)
        : [...prev, exerciseId];
      saveBookmarks(newBookmarks, ns);
      return newBookmarks;
    });
  }, []);

  // SRS: rate a grammar point (at most once per page session, when all of its
  // exercises are complete) with the aggregate first-try result.
  const ratePoint = useCallback(
    async (gp: GrammarPointPayload, result: ExerciseResult) => {
      if (!gp.srs || !tokens.idToken) return;
      const ratio = result.blanks > 0 ? result.firstTry / result.blanks : 0;
      const difficulty = await rateGrammarSrs(tokens.idToken, gp.srs, ratio);
      if (!difficulty) return;
      showToast({
        type: "success",
        message: `${gp.grammarPointJP} rated ${difficulty} in your SRS`,
        description: "All exercises for this point are done - it's scheduled for review.",
        duration: 7000,
      });
    },
    [user, tokens.idToken, showToast]
  );

  // Exercises already logged as grammar practice this page session - a redo
  // right after seeing the answer is not a first try.
  const practicedRef = useRef<Set<string>>(new Set());

  const handleComplete = useCallback(
    (gpId: string, exId: string, result: ExerciseResult) => {
      // Update refs synchronously so the SRS decision below sees this completion
      const prevCompleted = completedRef.current;
      const list = prevCompleted[gpId] || [];
      const newCompleted = list.includes(exId)
        ? prevCompleted
        : { ...prevCompleted, [gpId]: [...list, exId] };
      if (newCompleted !== prevCompleted) {
        completedRef.current = newCompleted;
        saveCompleted(newCompleted, ns);
        setCompleted(newCompleted);
      }

      const newAccuracy = { ...accuracyRef.current, [exId]: result };
      accuracyRef.current = newAccuracy;
      saveAccuracy(newAccuracy, ns);
      setAccuracy(newAccuracy);

      // Exercise completions count toward the daily learning activity
      if (tokens.idToken) {
        makeAuthenticatedRequest("POST", "/f-api/v1/track-activity", tokens.idToken, {
          activityType: "grammar",
          count: 1,
        }).catch(() => {});
      }

      // Learning-path visits (?path=): 5 completed exercises in one visit is
      // a real session - the PathRibbon listens and completes the unit.
      pathStepCountRef.current += 1;
      if (pathStepCountRef.current === 5) {
        window.dispatchEvent(new CustomEvent("hanabira:path-step-done"));
      }

      const gp = Object.values(grammarDataRef.current)
        .flat()
        .find((g) => g.id === gpId);
      // First-try evidence for the point (every blank right first time).
      if (gp?.srs && !practicedRef.current.has(exId)) {
        practicedRef.current.add(exId);
        vocabularyActivityLogger.logGrammarPractice(
          gp.srs.title,
          result.blanks > 0 && result.firstTry >= result.blanks,
          { lang }
        );
      }
      if (!gp || srsRatedRef.current.has(gpId)) return;
      // Rate only when THIS completion transitions the point to complete -
      // redoing one exercise of an already-finished point must not reschedule
      // its SRS card.
      const wasDoneBefore = gp.exercises.every((ex) =>
        (prevCompleted[gpId] || []).includes(ex.id)
      );
      if (wasDoneBefore) return;
      const allDone = gp.exercises.every((ex) =>
        (newCompleted[gpId] || []).includes(ex.id)
      );
      if (!allDone) return;
      const aggregate = aggregateGpResult(gp, newAccuracy);
      if (aggregate) {
        srsRatedRef.current.add(gpId);
        void ratePoint(gp, aggregate);
      }
    },
    [ratePoint, user, tokens.idToken, lang]
  );

  // Weak-points practice session
  const weakItems = useMemo(
    () => selectWeakExercises(grammarData, accuracy),
    [grammarData, accuracy]
  );
  const [sessionItems, setSessionItems] = useState<WeakExercise[] | null>(null);

  // Compute stats for current level
  const points = grammarData[level];
  const totalGP = points?.length || 0;
  const completedGPCount = (points || []).filter(
    (gp) => (completed[gp.id] || []).length === gp.exercises.length
  ).length;
  const partialGPCount = (points || []).filter((gp) => {
    const done = (completed[gp.id] || []).length;
    return done > 0 && done < gp.exercises.length;
  }).length;
  const overallProgress = totalGP > 0 ? (completedGPCount / totalGP) * 100 : 0;

  const inputModeButton = (mode: InputMode, icon: React.ReactNode, label: string, title: string) => (
    <button
      onClick={() => setInputModePersist(mode)}
      aria-pressed={inputMode === mode}
      aria-label={label}
      className={`inline-flex items-center gap-1.5 py-2 font-medium transition-colors ${compactLobby ? "whitespace-nowrap px-2 text-xs" : "px-3 text-sm"} ${
        inputMode === mode
          ? "bg-indigo-500 dark:bg-[#5e81ac] text-white"
          : "bg-white dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
      }`}
      title={title}
    >
      {icon}
      <span className={compactLobby ? "" : "hidden md:inline"}>{label}</span>
    </button>
  );

  const controls = (
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                {/* Input mode toggle */}
                <div className="flex rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
                  {inputModeButton(
                    "bank",
                    <PuzzlePieceIcon className="w-4 h-4" />,
                    "Word bank",
                    "Word bank mode - tap or drag words into the blanks"
                  )}
                  {inputModeButton(
                    "typing",
                    <PencilSquareIcon className="w-4 h-4" />,
                    "Type",
                    "Typing mode (hard) - type the answers yourself"
                  )}
                  {inputModeButton(
                    "arrange",
                    <QueueListIcon className="w-4 h-4" />,
                    "Arrange",
                    "Arrange mode - rebuild the sentence from its pieces"
                  )}
                </div>

                {/* Listening mode toggle */}
                <button
                  onClick={toggleListening}
                  aria-pressed={listening}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200
                    ${listening
                      ? "bg-indigo-100 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] ring-2 ring-indigo-300 dark:ring-[#5e81ac]"
                      : "bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-indigo-50 dark:hover:bg-[#4c566a]"
                    }`}
                  title="Listening mode - the sentence stays blurred until you solve it, so train your ears first"
                  aria-label={listening ? "Disable listening mode" : "Enable listening mode"}
                >
                  <SpeakerWaveIcon className="w-4 h-4" />
                  <span className={compactLobby ? "" : "hidden md:inline"}>Listening</span>
                </button>

                {/* Bookmarks filter (leaves a running weak-points session -
                    otherwise the toggle would appear to do nothing) */}
                <button
                  onClick={() => {
                    setSessionItems(null);
                    setShowBookmarksOnly((v) => !v);
                  }}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200
                    ${showBookmarksOnly
                      ? "bg-amber-100 dark:bg-[#ebcb8b]/20 text-amber-700 dark:text-[#ebcb8b] ring-2 ring-amber-300 dark:ring-[#ebcb8b]"
                      : "bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-amber-50 dark:hover:bg-[#4c566a]"
                    }`}
                  aria-pressed={showBookmarksOnly}
                  title={showBookmarksOnly ? "Show all exercises" : "Show bookmarked only"}
                >
                  <BookmarkIcon filled={showBookmarksOnly} />
                  <span className={compactLobby ? "" : "hidden md:inline"}>
                    {localLoaded ? `Saved (${bookmarks.length})` : "Saved"}
                  </span>
                </button>

                {/* Furigana toggle */}
                {config.furigana && <button
                  onClick={() => setShowFurigana(!showFurigana)}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200
                    ${showFurigana
                      ? "bg-indigo-100 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0] ring-2 ring-indigo-300 dark:ring-[#5e81ac]"
                      : "bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-indigo-50 dark:hover:bg-[#4c566a]"
                    }`}
                  title="Toggle furigana reading aids"
                  aria-label={showFurigana ? "Disable furigana" : "Enable furigana"}
                >
                  <LanguageIcon className="w-4 h-4" />
                  <span className="hidden md:inline">Furigana</span>
                  <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${
                    showFurigana
                      ? "bg-indigo-200 dark:bg-[#5e81ac]/50 text-indigo-800 dark:text-[#eceff4]"
                      : "bg-gray-200 dark:bg-[#4c566a] text-gray-500 dark:text-[#81a1c1]"
                  }`}>
                    {showFurigana ? "ON" : "OFF"}
                  </span>
                </button>}
              </div>
  );
  const levelTabs = (
              <div role="group" aria-label="Grammar level" className="flex flex-wrap gap-2">
                {config.levels.map((l) =>
                  l.ready ? (
                    <button
                      key={l.id}
                      aria-pressed={l.id === level}
                      onClick={() => {
                        setLevel(l.id);
                        setSelectedGP(null);
                        setSessionItems(null);
                        setShowBookmarksOnly(false);
                      }}
                      className={`px-5 py-2.5 rounded-lg font-medium transition-all duration-200 ${
                        l.id === level
                          ? "bg-indigo-600 dark:bg-[#5e81ac] text-white shadow-md shadow-indigo-200 dark:shadow-none"
                          : "bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a] hover:bg-indigo-50 dark:hover:bg-[#4c566a] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
                      }`}
                    >
                      {config.levelLabel(l.id)}
                    </button>
                  ) : config.unreadyLevel ? (
                    // Hand-authored exercises for this level are still in
                    // native review - until then, route to the live JLPT
                    // drills generator instead of dead-ending on "Soon".
                    <Link
                      key={l.id}
                      href={config.unreadyLevel.href(l.id)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium
                        bg-white dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] border border-dashed border-gray-300 dark:border-[#4c566a]
                        hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                      title={config.unreadyLevel.title(l.id)}
                    >
                      {config.levelLabel(l.id)}
                      <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-[#4c566a] text-gray-500 dark:text-[#81a1c1]">
                        {config.unreadyLevel.label}
                      </span>
                    </Link>
                  ) : null
                )}
              </div>
  );
  const reviewActions = <>
                    <button
                      onClick={() => weakItems.length > 0 && setSessionItems(weakItems)}
                      disabled={weakItems.length === 0}
                      className={`inline-flex items-center gap-1 text-xs font-medium transition-colors ${
                        weakItems.length > 0
                          ? "text-amber-600 dark:text-[#ebcb8b] hover:text-amber-700 dark:hover:text-[#d08770]"
                          : "text-gray-400 dark:text-[#616e88] cursor-not-allowed"
                      }`}
                      title={
                        weakItems.length > 0
                          ? "Redo the exercises you missed on the first try"
                          : "No weak points yet - complete some exercises first"
                      }
                    >
                      <BoltIcon className="w-4 h-4" />
                      Practice weak points{weakItems.length > 0 ? ` (${weakItems.length})` : ""}
                    </button>
                    {config.srsReviewHref && (
                      <Link
                        href={config.srsReviewHref}
                        className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium"
                      >
                        Review due grammar{dueGrammar ? ` (${dueGrammar})` : ""} →
                      </Link>
                    )}
  </>;

  return (
    <DndProvider backend={MultiBackend} options={HTML5toTouch}>
      <CustomDragLayer />
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] transition-colors">
        {config.nav}
        {/* Header */}
        <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg border-b border-gray-100 dark:border-[#4c566a]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-[#eceff4]">
                  {config.title}
                </h1>
                {!compactLobby && <p className="text-sm text-gray-600 dark:text-[#81a1c1] mt-1">
                  {config.subtitle}
                </p>}
              </div>

              {/* Modes, bookmarks, furigana */}
              {!compactLobby && controls}
            </div>
            {compactLobby && <div className="mt-4">{levelTabs}</div>}
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {/* Info note */}
          {!compactLobby && <details className="mb-6 bg-blue-50 dark:bg-[#5e81ac]/10 rounded-lg border border-blue-200 dark:border-[#5e81ac]/30">
            <summary className="px-4 py-3 cursor-pointer text-sm font-medium text-blue-800 dark:text-[#88c0d0] hover:text-blue-900 dark:hover:text-[#8fbcbb]">
              ℹ️ About this quiz
            </summary>
            <div className="px-4 pb-3 text-sm text-blue-700 dark:text-[#81a1c1]">
              {config.about}
            </div>
          </details>}

          {compactLobby && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-gray-500 dark:text-[#81a1c1]" aria-live="polite">
                {completedGPCount} complete · {partialGPCount} in progress · {totalGP - completedGPCount - partialGPCount} not started
              </p>
              <QuizOptions>
                {controls}
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-gray-100 pt-4 dark:border-[#4c566a]">{reviewActions}</div>
              </QuizOptions>
            </div>
          )}
          {/* Progress Overview */}
          {!compactLobby && <div className="mb-6 p-4 bg-white dark:bg-[#3b4252] rounded-xl border border-gray-200 dark:border-[#4c566a] shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-medium text-gray-700 dark:text-[#d8dee9]">
                    Level Progress: {config.levelLabel(level)}
                  </h3>
                  <div className="flex items-center gap-3">
                    {reviewActions}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex-1 h-3 bg-gray-100 dark:bg-[#2e3440] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 dark:from-[#5e81ac] dark:to-[#a3be8c] transition-all duration-500"
                      style={{ width: `${overallProgress}%` }}
                    />
                  </div>
                  <span className="text-sm font-bold text-gray-900 dark:text-[#eceff4] min-w-[60px] text-right">
                    {Math.round(overallProgress)}%
                  </span>
                </div>
              </div>

              <div className="flex gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-emerald-500 dark:bg-[#a3be8c]" />
                  <span className="text-gray-600 dark:text-[#d8dee9]">
                    <strong className="text-gray-900 dark:text-[#eceff4]">{completedGPCount}</strong> Complete
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-amber-500 dark:bg-[#ebcb8b]" />
                  <span className="text-gray-600 dark:text-[#d8dee9]">
                    <strong className="text-gray-900 dark:text-[#eceff4]">{partialGPCount}</strong> In Progress
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-gray-300 dark:bg-[#4c566a]" />
                  <span className="text-gray-600 dark:text-[#d8dee9]">
                    <strong className="text-gray-900 dark:text-[#eceff4]">{totalGP - completedGPCount - partialGPCount}</strong> Not Started
                  </span>
                </div>
              </div>
            </div>
          </div>}

          {sessionItems ? (
            <PracticeSession
              items={sessionItems}
              onExit={() => setSessionItems(null)}
              onComplete={handleComplete}
              bookmarks={bookmarks}
              onToggleBookmark={handleToggleBookmark}
              inputMode={inputMode}
              listening={listening}
            />
          ) : showBookmarksOnly ? (
            /* Bookmarked Exercises View */
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
                  <BookmarkIcon filled />
                  <span>Bookmarked Exercises ({bookmarks.length})</span>
                </h2>
                <button
                  onClick={() => setShowBookmarksOnly(false)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg
                    bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9]
                    border border-gray-200 dark:border-[#4c566a]
                    hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                >
                  <ArrowLeftIcon className="w-5 h-5" /> Back to all
                </button>
              </div>

              {bookmarks.length === 0 ? (
                <div className="text-center py-12 bg-white dark:bg-[#3b4252] rounded-xl border border-gray-200 dark:border-[#4c566a]">
                  <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gray-100 dark:bg-[#434c5e] mb-4">
                    <BookmarkIcon />
                  </div>
                  <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-2">No bookmarks yet</h3>
                  <p className="text-gray-600 dark:text-[#81a1c1]">
                    Bookmark exercises you want to review later by clicking the bookmark icon.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {Object.values(grammarData).flat().map((gp) =>
                    gp.exercises
                      .filter((ex) => bookmarks.includes(ex.id))
                      .map((ex) => (
                        <div key={ex.id} className="relative">
                          <div className="absolute -top-2 -left-2 z-10 px-3 py-1 rounded-full bg-amber-500 dark:bg-[#ebcb8b] text-white dark:text-[#2e3440] text-xs font-bold shadow-md">
                            {gp.grammarPointJP}
                          </div>
                          <Exercise
                            data={ex}
                            gpId={gp.id}
                            onComplete={handleComplete}
                            isBookmarked={true}
                            onToggleBookmark={handleToggleBookmark}
                            inputMode={inputMode}
                            listening={listening}
                            explanation={gp.explanation}
                            lessonHref={gp.srs ? config.quizLang.lessonHref(gp.srs.title) : undefined}
                          />
                        </div>
                      ))
                  )}
                </div>
              )}
            </div>
          ) : !selectedGP ? (
            <>
              {/* Level Selector */}
              {!compactLobby && <div className="mb-6">{levelTabs}</div>}

              {/* Grammar Points Grid */}
              {!points ? (
                <div className="col-span-full bg-gray-50 dark:bg-[#2e3440] p-4 rounded-md text-gray-500 dark:text-[#81a1c1]">
                  Loading exercises…
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {points.map((gp) => (
                    <GrammarPointCard
                      key={gp.id}
                      gp={gp}
                      onSelect={setSelectedGP}
                      completedCount={(completed[gp.id] || []).length}
                      totalCount={gp.exercises.length}
                      accuracyPercent={gpAccuracyPercent(gp, accuracy)}
                      srsPoint={gp.srs ? grammar.get(gp.srs.title) ?? null : null}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <GrammarPointExercises
              data={selectedGP}
              onBack={() => setSelectedGP(null)}
              completedExercises={completed[selectedGP.id] || []}
              onComplete={handleComplete}
              bookmarks={bookmarks}
              onToggleBookmark={handleToggleBookmark}
              inputMode={inputMode}
              listening={listening}
            />
          )}
          {compactLobby && <details className="mt-8 rounded-lg border border-gray-200 bg-white dark:border-[#4c566a] dark:bg-[#3b4252]">
            <summary className="cursor-pointer px-4 py-3 text-sm text-gray-600 dark:text-[#d8dee9]">How it works</summary>
            <div className="px-4 pb-4 text-sm text-gray-500 dark:text-[#81a1c1]">{config.about}</div>
          </details>}
        </main>

        {config.afterMain}

        {/* Footer */}
        <footer className="bg-white dark:bg-[#3b4252] border-t border-gray-100 dark:border-[#4c566a] mt-12">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <p className="text-center text-sm text-gray-500 dark:text-[#616e88]">
              {config.footer}
            </p>
          </div>
        </footer>
      </div>
    </DndProvider>
  );
};

/** The whole quiz. Japanese mounts furigana. */
export default function GrammarQuizApp({ config }: { config: GrammarQuizConfig }) {
  const quiz = (
    <QuizLangProvider value={config.explainOnMiss ? { ...config.quizLang, explainOnMiss: true } : config.quizLang}>
      <GrammarQuizBody config={config} />
    </QuizLangProvider>
  );
  return config.furigana ? <FuriganaProvider>{quiz}</FuriganaProvider> : quiz;
}
