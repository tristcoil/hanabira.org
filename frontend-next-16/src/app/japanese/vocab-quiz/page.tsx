"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@/lib/localUser";
import {
  BugAntIcon,
  FireIcon,
  SparklesIcon,
  BookOpenIcon,
  DocumentTextIcon,
  ArrowsRightLeftIcon,
  SpeakerWaveIcon,
  ScaleIcon,
  LinkIcon,
  PencilIcon,
  ClockIcon,
  ListBulletIcon,
  HeartIcon,
} from "@heroicons/react/24/outline";
import { Chip, ChipRow, Disclosure, LobbyHero, ModeChips, ModeOption, QuizHeader, SetGrid, useQuizSettings } from "@/components/quiz/Lobby";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import QuizEngine from "@/components/quiz/QuizEngine";
import { withMixupLinks } from "@/features/mixups/pairs";
import MatchRound, { MatchPair, MatchResult } from "@/components/quiz/MatchRound";
import ResultsScreen from "@/components/quiz/ResultsScreen";
import { firstTry as firstTryOf, isMasteredEntry, useQuizStore } from "@/components/quiz/useQuizStore";
import StatsDisclosure from "@/components/quiz/StatsDisclosure";
import { QuizQuestion, SessionResult, type SessionEndInfo } from "@/components/quiz/types";
import { playAudio } from "@/components/flashcards/useReviewSession";
import {
  BATCH_COUNT,
  JlptLevel,
  LEVELS,
  VocabItem,
  fetchVocabBatch,
} from "./vocabData";
import {
  GenContext,
  SessionMode,
  feedbackFor,
  generateSession,
  pickLeeches,
  pickWeakest,
  synonymAvailable,
} from "./vocabQuestionGen";
import { cleanTanosRow } from "@/lib/tanosFixes";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import WordStateDot from "@/components/knowledge/WordStateDot";

const ROUND_SIZE = 10;
const MATCH_BOARD_SIZE = 5;
const EXAM_SIZE = 20;
const EXAM_SECONDS = 300; // 15s per question, JLPT-ish pace
const SETUP_KEY = "hanabira_vocab_quiz_setup_v1"; // level/batch/source/mode
const WEAK_BIAS_KEY = "quizWeakBias"; // P3.4 weak-word seeding pref (default on)
const WEAK_SEED_FRACTION = 0.3; // ≤30% of a batch round comes from weak words

type WordSource = "batch" | "smart" | "leech";

type ModeMeta = ModeOption<SessionMode> & { needsDefs?: boolean; needsExamples?: boolean; needsSynonyms?: boolean };

// The mock exam is a separate entry (a link under Start), not a chip.
const MODE_OPTIONS: ModeMeta[] = [
  { id: "mixed", label: "Mixed", jp: "ミックス", icon: SparklesIcon, desc: "Every question type, rotating" },
  { id: "definition", label: "Definition", jp: "定義", icon: BookOpenIcon, desc: "Read the Japanese definition, pick the word", needsDefs: true },
  { id: "cloze", label: "Context", jp: "文脈規定", icon: DocumentTextIcon, desc: "Fill the blank in the sentence", needsExamples: true },
  { id: "reverse", label: "Meaning", jp: "意味選び", icon: ArrowsRightLeftIcon, desc: "See the word, pick its Japanese definition", needsDefs: true },
  { id: "listening", label: "Listening", jp: "聴解", icon: SpeakerWaveIcon, desc: "Hear the word, pick it" },
  { id: "synonym", label: "Synonym", jp: "類義語", icon: ScaleIcon, desc: "Pick the closest-meaning word", needsSynonyms: true },
  { id: "typed", label: "Type it", jp: "書き取り", icon: PencilIcon, desc: "See the meaning, type the word - romaji turns into kana" },
  { id: "match", label: "Match", jp: "組み合わせ", icon: LinkIcon, desc: "Tap words to their definitions", needsDefs: true },
];

type Phase = "setup" | "loading" | "play" | "match" | "results";

const batchLabel = (i: number) => `${i * 100 + 1}–${(i + 1) * 100}`;

// The corpus headwords of each 100-word set - the words the portal knows
// them by - for the set grid's "62/100" known line. One request per level
// (not one per set), words only, cached for the session; a failure is not
// cached.
const levelSetWordsCache = new Map<JlptLevel, Promise<Map<string, string[]>>>();
function fetchLevelSetWords(level: JlptLevel): Promise<Map<string, string[]>> {
  const hit = levelSetWordsCache.get(level);
  if (hit) return hit;
  const promise = fetch(`/e-api/v1/tanos_words?p_tag=JLPT_${level}`)
    .then((r) => r.ok ? r.json() : { words: [] })
    .then((res: { words?: { vocabulary_original?: string; vocabulary_simplified?: string; vocabulary_english?: string; s_tag?: string }[] }) => {
      const sets = new Map<string, Set<string>>();
      for (const raw of res.words ?? []) {
        const row = cleanTanosRow(raw.vocabulary_original || "", raw.vocabulary_simplified?.trim() || "", raw.vocabulary_english || "");
        if (!row || !raw.s_tag) continue;
        let words = sets.get(raw.s_tag);
        if (!words) sets.set(raw.s_tag, (words = new Set<string>()));
        words.add(row.corpusWord);
      }
      if (sets.size === 0) levelSetWordsCache.delete(level);
      return new Map(Array.from(sets, ([tag, words]) => [tag, [...words]]));
    })
    .catch(() => {
      levelSetWordsCache.delete(level);
      return new Map<string, string[]>();
    });
  levelSetWordsCache.set(level, promise);
  return promise;
}

