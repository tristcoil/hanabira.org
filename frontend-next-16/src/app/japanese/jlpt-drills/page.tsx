"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import {
  AcademicCapIcon,
  BoltIcon,
  FireIcon,
  TrophyIcon,
  Cog6ToothIcon,
  QuestionMarkCircleIcon,
  PlayIcon,
  CheckCircleIcon,
} from "@heroicons/react/24/solid";
import { useToast } from "@/components/ui/ToastProvider";
import QuizEngine from "@/components/quiz/QuizEngine";
import { confusedWithFor, withMixupLinks } from "@/features/mixups/pairs";
import ResultsScreen from "@/components/quiz/ResultsScreen";
import { useQuizStore } from "@/components/quiz/useQuizStore";
import { QuizQuestion, SessionResult } from "@/components/quiz/types";
import { DRILL_LEVELS, DrillLevel, fetchGrammarLevel } from "./drillData";
import {
  GrammarTarget,
  buildGrammarIndex,
  drillableTargets,
  generateGrammarSession,
} from "./grammarGen";
import {
  JlptLevel as WordLevel,
  WordInfo,
  fetchWordPool,
  loadKanjiDataset,
} from "../kanji-quiz/kanjiData";
import {
  HyokiContext,
  buildHyokiContext,
  generateHyokiSession,
  hyokiTargets,
} from "./hyokiGen";
import ScrambleRound, {
  ScrambleItem,
  ScrambleResult,
} from "@/components/quiz/ScrambleRound";
import {
  generateScrambleSession,
  scrambleItemsFor,
  toResultQuestion,
} from "./scrambleGen";
import { generateListeningSession, listeningTargets } from "./listeningGen";
import {
  ExamBuild,
  ExamDeps,
  ExamScore,
  buildExam,
  scoreExam,
} from "./examBuilder";
import ExamSummary from "./ExamSummary";
import ReadinessPanel from "./ReadinessPanel";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import { invalidateGrammarStatus } from "@/features/knowledge/grammarStatus";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
import { grammarLessonHref } from "@/components-parser/LineGrammar";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { invalidateKnownKanji } from "@/features/coverage/knownKanji";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { buildKanjiWordIndex, fetchKanjiTagMap } from "../kanji-quiz/kanjiData";
import {
  BATCH_COUNT,
  fetchVocabBatch,
  JlptLevel as VocabLevel,
} from "../vocab-quiz/vocabData";

const ROUND_SIZES = [5, 10, 20];
const DEFAULT_ROUND_SIZE = 10;
const SETTINGS_KEY = "hanabira_quiz_settings_v1"; // shared with kanji/vocab quiz
const SETUP_KEY = "hanabira_jlpt_drills_setup_v1"; // level/drill/round size
const EXAM_HISTORY_KEY = "hanabira_jlpt_exams_v1";
const EXAM_HISTORY_MAX = 50;

type DrillId = "grammar" | "hyoki" | "scramble" | "listening";

const WORD_LEVELS: DrillLevel[] = ["N5", "N4", "N3"]; // Tanos word-pool bound
const SCRAMBLE_LEVELS: DrillLevel[] = ["N5", "N4", "N3"]; // authored bank coverage

const DRILLS: {
  id: DrillId;
  jp: string;
  label: string;
  desc: string;
  levels?: DrillLevel[];
}[] = [
  {
    id: "grammar",
    jp: "文法形式",
    label: "Grammar Form",
    desc: "Pick the pattern that completes the sentence - distractors are commonly-confused grammar, the way the real test builds them",
  },
  {
    id: "scramble",
    jp: "文の組み立て",
    label: "Sentence Scramble",
    desc: "Order the four pieces into a correct sentence - the real test's ★ questions, with audio on every answer",
    levels: SCRAMBLE_LEVELS,
  },
  {
    id: "hyoki",
    jp: "表記",
    label: "Orthography",
    desc: "Pick the correct written form of the word - traps are real homophones and visually confusable kanji",
    levels: WORD_LEVELS,
  },
  {
    id: "listening",
    jp: "聴解",
    label: "Listening",
    desc: "Native-audio sentences: pick what you heard - the meaning, or the exact grammar pattern in the speech",
  },
];

interface Settings {
  sfxEnabled: boolean;
  autoAdvance: boolean;
}