/** "62/100": how many of a set's words the learner knows (signed in, on demand). */
function SetKnown({ level, batchIdx }: { level: JlptLevel; batchIdx: number }) {
  const [words, setWords] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    fetchLevelSetWords(level).then((sets) => {
      if (live) setWords(sets.get(`${(batchIdx + 1) * 100}`) ?? []);
    });
    return () => {
      live = false;
    };
  }, [level, batchIdx]);
  const { counts, ready } = useLexemeStates(words, "ja");
  if (!ready || counts.total === 0) return null;
  return (
    <>
      {counts.known}/{counts.total}
    </>
  );
}

const VocabQuizPage: React.FC = () => {
  const store = useQuizStore();
  const { user } = useUser();
  const userId = user?.sub || "";
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });
  const { showToast } = useToast();
  const [phase, setPhase] = useState<Phase>("setup");
  const [level, setLevel] = useState<JlptLevel>("N5");
  const [batchIdx, setBatchIdx] = useState(0);
  const [wordSource, setWordSource] = useState<WordSource>("batch");
  const [mode, setMode] = useState<SessionMode>("mixed");
  const [examSession, setExamSession] = useState(false);
  const [settings, updateSettings] = useQuizSettings();
  const [loadError, setLoadError] = useState(false);

  const [batchItems, setBatchItems] = useState<VocabItem[] | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [sessionId, setSessionId] = useState(0);
  const [lastResults, setLastResults] = useState<SessionResult[]>([]);
  const [lastXP, setLastXP] = useState(0);
  const [lastInfo, setLastInfo] = useState<SessionEndInfo | undefined>(undefined);
  const [setsOpen, setSetsOpen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Match-mode session state
  const [boards, setBoards] = useState<MatchPair[][]>([]);
  const [boardIdx, setBoardIdx] = useState(0);
  const matchResultsRef = useRef<MatchResult[]>([]);
  const matchXPRef = useRef(0);
  const [matchXP, setMatchXP] = useState(0);

  // Restore the last setup (level/batch/source/mode), then let deep links from
  // quick_vocab (?level=N3&batch=300) override it.
  const setupLoadedRef = useRef(false);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(SETUP_KEY) || "null");
      if (stored) {
        if ((LEVELS as string[]).includes(stored.level)) {
          setLevel(stored.level as JlptLevel);
          const idx = Number(stored.batchIdx);
          if (Number.isInteger(idx) && idx >= 0 && idx < BATCH_COUNT[stored.level as JlptLevel]) {
            setBatchIdx(idx);
          }
        }
        if (["batch", "smart", "leech"].includes(stored.wordSource)) {
          setWordSource(stored.wordSource);
        }
        if (MODE_OPTIONS.some((m) => m.id === stored.mode)) setMode(stored.mode);
      }
    } catch {
      /* ignore */
    }
    const params = new URLSearchParams(window.location.search);
    const lvl = params.get("level")?.toUpperCase();
    if (lvl && (LEVELS as string[]).includes(lvl)) {
      setLevel(lvl as JlptLevel);
      setWordSource("batch");
      const batch = parseInt(params.get("batch") || "", 10);
      if (!isNaN(batch)) {
        const idx = Math.floor(batch / 100) - 1;
        if (idx >= 0 && idx < BATCH_COUNT[lvl as JlptLevel]) setBatchIdx(idx);
      }
    }
    setupLoadedRef.current = true;
  }, []);

  // Remember the setup across visits.
  useEffect(() => {
    if (!setupLoadedRef.current) return;
    try {
      localStorage.setItem(SETUP_KEY, JSON.stringify({ level, batchIdx, wordSource, mode }));
    } catch {
      /* ignore */
    }
  }, [level, batchIdx, wordSource, mode]);

  const itemsRef = useRef<Map<string, VocabItem>>(new Map());
  // Per-level caches for the SRS integration (session-lifetime staleness is fine)
  const dueCacheRef = useRef<Map<JlptLevel, Set<string>>>(new Map());
  const leechCacheRef = useRef<Map<JlptLevel, Set<string>>>(new Map());
  const userCardsRef = useRef<Map<JlptLevel, Set<string>>>(new Map());

  // P3.4 weak-word seeding: server-ranked weak words (leeches → low quiz
  // accuracy → young SRS cards) bias plain batch rounds when signed in.
  const [weakBias, setWeakBias] = useState(true);
  const [weakFocusCount, setWeakFocusCount] = useState(0);
  const weakWordsRef = useRef<string[] | null>(null);

  // §4 maintenance mix: declared-known words with no SRS card and no recent
  // encounters - silently rotting knowledge. When ≥3 intersect the loaded
  // batch (same intersection approach as weak-bias), a chip offers a quick
  // check-up round seeded with exactly those words.
  const [maintenanceHits, setMaintenanceHits] = useState<VocabItem[]>([]);
  const [maintenanceRound, setMaintenanceRound] = useState(false);
  const maintenanceRoundRef = useRef(false);
  const maintenanceWordsRef = useRef<string[] | null>(null);

  useEffect(() => {
    try {
      setWeakBias(localStorage.getItem(WEAK_BIAS_KEY) !== "0");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (userId) getTokens(setTokens).catch(() => {});
  }, [user, userId]);

  // Eagerly load the selected batch for the setup panel + mode availability.
  useEffect(() => {
    let cancelled = false;
    setBatchItems(null);
    setLoadError(false);
    fetchVocabBatch(level, batchIdx)
      .then((items) => {
        if (cancelled) return;
        // An empty batch means the words endpoint failed (it falls back to
        // {words: []}); treat it as a load failure, not a loaded batch.
        if (items.length === 0) setLoadError(true);
        else setBatchItems(items);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [level, batchIdx, reloadKey]);

  const toggleWeakBias = useCallback(() => {
    setWeakBias((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(WEAK_BIAS_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const defsAvailable = !!batchItems?.some((it) => it.definitionJp);
  const examplesAvailable = !!batchItems?.some((it) => it.exampleJp);
  // O(n²) over the batch - memoized so mid-quiz re-renders don't re-scan.
  const synonymsAvailable = useMemo(
    () => !!batchItems && synonymAvailable(batchItems),
    [batchItems]
  );
  const batchKeys = (batchItems || []).map((it) => `word:${it.word}`);
  const masteredInBatch = store.mounted ? store.masteredCount(batchKeys) : 0;
  // The portal's state of this set's words (dots + "41 known"), keyed by the
  // corpus headword; signed out it reads nothing and the lobby is unchanged.
  const batchCorpusWords = useMemo(() => (batchItems ?? []).map((it) => it.corpusWord), [user, batchItems]);
  const portal = useLexemeStates(batchCorpusWords, "ja", { flags: true });
  const portalReady = portal.ready && portal.counts.total > 0;

  const rememberItems = (items: VocabItem[]) => {
    itemsRef.current = new Map(items.map((it) => [`word:${it.word}`, it]));
  };

  // Words that already have a card in the user's f-api flashcards for this
  // level - live quiz ratings only update existing cards (no card-spam).
  const loadUserCards = useCallback(
    async (lvl: JlptLevel): Promise<Set<string>> => {
      if (!tokens.idToken || !userId) return new Set();
      const cached = userCardsRef.current.get(lvl);
      if (cached) return cached;
      let set = new Set<string>();
      try {
        const res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/flashcard/${encodeURIComponent(userId)}?collectionName=words&p_tag=JLPT_${lvl}&s_tag=all`,
          tokens.idToken
        );
        const docs = Array.isArray(res?.data) ? res.data : [];
        set = new Set(
          docs
            .map((d: { vocabulary_original?: string }) => d.vocabulary_original)
            .filter((w: string | undefined): w is string => !!w)
        );
      } catch {
        /* 404 = no cards for this level yet */
      }
      userCardsRef.current.set(lvl, set);
      return set;
    },
    [tokens.idToken, userId]
  );

  // Due word cards from the SRS review queue, filtered to this level.
  // `leeches` switches to the leech list (lapse_count >= 4, not burned).
  const loadQueueWords = useCallback(
    async (lvl: JlptLevel, leeches: boolean): Promise<Set<string>> => {
      if (!tokens.idToken) return new Set();
      const cacheRef = leeches ? leechCacheRef : dueCacheRef;
      const cached = cacheRef.current.get(lvl);
      if (cached) return cached;
      let set = new Set<string>();
      try {
        const res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/srs-review-queue?deck=words&limit=100${leeches ? "&leeches=true" : ""}`,
          tokens.idToken
        );
        const cards: { card?: { p_tag?: string; vocabulary_original?: string } }[] =
          res?.data?.cards || [];
        set = new Set(
          cards
            .filter((c) => c.card?.p_tag === `JLPT_${lvl}`)
            .map((c) => c.card!.vocabulary_original)
            .filter((w): w is string => !!w)
        );
      } catch {
        /* queue unavailable → local-mastery-only selection */
      }
      cacheRef.current.set(lvl, set);
      return set;
    },
    [tokens.idToken]
  );

  // Server-side weak words (ranked weakest-first), cached for the session.
  const loadWeakWords = useCallback(async (): Promise<string[]> => {
    if (!tokens.idToken) return [];
    if (weakWordsRef.current) return weakWordsRef.current;
    let list: string[] = [];
    try {
      const res = await makeAuthenticatedRequest(
        "GET",
        "/f-api/v1/weak-words?limit=50",
        tokens.idToken
      );
      const rows: { word?: string }[] = Array.isArray(res?.words) ? res.words : [];
      list = rows.map((r) => r.word).filter((w): w is string => !!w);
    } catch {
      /* weak-words unavailable → unbiased round */
    }
    weakWordsRef.current = list;
    return list;
  }, [tokens.idToken]);

  // §4: server-side maintenance words (declared known, no flashcard, no
  // encounters in 45 days), cached for the session like weak words.
  const loadMaintenanceWords = useCallback(async (): Promise<string[]> => {
    if (!tokens.idToken) return [];
    if (maintenanceWordsRef.current) return maintenanceWordsRef.current;
    let list: string[] = [];
    try {
      const res = await makeAuthenticatedRequest(
        "GET",
        "/f-api/v1/maintenance-words?limit=50",
        tokens.idToken
      );
      const rows: { word?: string }[] = Array.isArray(res?.words) ? res.words : [];
      list = rows.map((r) => r.word).filter((w): w is string => !!w);
    } catch {
      /* endpoint unavailable → chip stays hidden */
    }
    maintenanceWordsRef.current = list;
    return list;
  }, [tokens.idToken]);

  // Intersect maintenance words with the loaded batch (chip hidden under 3).
  useEffect(() => {
    if (!tokens.idToken || !batchItems) {
      setMaintenanceHits([]);
      return;
    }
    let cancelled = false;
    loadMaintenanceWords().then((words) => {
      if (cancelled) return;
      const set = new Set(words);
      setMaintenanceHits(batchItems.filter((it) => set.has(it.corpusWord)));
    });
    return () => {
      cancelled = true;
    };
  }, [tokens.idToken, batchItems, loadMaintenanceWords]);

  // wrong → hard, correct → medium (owner decision); only for existing cards.
  const rateCard = useCallback(
    (item: VocabItem, correct: boolean) => {
      if (!tokens.idToken || !userId) return;
      if (!userCardsRef.current.get(level)?.has(item.corpusWord)) return;
      makeAuthenticatedRequest("POST", "/f-api/v1/flashcard", tokens.idToken, {
        userId,
        collectionName: "words",
        vocabulary_original: item.corpusWord,
        p_tag: `JLPT_${level}`,
        s_tag: item.sTag,
        difficulty: correct ? "medium" : "hard",
      }).catch(() => {
        /* fire-and-forget */
      });
    },
    [tokens.idToken, userId, level]
  );

  const startSession = useCallback(
    async (targets?: VocabItem[], modeOverride?: SessionMode) => {
      const m = modeOverride ?? mode;
      setPhase("loading");
      setLoadError(false);
      // §4: the maintenance chip pre-arms this flag; every other entry point
      // (plain start, retry misses, trouble drill) clears it.
      setMaintenanceRound(maintenanceRoundRef.current);
      maintenanceRoundRef.current = false;
      const isExam = m === "exam" && !targets;
      const pickCount = isExam ? EXAM_SIZE : ROUND_SIZE;
      try {
        let items: VocabItem[];
        let effectiveTargets = targets;
        let weakSeeded = 0;
        if (wordSource !== "batch" && !targets) {
          // Smart Mix / Leeches draw from the whole level.
          const [levelItems, queueSet] = await Promise.all([
            Promise.all(
              Array.from({ length: BATCH_COUNT[level] }, (_, i) =>
                fetchVocabBatch(level, i)
              )
            ).then((batches) => {
              // De-dupe across batches (a word can appear in 2-3 Tanos batches)
              // so identical answer options can't be sampled twice.
              const seen = new Map<string, VocabItem>();
              for (const it of batches.flat()) {
                if (!seen.has(it.word)) seen.set(it.word, it);
              }
              return Array.from(seen.values());
            }),
            loadQueueWords(level, wordSource === "leech"),
          ]);
          items = levelItems;
          effectiveTargets =
            wordSource === "smart"
              ? pickWeakest(items, store.stats.mastery, pickCount, queueSet)
              : pickLeeches(items, store.stats.mastery, pickCount, queueSet);
          if (wordSource === "leech" && effectiveTargets.length === 0) {
            showToast({
              type: "info",
              message: "No leeches yet 🎉",
              description: `Nothing in ${level} has been missed 3+ times. Keep drilling and check back.`,
            });
            setPhase("setup");
            return;
          }
        } else {
          items = batchItems || (await fetchVocabBatch(level, batchIdx));
          // P3.4: bias plain batch rounds so up to ~30% of questions come
          // from the user's weak words that intersect this batch. Rounds
          // stay pickCount distinct words; distractors still use the full
          // batch. Match boards and mock exams stay unbiased.
          if (!targets && weakBias && m !== "match" && m !== "exam" && tokens.idToken) {
            const weak = await loadWeakWords();
            const byWord = new Map(items.map((it) => [it.corpusWord, it] as const));
            // Only seed words this mode can actually generate a question for.
            const usable = (it: VocabItem): boolean => {
              if (m === "definition" || m === "reverse") return !!it.definitionJp;
              if (m === "cloze") return !!it.exampleJp && it.exampleJp.includes(it.word);
              if (m === "listening") return !!it.audioSrc;
              if (m === "typed") return it.readings.length > 0;
              return true; // mixed/synonym generators fall through safely
            };
            const maxSeed = Math.ceil(pickCount * WEAK_SEED_FRACTION);
            const seeded: VocabItem[] = [];
            for (const w of weak) {
              if (seeded.length >= maxSeed) break;
              const it = byWord.get(w);
              if (it && usable(it)) seeded.push(it);
            }
            if (seeded.length > 0) {
              const seededSet = new Set(seeded.map((it) => it.word));
              const fill = items
                .filter((it) => !seededSet.has(it.word))
                .sort(() => Math.random() - 0.5)
                .slice(0, Math.max(pickCount - seeded.length, 0));
              effectiveTargets = [...seeded, ...fill];
            }
            weakSeeded = seeded.length;
          }
        }
        setWeakFocusCount(weakSeeded);
        // Targets can come from outside the loaded batch (trouble-word drills)
        rememberItems(effectiveTargets ? [...items, ...effectiveTargets] : items);
        setExamSession(isExam);
        // Awaited so the first answers of the round can rate SRS cards - a
        // fire-and-forget here raced the earliest rateCard calls.
        await loadUserCards(level).catch(() => {});

        if (m === "match") {
          const pool = (effectiveTargets && effectiveTargets.length > 0
            ? effectiveTargets
            : items
          ).filter((it) => it.definitionJp);
          const picked = [...pool]
            .sort(() => Math.random() - 0.5)
            .slice(0, ROUND_SIZE);
          // Fewer than 2 matchable pairs (e.g. retrying a single missed pair):
          // fall through to an MCQ round instead of erroring out.
          if (picked.length >= 2) {
            const newBoards: MatchPair[][] = [];
            for (let i = 0; i < picked.length; i += MATCH_BOARD_SIZE) {
              newBoards.push(
                picked.slice(i, i + MATCH_BOARD_SIZE).map((it) => ({
                  key: `word:${it.word}`,
                  left: { label: it.word, sub: it.kana },
                  right: { label: it.definitionJp! },
                  audio: it.audioSrc,
                }))
              );
            }
            matchResultsRef.current = [];
            matchXPRef.current = 0;
            setMatchXP(0);
            setBoards(newBoards);
            setBoardIdx(0);
            setSessionId((n) => n + 1);
            setPhase("match");
            return;
          }
        }

        const ctx: GenContext = { batchItems: items };
        // Exams are composed like a Mixed round, just longer and timed; match
        // falls through here only when it couldn't build a board.
        const genMode = (m === "exam" || m === "match" ? "mixed" : m) as Exclude<
          SessionMode,
          "match" | "exam"
        >;
        const qs = generateSession(
          ctx,
          genMode,
          // explicit targets = retry-misses round of exactly that size;
          // smart/leech targets cap the round at however many exist
          targets
            ? Math.max(targets.length, 1)
            : effectiveTargets && effectiveTargets.length > 0
              ? Math.min(pickCount, effectiveTargets.length)
              : pickCount,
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
    [batchItems, level, batchIdx, mode, wordSource, store.stats.mastery, loadQueueWords, loadUserCards, showToast, weakBias, tokens.idToken, loadWeakWords]
  );

  const handleAnswer = useCallback(
    (q: QuizQuestion, correct: boolean, firstTry: boolean, xpDelta: number, streak: number, pickedId?: string) => {
      // §7: map the picked choice back to a dictionary word before logging.
      // Labels are batch words in most modes; paraphrase labels are
      // definitions, resolved via definitionJp. Unresolvable → omitted.
      let confusedWith: string | undefined;
      if (!correct && pickedId) {
        const picked = q.choices.find((c) => c.id === pickedId && c.id !== q.correctId && c.label);
        if (picked) {
          if (itemsRef.current.has(`word:${picked.label}`)) {
            confusedWith = picked.label;
          } else {
            for (const it of itemsRef.current.values()) {
              if (it.definitionJp && it.definitionJp === picked.label) {
                confusedWith = it.word;
                break;
              }
            }
          }
        }
      }
      const item = itemsRef.current.get(q.itemKey);
      store.recordAnswer(q.itemKey, correct, firstTry, confusedWith, {
        production: !!q.typed,
        jlptLevel: `JLPT_${level}`,
        lang: "ja",
        // the corpus spelling the dots and the SRS key on (the key keeps the display one)
        word: item?.corpusWord,
      });
      if (xpDelta > 0) store.addXP(xpDelta);
      if (streak > 0) store.reportStreak(streak);
      if (firstTry && item) rateCard(item, correct);
    },
    [store, rateCard]
  );

  const sendMissesToFlashcards = useCallback(async () => {
    const missedItems = [
      ...new Set(
        lastResults.filter((r) => !r.firstTryCorrect).map((r) => r.question.itemKey)
      ),
    ]
      .map((key) => itemsRef.current.get(key))
      .filter((it): it is VocabItem => !!it);
    if (missedItems.length === 0) return;
    if (!tokens.idToken) {
      showToast({
        type: "error",
        message: "Not ready yet",
        description: "Please try again in a moment.",
      });
      throw new Error("not authenticated");
    }
    try {
      await Promise.all(
        missedItems.map((it) =>
          makeAuthenticatedRequest("POST", "/f-api/v1/flashcard", tokens.idToken, {
            userId,
            collectionName: "words",
            vocabulary_original: it.corpusWord,
            p_tag: `JLPT_${level}`,
            s_tag: it.sTag,
            difficulty: "hard",
          })
        )
      );
      // These cards exist now - future quiz answers keep rating them.
      const cards = userCardsRef.current.get(level);
      if (cards) missedItems.forEach((it) => cards.add(it.corpusWord));
      dueCacheRef.current.delete(level);
      // New SRS cards shift known/learning membership - drop the familiarity caches
      notifyWordStatusWritten();
      showToast({
        type: "success",
        message: `${missedItems.length} ${missedItems.length === 1 ? "word" : "words"} sent to flashcards`,
        description: "Rated hard - they'll come up in your SRS reviews soon.",
      });
    } catch (err) {
      showToast({
        type: "error",
        message: "Couldn't send to flashcards",
        description: "Please try again.",
      });
      throw err;
    }
  }, [lastResults, tokens.idToken, userId, level, showToast]);

  // Round bonus scales with first-try accuracy, as in the kanji quiz - a
  // failed exam is not worth a flat +50.
  const roundBonus = (results: { firstTryCorrect: boolean }[]) =>
    results.length ? Math.round((50 * results.filter((r) => r.firstTryCorrect).length) / results.length) : 0;

  const handleComplete = useCallback(
    (results: SessionResult[], sessionXP: number, info?: SessionEndInfo) => {
      const bonus = roundBonus(results);
      if (bonus > 0) store.addXP(bonus);
      store.recordRoundComplete();
      if (examSession) {
      }
      setLastResults(results);
      setLastXP(sessionXP + bonus);
      setLastInfo(info);
      setPhase("results");
    },
    [store, examSession]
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

  // --- Match-mode wiring -------------------------------------------------

  const matchResultToSessionResult = useCallback((r: MatchResult): SessionResult => {
    const item = itemsRef.current.get(r.key);
    return {
      firstTryCorrect: r.firstTryCorrect,
      question: {
        id: `m-${r.key}`,
        itemKey: r.key,
        modeLabel: "組み合わせ",
        prompt: { main: item?.word || r.key, mainLang: "ja" },
        choices: [{ id: "d", label: item?.definitionJp || "", lang: "ja" }],
        correctId: "d",
        feedback: item
          ? feedbackFor(item)
          : { title: r.key.replace(/^word:/, "") },
      },
    };
  }, []);

  const handlePairAnswered = useCallback(
    (key: string, firstTryCorrect: boolean, xpDelta: number) => {
      store.recordAnswer(key, firstTryCorrect, true, undefined, { lang: "ja", word: itemsRef.current.get(key)?.corpusWord });
      if (xpDelta > 0) {
        store.addXP(xpDelta);
        matchXPRef.current += xpDelta;
        setMatchXP(matchXPRef.current);
      }
      const item = itemsRef.current.get(key);
      if (item) rateCard(item, firstTryCorrect);
    },
    [store, rateCard]
  );

  const handleBoardComplete = useCallback(
    (results: MatchResult[]) => {
      matchResultsRef.current = [...matchResultsRef.current, ...results];
      if (boardIdx + 1 < boards.length) {
        setBoardIdx((i) => i + 1);
        return;
      }
      const bonus = roundBonus(matchResultsRef.current);
      if (bonus > 0) store.addXP(bonus);
      store.recordRoundComplete();
      setLastInfo(undefined);
      setLastResults(matchResultsRef.current.map(matchResultToSessionResult));
      setLastXP(matchXPRef.current + bonus);
      setPhase("results");
    },
    [boardIdx, boards.length, store, matchResultToSessionResult]
  );

  const retryMisses = useCallback(() => {
    const missed = lastResults
      .filter((r) => !r.firstTryCorrect)
      .map((r) => itemsRef.current.get(r.question.itemKey))
      .filter((it): it is VocabItem => !!it);
    if (missed.length > 0) startSession(missed);
  }, [lastResults, startSession]);

  // From the stats panel: drill this level's most-missed words as a round.
  const drillTroubleWords = useCallback(async () => {
    setPhase("loading");
    try {
      const levelItems = (
        await Promise.all(
          Array.from({ length: BATCH_COUNT[level] }, (_, i) =>
            fetchVocabBatch(level, i)
          )
        )
      ).flat();
      const trouble = new Set(
        Object.entries(store.stats.mastery)
          .filter(([k, m]) => k.startsWith("word:") && firstTryOf(m).wrong >= 2 && !isMasteredEntry(m))
          .map(([k]) => k.slice("word:".length))
      );
      const targets = levelItems
        .filter((it) => trouble.has(it.word))
        .slice(0, ROUND_SIZE);
      if (targets.length === 0) {
        showToast({
          type: "info",
          message: `No trouble words in ${level}`,
          description: "Words you've missed twice or more show up here.",
        });
        setPhase("setup");
        return;
      }
      await startSession(targets);
    } catch {
      setLoadError(true);
      setPhase("setup");
    }
  }, [level, store.stats.mastery, startSession, showToast]);

  // §4: seed a round with the maintenance∩batch words (capped at round size).
  const startMaintenanceRound = useCallback(() => {
    maintenanceRoundRef.current = true;
    startSession(maintenanceHits.slice(0, ROUND_SIZE));
  }, [maintenanceHits, startSession]);

  const exitToSetup = useCallback(() => setPhase("setup"), []);

  const modeOptions = MODE_OPTIONS.map((m) => ({
    ...m,
    disabledReason:
      batchItems === null
        ? null
        : m.needsDefs && !defsAvailable
          ? "definitions not ready"
          : m.needsExamples && !examplesAvailable
            ? "no example sentences yet"
            : m.needsSynonyms && !synonymsAvailable
              ? "no clear synonym pairs"
              : null,
  }));
  const focusWord =
    wordSource === "batch" && batchItems
      ? batchItems.find((it) => !(store.mounted && store.isMastered(`word:${it.word}`))) ?? batchItems[0]
      : undefined;
  const sourceLabel = wordSource === "smart" ? "Smart Mix" : wordSource === "leech" ? "leeches" : `words ${batchLabel(batchIdx)}`;
  const quietLink =
    "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-sm text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors disabled:opacity-50 disabled:cursor-not-allowed";

  const help = (
    <>
      <p className="font-semibold text-gray-800 dark:text-[#eceff4]">How to play</p>
      <p>
        Pick a level, a word set and a question type, then answer rounds of {ROUND_SIZE}. Tap a choice or press{" "}
        <kbd>1</kbd>–<kbd>4</kbd>; <kbd>Enter</kbd> continues.
      </p>
      <p>
        Definitions are monolingual Japanese, JLPT-style - the hint shows the English. <strong>Type it</strong> asks
        you to produce the word: type romaji or use a Japanese keyboard.
      </p>
      <p>
        Misses come back later in the round; answer a word right 3 times to master it. The <strong>mock exam</strong>{" "}
        is {EXAM_SIZE} timed questions with no hints, scored at the end.
      </p>
      <p>
        Signed in? Quiz answers update your flashcard SRS, and <strong>Smart Mix</strong> drills due reviews and your
        weakest words first.
      </p>
      <p className="pt-2 border-t border-gray-100 dark:border-[#4c566a]">
        Prefer paper?{" "}
        <a href="/resources" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] font-medium">
          Printable JLPT word lists (PDF) →
        </a>
      </p>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col bg-gray-50 dark:bg-[#2e3440] transition-colors">
      <QuizHeader
        title="Vocab Quiz"
        store={store}
        showStats={phase !== "play" && phase !== "match"}
        settings={settings}
        onSettings={updateSettings}
        help={help}
      />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-12">
        {phase === "play" && (weakFocusCount > 0 || maintenanceRound) && (
          <div className="mb-3 flex justify-end gap-2">
            {weakFocusCount > 0 && (
              <button
                type="button"
                onClick={toggleWeakBias}
                title={
                  weakBias
                    ? `${weakFocusCount} of this round's words are ones you struggle with - tap to turn off for future rounds`
                    : "Weak-word focus is off - future rounds are unbiased. Tap to re-enable."
                }
                className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                  weakBias
                    ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                    : "bg-gray-50 dark:bg-[#2e3440] border-gray-200 dark:border-[#4c566a] text-gray-500 dark:text-[#81a1c1]"
                }`}
              >
                Focus: your weak words
              </button>
            )}
            {maintenanceRound && (
              <span
                title="Words you declared known that have no flashcard and haven't appeared in your media lately - confirming they're still known"
                className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border bg-green-50 dark:bg-[#a3be8c]/30 border-green-400 dark:border-[#a3be8c] text-green-700 dark:text-[#a3be8c]"
              >
                Known-word check-up
              </span>
            )}
          </div>
        )}
        {phase === "play" && (
          <QuizEngine
            key={sessionId}
            questions={questions}
            sfxEnabled={settings.sfxEnabled}
            autoAdvance={settings.autoAdvance}
            exam={examSession}
            timeLimitSec={examSession ? EXAM_SECONDS : undefined}
            onAnswer={handleAnswer}
            onComplete={handleComplete}
            onExit={handleExit}
          />
        )}

        {phase === "match" && boards[boardIdx] && (
          <MatchRound
            key={`${sessionId}-${boardIdx}`}
            pairs={boards[boardIdx]}
            boardLabel={boards.length > 1 ? `Board ${boardIdx + 1}/${boards.length}` : "Match"}
            sfxEnabled={settings.sfxEnabled}
            sessionXP={matchXP}
            onPairAnswered={handlePairAnswered}
            onComplete={handleBoardComplete}
            rightLang="ja"
            onExit={() => handleExit()}
          />
        )}

        {phase === "results" && (
          <ResultsScreen
            results={lastResults}
            sessionXP={lastXP}
            exam={examSession}
            onRetryMisses={retryMisses}
            onNewRound={() => startSession(undefined, examSession ? "exam" : undefined)}
            onBackToSetup={exitToSetup}
            onSendMisses={tokens.idToken ? sendMissesToFlashcards : undefined}
            info={lastInfo}
            wordOf={(q) => itemsRef.current.get(q.itemKey)?.corpusWord ?? null}
            lang="ja"
          />
        )}

        {(phase === "setup" || phase === "loading") && (
          <div className="space-y-4">
            <LobbyHero
              focus={
                focusWord
                  ? { glyph: focusWord.word, caption: focusWord.english, label: "Next to master" }
                  : undefined
              }
              title={`${level} ${sourceLabel}`}
              mastered={wordSource === "batch" ? masteredInBatch : 0}
              total={wordSource === "batch" ? batchItems?.length ?? 0 : 0}
              startLabel={mode === "match" ? "Start matching" : `Start · ${ROUND_SIZE} questions`}
              onStart={() => startSession()}
              disabled={!batchItems}
              loading={phase === "loading"}
              error={loadError ? "Couldn't load quiz content - check your connection." : null}
              onRetry={() => setReloadKey((k) => k + 1)}
              footer={
                <div className="flex flex-wrap justify-center gap-1">
                  <button
                    type="button"
                    onClick={() => startSession(undefined, "exam")}
                    disabled={!batchItems || !defsAvailable || phase === "loading"}
                    className={quietLink}
                    title={`${EXAM_SIZE} timed questions, no hints - scored at the end`}
                  >
                    <ClockIcon className="w-4 h-4" />
                    Mock exam <span lang="ja">模試</span>
                    <span className="text-xs opacity-70">
                      {EXAM_SIZE} q · {EXAM_SECONDS / 60} min
                    </span>
                  </button>
                  {maintenanceHits.length >= 3 && (
                    <button
                      type="button"
                      onClick={startMaintenanceRound}
                      disabled={phase === "loading"}
                      className={quietLink}
                      title={`${maintenanceHits.length} words you declared known have no flashcard and haven't shown up in your media for 45+ days - run a quick check-up round`}
                    >
                      <HeartIcon className="w-4 h-4" />
                      Check-up
                      <span className="text-xs opacity-70">{maintenanceHits.length} known words</span>
                    </button>
                  )}
                </div>
              }
            >
              <ChipRow label="Level">
                {LEVELS.map((lvl) => (
                  <Chip
                    key={lvl}
                    active={level === lvl}
                    onClick={() => {
                      setLevel(lvl);
                      setBatchIdx(0);
                    }}
                  >
                    {lvl}
                  </Chip>
                ))}
              </ChipRow>
              <ChipRow label="Words to drill">
                <Chip
                  active={wordSource === "batch"}
                  onClick={() => {
                    if (wordSource !== "batch") setWordSource("batch");
                    else setSetsOpen((v) => !v);
                  }}
                  title="Choose a set of 100 words"
                >
                  Words {batchLabel(batchIdx)}
                  {wordSource === "batch" && (
                    <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${setsOpen ? "rotate-180" : ""}`} />
                  )}
                </Chip>
                <Chip
                  active={wordSource === "smart"}
                  onClick={() => setWordSource("smart")}
                  title="Due reviews and most-missed words first, drawn from the whole level"
                >
                  <FireIcon className="w-4 h-4" />
                  Smart Mix
                </Chip>
                <Chip
                  active={wordSource === "leech"}
                  onClick={() => setWordSource("leech")}
                  title="Only the words you keep getting wrong (3+ misses, plus SRS leeches when signed in)"
                >
                  <BugAntIcon className="w-4 h-4" />
                  Leeches
                </Chip>
              </ChipRow>
              {setsOpen && wordSource === "batch" && (
                <SetGrid
                  options={Array.from({ length: BATCH_COUNT[level] }, (_, i) => ({
                    id: i,
                    label: batchLabel(i),
                    // mounted only while the grid is open: the counts load lazily
                    ...({ meta: <SetKnown level={level} batchIdx={i} /> }),
                  }))}
                  value={batchIdx}
                  active
                  onChange={(i) => {
                    setBatchIdx(i);
                    setSetsOpen(false);
                  }}
                />
              )}
              <ModeChips<SessionMode> options={modeOptions} value={mode} onChange={setMode} />
            </LobbyHero>

            {batchItems && batchItems.length > 0 && (
              <Disclosure
                id="vocab-words"
                icon={ListBulletIcon}
                title={`${level} words ${batchLabel(batchIdx)}`}
                meta={
                  portalReady
                    ? `${portal.counts.known} known · ${masteredInBatch} mastered`
                    : `${masteredInBatch}/${batchItems.length}`
                }
              >
                <div className="px-4 py-4 sm:px-6 flex flex-wrap gap-1.5">
                  {batchItems.map((it) => {
                    const mastered = store.mounted && store.isMastered(`word:${it.word}`);
                    const state = portalReady ? portal.get(it.corpusWord) : undefined;
                    return (
                      <button
                        key={it.word}
                        type="button"
                        lang="ja"
                        title={it.english}
                        onClick={() => it.audioSrc && playAudio(it.audioSrc)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-sm transition-colors ${
                          mastered
                            ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
                            : "bg-gray-50 dark:bg-[#2e3440] text-gray-700 dark:text-[#d8dee9] hover:bg-indigo-50 dark:hover:bg-[#434c5e]"
                        }`}
                      >
                        {(state ? (
                            <WordStateDot word={it.corpusWord} lang="ja" state={state} />
                          ) : (
                            <span className="inline-block w-1.5 h-1.5 shrink-0" aria-hidden="true" />
                          ))}
                        {it.word}
                      </button>
                    );
                  })}
                </div>
                <p className="px-4 pb-4 sm:px-6 text-xs text-gray-400 dark:text-[#81a1c1]">
                  Dot = your portal state · green = mastered here
                </p>
              </Disclosure>
            )}

            <StatsDisclosure
              id="vocab-stats"
              store={store}
              prefix="word:"
              noun="word"
              onDrillTrouble={drillTroubleWords}
              drillLabel={`Drill trouble words in ${level}`}
            />
          </div>
        )}
      </main>
    </div>
  );
};

export default VocabQuizPage;