const loadSettings = (): Settings => {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { sfxEnabled: true, autoAdvance: true, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { sfxEnabled: true, autoAdvance: true };
};

const ToggleRow: React.FC<{
  label: string;
  desc: string;
  on: boolean;
  onToggle: () => void;
}> = ({ label, desc, on, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors text-left"
  >
    <span>
      <span className="block text-sm font-medium text-gray-800 dark:text-[#eceff4]">{label}</span>
      <span className="block text-xs text-gray-400 dark:text-[#81a1c1]">{desc}</span>
    </span>
    <span
      className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full transition-colors ${
        on ? "bg-indigo-600 dark:bg-[#5e81ac]" : "bg-gray-200 dark:bg-[#4c566a]"
      }`}
      aria-hidden="true"
    >
      <span
        className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
          on ? "translate-x-4" : ""
        }`}
      />
    </span>
  </button>
);

type Phase = "setup" | "play" | "results";

/** The grammar point a grammar:/listen: item tests (its key carries the title). */
function grammarTitleOf(itemKey: string): string | undefined {
  return itemKey.startsWith("grammar:") || itemKey.startsWith("listen:")
    ? itemKey.slice(itemKey.indexOf(":") + 1)
    : undefined;
}

/** The dictionary word a 表記 / vocabulary item tests (kanji and grammar items have none). */
const wordOf = (q: QuizQuestion): string | null =>
  q.itemKey.startsWith("word:") ? q.itemKey.slice("word:".length) : null;

const JlptDrillsPage: React.FC = () => {
  const store = useQuizStore();
  const { showToast } = useToast();
  const { user } = useUser();
  const userId = user?.sub || "";
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });

  useEffect(() => {
    if (userId) getTokens(setTokens).catch(() => {});
  }, [user, userId]);

  // The learner's grammar deck, read once for the lobby caption, the
  // "From my review" chip and the results' state dots (signed out: none).
  const grammar = useGrammarStatus("ja");
  const cardedTitles = useMemo(() => {
    const titles = new Set<string>();
    for (const [title, p] of Object.entries(grammar.status?.points ?? {})) {
      if (p.s !== 2) titles.add(title); // 2 = quiz practice without a card
    }
    return titles;
  }, [grammar.status]);
  const [fromReview, setFromReview] = useState(false);
  // Weak words (GET /f-api/v1/weak-words) seed up to 30% of a 表記 round.
  const weakWordsRef = useRef<string[] | null>(null);

  const [phase, setPhase] = useState<Phase>("setup");
  const [level, setLevel] = useState<DrillLevel>("N4");
  const [drill, setDrill] = useState<DrillId>("grammar");
  const [roundSize, setRoundSize] = useState(DEFAULT_ROUND_SIZE);
  const [settings, setSettings] = useState<Settings>({ sfxEnabled: true, autoAdvance: true });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const [index, setIndex] = useState<GrammarTarget[] | null>(null);
  const [hyokiCtx, setHyokiCtx] = useState<HyokiContext | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [scrambleSession, setScrambleSession] = useState<ScrambleItem[]>([]);
  const [examActive, setExamActive] = useState(false);
  const [examFull, setExamFull] = useState(false);
  const [examPreparing, setExamPreparing] = useState(false);
  const [examScore, setExamScore] = useState<ExamScore | null>(null);
  const examBuildRef = useRef<ExamBuild | null>(null);
  // What produced the running session - decides the results-screen actions.
  const sessionKindRef = useRef<"drill" | "exam" | "replay">("drill");
  // word → tanoswords s_tag, filled when exam vocab batches load; f-api
  // flashcard writes join by (word, p_tag, s_tag).
  const wordTagRef = useRef<Map<string, string>>(new Map());
  const [sessionId, setSessionId] = useState(0);
  const [lastResults, setLastResults] = useState<SessionResult[]>([]);
  const [lastXP, setLastXP] = useState(0);

  useEffect(() => {
    setSettings(loadSettings());
    // Restore the last setup, then let ?level=/?drill= deep links (e.g. from
    // the grammar quiz's locked levels) override it.
    try {
      const stored = JSON.parse(localStorage.getItem(SETUP_KEY) || "null");
      if (stored) {
        if (DRILL_LEVELS.includes(stored.level)) setLevel(stored.level);
        if (DRILLS.some((d) => d.id === stored.drill)) setDrill(stored.drill);
        if ([5, 10, 20].includes(stored.roundSize)) setRoundSize(stored.roundSize);
      }
    } catch {
      /* ignore */
    }
    const params = new URLSearchParams(window.location.search);
    const lvl = params.get("level")?.toUpperCase();
    if (lvl && (DRILL_LEVELS as string[]).includes(lvl)) setLevel(lvl as DrillLevel);
    const d = params.get("drill");
    if (d && DRILLS.some((x) => x.id === d)) setDrill(d as DrillId);
    setSetupLoaded(true);
  }, []);

  const [setupLoaded, setSetupLoaded] = useState(false);
  useEffect(() => {
    if (!setupLoaded) return;
    try {
      localStorage.setItem(SETUP_KEY, JSON.stringify({ level, drill, roundSize }));
    } catch {
      /* ignore */
    }
  }, [level, drill, roundSize, setupLoaded]);

  // Eagerly load + index the selected level for the setup panel.
  useEffect(() => {
    let cancelled = false;
    setIndex(null);
    setLoadError(false);
    fetchGrammarLevel(level)
      .then((points) => {
        if (!cancelled) setIndex(buildGrammarIndex(points, level));
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [level, reloadTick]);

  // 表記 needs the level word pool + kanjidic - load lazily on selection.
  const hyokiSupported = WORD_LEVELS.includes(level);
  const scrambleSupported = SCRAMBLE_LEVELS.includes(level);
  useEffect(() => {
    if (
      (drill === "hyoki" && !hyokiSupported) ||
      (drill === "scramble" && !scrambleSupported)
    ) {
      setDrill("grammar");
    }
  }, [drill, hyokiSupported, scrambleSupported]);
  useEffect(() => {
    if (drill !== "hyoki" || !hyokiSupported) return;
    let cancelled = false;
    setHyokiCtx(null);
    Promise.all([fetchWordPool(level as WordLevel), loadKanjiDataset()])
      .then(([words, dataset]) => {
        if (!cancelled) setHyokiCtx(buildHyokiContext(words, dataset));
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [drill, level, hyokiSupported, reloadTick]);

  // Signed in: the learner's weak words, once per visit, for 表記 seeding.
  useEffect(() => {
    if (drill !== "hyoki" || !tokens.idToken || weakWordsRef.current) return;
    let cancelled = false;
    makeAuthenticatedRequest("GET", "/f-api/v1/weak-words?limit=50&lang=jp", tokens.idToken)
      .then((res) => {
        if (cancelled) return;
        const rows: { word?: string }[] = Array.isArray(res?.words) ? res.words : [];
        weakWordsRef.current = rows.map((r) => r.word).filter((w): w is string => !!w);
      })
      .catch(() => {
        /* weak-words unavailable: an unbiased round */
      });
    return () => {
      cancelled = true;
    };
  }, [drill, tokens.idToken]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const allTargets = useMemo(() => index ? drillableTargets(index) : [], [index]);
  // Availability scanning ranks every word against all ~2,200 kanji - run it
  // off the render path (it froze the tab for seconds at N3 when inline).
  const [hyokiTargetList, setHyokiTargetList] = useState<WordInfo[]>([]);
  useEffect(() => {
    if (!hyokiCtx) {
      setHyokiTargetList([]);
      return;
    }
    let cancelled = false;
    const run = () => {
      const list = hyokiTargets(hyokiCtx);
      if (!cancelled) setHyokiTargetList(list);
    };
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    const handle = idle ? idle(run) : window.setTimeout(run, 50);
    return () => {
      cancelled = true;
      if (idle)
        (window as unknown as { cancelIdleCallback?: (h: number) => void })
          .cancelIdleCallback?.(handle as number);
      else window.clearTimeout(handle as number);
    };
  }, [hyokiCtx]);
  const scrambleItems = useMemo(() => scrambleItemsFor(level), [level]);
  const allListening = useMemo(
    () => index ? listeningTargets(index) : [],
    [index]
  );
  // "From my review": grammar and listening rounds from the points in the
  // learner's grammar deck at this level.
  const reviewGrammar = useMemo(
    () => allTargets.filter((t) => cardedTitles.has(t.point.title)),
    [allTargets, cardedTitles]
  );
  const reviewListening = useMemo(
    () => allListening.filter((t) => cardedTitles.has(t.point.title)),
    [allListening, cardedTitles]
  );
  const reviewAvailable =
    ((drill === "grammar" && reviewGrammar.length > 0) ||
      (drill === "listening" && reviewListening.length > 0));
  const reviewActive = fromReview && reviewAvailable;
  const targets = reviewActive && drill === "grammar" ? reviewGrammar : allTargets;
  const listeningList = reviewActive && drill === "listening" ? reviewListening : allListening;
  const levelCounts = grammar.status?.counts.byLevel[level];
  const exampleCount = useMemo(
    () => targets.reduce((n, t) => n + t.usable.length, 0),
    [targets]
  );
  const targetKeys = useMemo(
    () =>
      drill === "hyoki"
        ? hyokiTargetList.map((w) => `word:${w.word}`)
        : drill === "scramble"
        ? scrambleItems.map((it) => `scramble:${it.id}`)
        : drill === "listening"
        ? listeningList.map((t) => `listen:${t.point.title}`)
        : targets.map((t) => `grammar:${t.point.title}`),
    [drill, targets, hyokiTargetList, scrambleItems, listeningList]
  );
  const masteredCount = store.mounted ? store.masteredCount(targetKeys) : 0;

  const drillReady =
    drill === "hyoki"
      ? hyokiSupported && hyokiTargetList.length > 0
      : drill === "scramble"
      ? scrambleSupported && scrambleItems.length > 0
      : drill === "listening"
      ? listeningList.length > 0
      : targets.length > 0;

  const startRound = useCallback(
    (override?: {
      grammar?: GrammarTarget[];
      words?: WordInfo[];
      scramble?: ScrambleItem[];
    }) => {
      sessionKindRef.current = "drill";
      setExamActive(false);
      setExamScore(null);
      if (drill === "scramble") {
        const items = generateScrambleSession(level, roundSize, override?.scramble);
        if (items.length === 0) {
          showToast({ type: "info", message: `No ${level} questions available` });
          return;
        }
        setScrambleSession(items);
        setSessionId((s) => s + 1);
        setPhase("play");
        return;
      }
      let qs: QuizQuestion[] = [];
      if (drill === "hyoki") {
        if (!hyokiCtx) return;
        // A retry of misses is exactly those words; a fresh round leans on weak ones.
        qs = generateHyokiSession(
          hyokiCtx,
          roundSize,
          override?.words,
          override?.words ? undefined : weakWordsRef.current ?? undefined
        );
      } else if (drill === "listening") {
        if (!index) return;
        qs = generateListeningSession(
          index,
          roundSize,
          override?.grammar ?? (reviewActive ? reviewListening : undefined)
        );
      } else {
        if (!index) return;
        qs = generateGrammarSession(
          index,
          roundSize,
          override?.grammar ?? (reviewActive ? reviewGrammar : undefined)
        );
      }
      if (qs.length === 0) {
        showToast({
          type: "info",
          message: `No ${level} questions available`,
          description: "Try another level.",
        });
        return;
      }
      setQuestions(qs.map(withMixupLinks));
      setSessionId((s) => s + 1);
      setPhase("play");
    },
    [drill, index, hyokiCtx, roundSize, level, showToast, reviewActive, reviewGrammar, reviewListening]
  );

  const handleAnswer = useCallback(
    (q: QuizQuestion, correct: boolean, firstTry: boolean, xpDelta: number, streak: number, pickedId?: string) => {
      // First-try answers become evidence: words and kanji on their planes,
      // grammar and listening items as practice of their grammar point.
      store.recordAnswer(q.itemKey, correct, firstTry, correct ? undefined : confusedWithFor(q, pickedId), {
        lang: "ja",
        jlptLevel: `JLPT_${level}`,
        title: grammarTitleOf(q.itemKey),
      });
      if (xpDelta > 0) store.addXP(xpDelta);
      if (streak > 0) store.reportStreak(streak);
    },
    [store, level]
  );

  const handleComplete = useCallback(
    (results: SessionResult[], sessionXP: number) => {
      setLastResults(results);
      setLastXP(sessionXP);
      store.recordRoundComplete();
      if (examActive && examBuildRef.current) {
        const score = scoreExam(results, examBuildRef.current.mondaiOf, level);
        setExamScore(score);
        try {
          const history = JSON.parse(localStorage.getItem(EXAM_HISTORY_KEY) || "[]");
          history.push({
            date: new Date().toISOString(),
            level,
            full: examFull,
            sections: score.sections,
            overall: score.overallScaled,
            passed: score.passed,
          });
          localStorage.setItem(
            EXAM_HISTORY_KEY,
            JSON.stringify(history.slice(-EXAM_HISTORY_MAX))
          );
        } catch {
          /* ignore */
        }
      }
      setPhase("results");
    },
    [store, examActive, examFull, level]
  );

  // Mock exam: gather every generator's data for the level, then assemble
  // the blueprint. N2/N1 degrade to grammar + listening (word pools end at N3).
  const startExam = useCallback(async () => {
    if (examPreparing) return;
    setExamPreparing(true);
    try {
      const points = await fetchGrammarLevel(level);
      const grammarIndex = buildGrammarIndex(points, level);
      let deps: ExamDeps = {
        grammarIndex,
        hyokiCtx: null,
        vocabCtx: null,
        kanjiCtx: null,
      };
      if (WORD_LEVELS.includes(level)) {
        const wordLevel = level as WordLevel;
        // WORD_LEVELS ⊂ N5–N3, the range the vocab batch endpoints cover.
        const vocabLevel = level as VocabLevel;
        const [words, dataset, ...batches] = await Promise.all([
          fetchWordPool(wordLevel),
          loadKanjiDataset(),
          ...Array.from({ length: BATCH_COUNT[vocabLevel] }, (_, i) =>
            fetchVocabBatch(vocabLevel, i)
          ),
        ]);
        const seen = new Set<string>();
        const batchItems = batches.flat().filter((it) => {
          if (seen.has(it.word)) return false;
          seen.add(it.word);
          return true;
        });
        for (const it of batchItems) wordTagRef.current.set(it.word, it.sTag);
        deps = {
          grammarIndex,
          hyokiCtx: buildHyokiContext(words, dataset),
          vocabCtx: { batchItems },
          kanjiCtx: {
            level: wordLevel,
            partKanji: dataset.byLevel[wordLevel],
            levelKanji: dataset.byLevel[wordLevel],
            allKanji: dataset.all,
            kanjiByLiteral: new Map(dataset.all.map((k) => [k.literal, k])),
            wordIndex: buildKanjiWordIndex(words),
            levelWords: words,
            wordSet: new Set(words.map((w) => w.word)),
          },
        };
      }
      const build = buildExam(level, deps, examFull);
      if (build.questions.length === 0) {
        showToast({ type: "error", message: `Couldn't build a ${level} exam` });
        return;
      }
      examBuildRef.current = build;
      sessionKindRef.current = "exam";
      setExamScore(null);
      setExamActive(true);
      setQuestions(build.questions);
      setSessionId((s) => s + 1);
      setPhase("play");
    } catch {
      showToast({
        type: "error",
        message: "Couldn't load exam data",
        description: "Check your connection and try again.",
      });
    } finally {
      setExamPreparing(false);
    }
  }, [level, examFull, examPreparing, showToast]);

  /** Exam review: replay missed questions as a practice round with feedback. */
  const reviewExamMisses = useCallback(() => {
    const missed = lastResults.filter((r) => !r.firstTryCorrect);
    if (missed.length === 0) return;
    sessionKindRef.current = "replay";
    setExamActive(false);
    setExamScore(null);
    setQuestions(
      missed.map((r, i) => ({ ...r.question, id: `rv${i}-${r.question.itemKey}` }))
    );
    setSessionId((s) => s + 1);
    setPhase("play");
  }, [lastResults]);

  const retryMisses = useCallback(() => {
    const missedKeys = new Set(
      lastResults.filter((r) => !r.firstTryCorrect).map((r) => r.question.itemKey)
    );
    if (drill === "scramble") {
      startRound({
        scramble: scrambleItems.filter((it) => missedKeys.has(`scramble:${it.id}`)),
      });
    } else if (drill === "listening") {
      if (!index) return;
      startRound({
        grammar: index.filter((t) => missedKeys.has(`listen:${t.point.title}`)),
      });
    } else if (drill === "hyoki") {
      if (!hyokiCtx) return;
      startRound({
        words: hyokiCtx.words.filter((w) => missedKeys.has(`word:${w.word}`)),
      });
    } else {
      if (!index) return;
      startRound({
        grammar: index.filter((t) => missedKeys.has(`grammar:${t.point.title}`)),
      });
    }
  }, [drill, index, hyokiCtx, scrambleItems, lastResults, startRound]);

  const handleScrambleAnswer = useCallback(
    (item: ScrambleItem, firstTryCorrect: boolean, xpDelta: number, streak: number) => {
      store.recordAnswer(`scramble:${item.id}`, firstTryCorrect, true);
      // A ★ question tests its grammar point: practice evidence for it.
      if (item.grammar) vocabularyActivityLogger.logGrammarPractice(item.grammar, firstTryCorrect, { lang: "ja" });
      if (xpDelta > 0) store.addXP(xpDelta);
      if (streak > 0) store.reportStreak(streak);
    },
    [store]
  );

  const handleScrambleComplete = useCallback(
    (results: ScrambleResult[], sessionXP: number) => {
      setLastResults(
        results.map((r) => ({
          question: toResultQuestion(r.item),
          firstTryCorrect: r.firstTryCorrect,
        }))
      );
      setLastXP(sessionXP);
      store.recordRoundComplete();
      setPhase("results");
    },
    [store]
  );

  const exitToSetup = useCallback(() => {
    setExamActive(false);
    setExamScore(null);
    setPhase("setup");
  }, []);

  /** Heatmap tap: grammar round scoped to one semantic category. */
  const drillCategory = useCallback(
    (category: string) => {
      if (!index) return;
      const catTargets = index.filter(
        (t) => t.category === category && t.usable.length > 0
      );
      if (catTargets.length === 0) {
        showToast({
          type: "info",
          message: `No ${level} questions for "${category}"`,
          description: "Your misses in it were at another level - switch levels to drill it.",
        });
        return;
      }
      setDrill("grammar");
      sessionKindRef.current = "drill";
      setExamActive(false);
      setExamScore(null);
      const qs = generateGrammarSession(index, roundSize, catTargets);
      if (qs.length === 0) return;
      setQuestions(qs.map(withMixupLinks));
      setSessionId((s) => s + 1);
      setPhase("play");
    },
    [index, level, roundSize, showToast]
  );

  // Send misses to f-api flashcards (rated hard), mapping each itemKey family
  // to its collection. Items without a resolvable static-content tag are
  // skipped, kanji-quiz style - the toast reports how many were sent.
  const sendMissesToFlashcards = useCallback(async () => {
    if (!tokens.idToken || !userId) {
      showToast({
        type: "error",
        message: "Not ready yet",
        description: "Please try again in a moment.",
      });
      throw new Error("not authenticated");
    }
    const missedKeys = [
      ...new Set(
        lastResults.filter((r) => !r.firstTryCorrect).map((r) => r.question.itemKey)
      ),
    ];
    if (missedKeys.length === 0) return;

    const grammarByTitle = new Map(
      (index || []).map((t) => [t.point.title, t.point])
    );
    const scrambleById = new Map(scrambleItems.map((it) => [it.id, it]));
    const kanjiTagMap = missedKeys.some((k) => k.startsWith("kanji:"))
      ? await fetchKanjiTagMap(level as WordLevel).catch(() => new Map())
      : new Map();

    const posts: Record<string, unknown>[] = [];
    for (const key of missedKeys) {
      const item = key.slice(key.indexOf(":") + 1);
      if (key.startsWith("grammar:") || key.startsWith("listen:") || key.startsWith("scramble:")) {
        const title = key.startsWith("scramble:")
          ? scrambleById.get(item)?.grammar
          : item;
        const point = title ? grammarByTitle.get(title) : undefined;
        if (!point?.p_tag || !point?.s_tag) continue;
        posts.push({
          userId,
          collectionName: "grammars",
          title: point.title,
          p_tag: point.p_tag,
          s_tag: point.s_tag,
          difficulty: "hard",
        });
      } else if (key.startsWith("word:")) {
        // Exam sessions fill wordTagRef; standalone 表記 drills resolve the
        // batch tag from the word pool itself (WordInfo.sTag).
        const sTag =
          wordTagRef.current.get(item) ??
          hyokiCtx?.words.find((w) => w.word === item)?.sTag;
        if (!sTag) continue;
        posts.push({
          userId,
          collectionName: "words",
          vocabulary_original: item,
          p_tag: `JLPT_${level}`,
          s_tag: sTag,
          difficulty: "hard",
        });
      } else if (key.startsWith("kanji:")) {
        const tag = kanjiTagMap.get(item);
        if (!tag) continue;
        posts.push({
          userId,
          collectionName: "kanji",
          kanji: item,
          p_tag: tag.p_tag,
          s_tag: tag.s_tag,
          difficulty: "hard",
        });
      }
    }
    if (posts.length === 0) {
      showToast({
        type: "info",
        message: "Nothing to send",
        description: "These misses have no matching flashcard deck yet.",
      });
      return;
    }
    try {
      await Promise.all(
        posts.map((body) =>
          makeAuthenticatedRequest("POST", "/f-api/v1/flashcard", tokens.idToken, body)
        )
      );
    } finally {
      // Every cache that reads these decks hears about the write.
      const wrote = (collection: string) => posts.some((b) => b.collectionName === collection);
      if (wrote("words") || wrote("kanji")) notifyWordStatusWritten();
      if (wrote("kanji")) invalidateKnownKanji();
      if (wrote("grammars")) invalidateGrammarStatus();
    }
    const skipped = missedKeys.length - posts.length;
    showToast({
      type: "success",
      message: `${posts.length} card${posts.length === 1 ? "" : "s"} rated hard in your SRS`,
      description: skipped > 0 ? `${skipped} item${skipped === 1 ? "" : "s"} had no matching deck.` : undefined,
    });
  }, [tokens.idToken, userId, lastResults, index, scrambleItems, level, showToast, hyokiCtx]);

  // The grammar points the last round tested, for their state dots.
  const roundGrammar = useMemo(() => {
    const scrambleById = new Map(scrambleItems.map((it) => [it.id, it]));
    const titles = new Set<string>();
    for (const r of lastResults) {
      const key = r.question.itemKey;
      const title = key.startsWith("scramble:")
        ? scrambleById.get(key.slice("scramble:".length))?.grammar
        : grammarTitleOf(key);
      if (title) titles.add(title);
    }
    return Array.from(titles);
  }, [lastResults, scrambleItems]);

  return (
    <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-[#2e3440] transition-colors">
      {/* Header */}
      <header className="bg-white dark:bg-[#3b4252] shadow-sm dark:shadow-lg border-b border-gray-100 dark:border-[#4c566a] sticky top-0 z-40">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg sm:text-2xl font-bold text-gray-900 dark:text-[#eceff4] truncate min-w-0">
              JLPT Drills
            </h1>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-gray-50 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a]">
                <span className="flex items-center gap-1 text-sm font-bold text-gray-900 dark:text-[#eceff4]" title="Total XP">
                  <BoltIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
                  {store.mounted ? store.stats.totalXP : 0}
                </span>
                <span className="w-px h-4 bg-gray-200 dark:bg-[#4c566a]" />
                <span className="flex items-center gap-1 text-sm font-bold text-gray-900 dark:text-[#eceff4]" title="Day streak">
                  <FireIcon className="w-4 h-4 text-orange-500 dark:text-[#d08770]" />
                  {store.mounted ? store.stats.dailyStreak : 0}
                </span>
                <span className="hidden sm:flex items-center gap-1 text-sm font-bold text-gray-900 dark:text-[#eceff4]" title="Best streak">
                  <TrophyIcon className="w-4 h-4 text-amber-500 dark:text-[#ebcb8b]" />
                  {store.mounted ? store.stats.bestStreak : 0}
                </span>
              </div>

              {/* Help */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setHelpOpen((v) => !v);
                    setSettingsOpen(false);
                  }}
                  className={`inline-flex items-center justify-center w-10 h-10 rounded-xl border transition-colors ${
                    helpOpen
                      ? "bg-indigo-100 dark:bg-[#5e81ac]/30 border-indigo-300 dark:border-[#5e81ac] text-indigo-600 dark:text-[#88c0d0]"
                      : "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                  }`}
                  title="About these drills"
                  aria-label="About these drills"
                >
                  <QuestionMarkCircleIcon className="w-5 h-5" />
                </button>
                {helpOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setHelpOpen(false)} aria-hidden="true" />
                    <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] z-50 rounded-2xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow-xl p-4 text-sm text-gray-600 dark:text-[#d8dee9] space-y-2">
                      <p className="font-semibold text-gray-800 dark:text-[#eceff4]">Real exam formats</p>
                      <p>
                        Each drill reproduces an official JLPT 問題 type.{" "}
                        <span lang="ja">文法形式の判断</span>: fill the blank with the correct
                        grammar pattern - the wrong choices are patterns from the same
                        meaning group, exactly how the real test misleads you.
                      </p>
                      <p>
                        Tap a choice or press <kbd>1</kbd>–<kbd>4</kbd>; <kbd>Enter</kbd> continues.
                        The hint shows the English translation but resets your combo.
                      </p>
                      <p>
                        Misses come back later in the round. Answer a point correctly 3 times
                        to master it. Every answer links to the full grammar explanation.
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* Settings */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen((v) => !v);
                    setHelpOpen(false);
                  }}
                  className={`inline-flex items-center justify-center w-10 h-10 rounded-xl border transition-colors ${
                    settingsOpen
                      ? "bg-indigo-100 dark:bg-[#5e81ac]/30 border-indigo-300 dark:border-[#5e81ac] text-indigo-600 dark:text-[#88c0d0]"
                      : "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                  }`}
                  title="Settings"
                  aria-label="Settings"
                >
                  <Cog6ToothIcon className="w-5 h-5" />
                </button>
                {settingsOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setSettingsOpen(false)} aria-hidden="true" />
                    <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] z-50 rounded-2xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] shadow-xl p-2">
                      <ToggleRow
                        label="Sound effects"
                        desc="Chimes on correct / wrong answers"
                        on={settings.sfxEnabled}
                        onToggle={() => updateSettings({ sfxEnabled: !settings.sfxEnabled })}
                      />
                      <ToggleRow
                        label="Auto-advance"
                        desc="Continue automatically after a correct answer"
                        on={settings.autoAdvance}
                        onToggle={() => updateSettings({ autoAdvance: !settings.autoAdvance })}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {phase === "setup" && (
          <div className="space-y-4">
            {/* Level */}
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] p-4">
              <p className="text-sm font-semibold text-gray-800 dark:text-[#eceff4] mb-3">Level</p>
              <div className="flex flex-wrap gap-2">
                {DRILL_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevel(lvl)}
                    className={`px-4 py-2 rounded-xl text-sm font-bold border-2 transition-colors ${
                      level === lvl
                        ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-indigo-400 dark:border-[#5e81ac] text-indigo-700 dark:text-[#88c0d0]"
                        : "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
              <p className="mt-2 min-h-[1rem] text-xs text-gray-500 dark:text-[#81a1c1]">
                  {levelCounts && (levelCounts.cards ?? 0) > 0
                    ? `${level}: ${levelCounts.cards} in review${levelCounts.due ? ` · ${levelCounts.due} due` : ""}`
                    : ""}
                </p>
            </div>

            {/* Drill picker */}
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] p-4 space-y-2">
              <div className="flex items-center justify-between gap-2 min-h-[1.75rem]">
                <p className="text-sm font-semibold text-gray-800 dark:text-[#eceff4]">Drill</p>
                {reviewAvailable && (
                  <button
                    type="button"
                    onClick={() => setFromReview((v) => !v)}
                    aria-pressed={reviewActive}
                    title="Only the grammar points in your review deck"
                    className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                      reviewActive
                        ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                        : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-blue-400 dark:hover:border-[#5e81ac]"
                    }`}
                  >
                    From my review
                  </button>
                )}
              </div>
              {DRILLS.map((d) => {
                const supported = !d.levels || d.levels.includes(level);
                const selected = drill === d.id;
                const status = !supported ? (
                  <span className="text-gray-400 dark:text-[#81a1c1]">
                    Available for {d.levels!.join("–")}
                  </span>
                ) : loadError && selected ? (
                  <span className="text-red-500 dark:text-[#bf616a]">
                    Couldn&apos;t load {level} data -{" "}
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        setReloadTick((t) => t + 1);
                      }}
                      className="underline cursor-pointer"
                    >
                      retry
                    </span>
                  </span>
                ) : d.id === "grammar" ? (
                  !index ? (
                    <span className="text-blue-500 dark:text-[#88c0d0]">Loading {level} grammar…</span>
                  ) : (
                    <span className="text-gray-400 dark:text-[#81a1c1]">
                      {targets.length} grammar points · {exampleCount} sentences
                    </span>
                  )
                ) : d.id === "scramble" ? (
                  <span className="text-gray-400 dark:text-[#81a1c1]">
                    {scrambleItems.length} sentences · audio
                  </span>
                ) : d.id === "listening" ? (
                  !index ? (
                    <span className="text-blue-500 dark:text-[#88c0d0]">Loading {level} grammar…</span>
                  ) : (
                    <span className="text-gray-400 dark:text-[#81a1c1]">
                      {listeningList.length} grammar points · audio
                    </span>
                  )
                ) : !selected ? (
                  <span className="text-gray-400 dark:text-[#81a1c1]">
                    Real homophones + forged look-alike spellings
                  </span>
                ) : !hyokiCtx ? (
                  <span className="text-blue-500 dark:text-[#88c0d0]">Loading {level} words…</span>
                ) : (
                  <span className="text-gray-400 dark:text-[#81a1c1]">
                    {hyokiTargetList.length} words
                  </span>
                );
                return (
                  <button
                    key={d.id}
                    type="button"
                    disabled={!supported}
                    onClick={() => setDrill(d.id)}
                    className={`w-full text-left px-4 py-3 rounded-xl border-2 transition-colors ${
                      !supported
                        ? "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] opacity-60 cursor-not-allowed"
                        : selected
                        ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-indigo-400 dark:border-[#5e81ac]"
                        : "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span lang="ja" className="text-base font-bold text-gray-900 dark:text-[#eceff4]">
                        {d.jp}
                      </span>
                      <span className="text-sm font-medium text-gray-500 dark:text-[#81a1c1]">{d.label}</span>
                    </span>
                    <span className="block mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">{d.desc}</span>
                    <span className="block mt-1.5 text-xs">
                      {status}
                      {selected && supported && store.mounted && targetKeys.length > 0 && (
                        <span className="inline-flex items-center gap-1 ml-2 text-emerald-600 dark:text-[#a3be8c]">
                          <CheckCircleIcon className="w-3.5 h-3.5" />
                          {masteredCount} mastered
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Round length + start */}
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-gray-800 dark:text-[#eceff4]">Questions</span>
                  {ROUND_SIZES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRoundSize(n)}
                      className={`px-3 py-1.5 rounded-lg text-sm font-bold border transition-colors ${
                        roundSize === n
                          ? "bg-indigo-50 dark:bg-[#5e81ac]/30 border-indigo-400 dark:border-[#5e81ac] text-indigo-700 dark:text-[#88c0d0]"
                          : "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac]"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => { startRound(); }}
                  disabled={!drillReady}
                  className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-sm shadow-md transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
                    !drillReady
                      ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                      : "bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] hover:shadow-lg"
                  }`}
                >
                  <PlayIcon className="w-4 h-4" />
                  Start
                </button>
              </div>
            </div>

            {/* Mock exam */}
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border-2 border-indigo-200 dark:border-[#5e81ac] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-base font-bold text-gray-900 dark:text-[#eceff4]">
                    <span lang="ja">模試</span>
                    <span className="text-sm font-medium text-gray-500 dark:text-[#81a1c1]">
                      Mock Exam - {level}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">
                    Real mondai structure with a timer - no hints, no feedback until
                    the sectional scorecard.
                    {!WORD_LEVELS.includes(level) &&
                      " (grammar + listening sections for now at this level)"}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <div className="flex rounded-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden">
                    {([false, true] as const).map((full) => (
                      <button
                        key={String(full)}
                        type="button"
                        onClick={() => setExamFull(full)}
                        className={`px-3 py-1.5 text-xs font-bold transition-colors ${
                          examFull === full
                            ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]"
                            : "bg-white dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                        }`}
                      >
                        {full ? "Full" : "Half"}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => { startExam(); }}
                    disabled={examPreparing || !index}
                    className={`inline-flex items-center gap-2 px-5 py-2 rounded-xl font-semibold text-sm shadow-md transition-all focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
                      examPreparing || !index
                        ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                        : "bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] hover:shadow-lg"
                    }`}
                  >
                    <AcademicCapIcon className="w-4 h-4" />
                    {examPreparing ? "Preparing…" : "Start exam"}
                  </button>
                </div>
              </div>
            </div>

            {/* Readiness */}
            {store.mounted && (
              <ReadinessPanel stats={store.stats} onDrillCategory={drillCategory} />
            )}

            {/* Cross-links */}
            <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-[#eceff4] mb-2">
                <AcademicCapIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
                More exam sections
              </p>
              <ul className="space-y-1.5 text-sm">
                <li>
                  <Link href="/japanese/kanji-quiz" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                    漢字読み - kanji reading quiz →
                  </Link>
                </li>
                <li>
                  <Link href="/japanese/vocab-quiz" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                    文脈規定・言い換え - vocabulary quiz →
                  </Link>
                </li>
                <li>
                  <Link href="/japanese/grammar-quiz" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                    Sentence builder - grammar word-bank exercises →
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        )}

        {phase === "play" &&
          (drill === "scramble" ? (
            <ScrambleRound
              key={sessionId}
              items={scrambleSession}
              sfxEnabled={settings.sfxEnabled}
              autoAdvance={settings.autoAdvance}
              onAnswer={handleScrambleAnswer}
              onComplete={handleScrambleComplete}
              onExit={exitToSetup}
            />
          ) : (
            <QuizEngine
              key={sessionId}
              questions={questions}
              sfxEnabled={settings.sfxEnabled}
              autoAdvance={settings.autoAdvance}
              exam={examActive}
              timeLimitSec={examActive ? examBuildRef.current?.timeLimitSec : undefined}
              onAnswer={handleAnswer}
              onComplete={handleComplete}
              onExit={exitToSetup}
            />
          ))}

        {phase === "results" && (
          <div className="space-y-4">
            {examScore && (
              <ExamSummary
                score={examScore}
                level={level}
                short={examBuildRef.current?.short || []}
              />
            )}
            <ResultsScreen
              results={lastResults}
              sessionXP={lastXP}
              exam={sessionKindRef.current === "exam"}
              onRetryMisses={
                sessionKindRef.current === "exam" ? reviewExamMisses : retryMisses
              }
              onNewRound={() => {
                return sessionKindRef.current === "exam" ? startExam() : startRound();
              }}
              onBackToSetup={exitToSetup}
              onSendMisses={sendMissesToFlashcards}
              wordOf={wordOf}
              lang="ja"
            />
            {roundGrammar.length > 0 && (
              <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-3">
                <p className="text-xs text-gray-500 dark:text-[#81a1c1] mb-2">Grammar in this round</p>
                <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
                  {roundGrammar.map((title) => (
                    <li key={title} className="inline-flex items-center gap-1.5 text-sm">
                      <GrammarStateDot title={title} lang="ja" point={grammar.get(title) ?? null} />
                      <Link
                        href={grammarLessonHref(title, "ja")}
                        lang="ja"
                        className="text-gray-700 dark:text-[#d8dee9] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                      >
                        {title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default JlptDrillsPage;
