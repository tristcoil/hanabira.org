"use client";

// Guided lesson player - teach → match → drill → scramble → wrap.
// Generalizes the kana-course pattern (/learn/kana/[unit]): auto-graded,
// ≥80% first-try to pass, completion writes path progress + word familiarity.
// See docs/GUIDED_PATH_PRODUCTION_PLAN.md §3.1.

import AccountBoundary from "@/components/AccountBoundary";
import type { Owner } from "@/lib/path-progress";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookOpenIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  SpeakerWaveIcon,
} from "@heroicons/react/24/outline";
import QuizEngine from "@/components/quiz/QuizEngine";
import MatchRound, { type MatchPair } from "@/components/quiz/MatchRound";
import { type SessionResult } from "@/components/quiz/types";
import AudioButton from "@/components/flashcards/AudioButton";
import LessonScramble, {
  type LessonScrambleResult,
} from "@/features/lesson-engine/LessonScramble";
import {
  VOCAB_BATCH,
  buildLessonQuestions,
  rankExamples,
  grammarHref,
  kanjiAudioSrc,
  vocabAudioSrc,
  type GrammarDetail,
  type LessonLang,
} from "@/features/lesson-engine/questionGen";
import { LESSON_LANGS } from "@/features/lesson-engine/langs";
import { loadGrammarDetails } from "@/features/lesson-engine/grammarDetails";
import { prefetchRuby } from "@/features/lesson-engine/liveFurigana";
import { sentenceClip, wordChoiceRuby } from "@/features/lesson-engine/reading";
import LessonSentence from "@/features/lesson-engine/LessonSentence";
import LessonWordReading from "@/features/lesson-engine/LessonWordReading";
import {
  getLessonContent,
  earlierVocab,
  earlierCloze,
  lessonLang,
  stageLessons,
  unitLevelTag,
} from "@/content/curriculum/lessons";
import {
  markUnitComplete,
  isUnitComplete,
  addRescueItems,
  getPathStreak,
  getProfile,
  recordPathActivity,
  GOAL_PHRASES,
} from "@/lib/path-progress";
import { findUnitFor, nextUnitAfterFor, setPathLang } from "@/content/curriculum/registry";
import { watchOutsFor } from "@/features/mixups/learn";
import { splitByBudget } from "@/features/lesson-engine/complexity";
import { speakablePattern } from "@/features/lesson-engine/patterns";
import { logLessonAnswer, recordUnitExposure } from "@/features/lesson-engine/exposure";
import { mineWords } from "@/features/knowledge/mineWords";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import WordStateDot from "@/components/knowledge/WordStateDot";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import { grammarStateLabel } from "@/components/knowledge/GrammarStateDot";
import type { GrammarPointStatus } from "@/features/knowledge/grammarStatus";
import KanjiKnownDot from "@/features/coverage/KanjiKnownDot";
import { useKnownKanji, type KnownKanji } from "@/features/coverage/useKnownKanji";
import { kanjiStatusOf } from "@/features/coverage/kanjiState";
import { FLASHCARDS_HREF, queueKanji } from "@/features/coverage/kanjiQueue";
import { useReadingPref } from "@/lib/readingPref";
import { LANG_NAME, htmlLang } from "@/lib/studyLang";

/**
 * First-try accuracy needed to pass. Beginner stages sit lower: a learner
 * meeting a new script for the first time will misfire, and failing a lesson
 * they just worked through is the point where people quit.
 */
const PASS_RATIO = 0.8;
const BEGINNER_PASS_RATIO = 0.7;
const passRatioFor = (unitId: string) =>
  /^(0\.|1\.|k0\.|k1\.|c0\.|c1\.)/.test(unitId) ? BEGINNER_PASS_RATIO : PASS_RATIO;

type LessonContent = NonNullable<ReturnType<typeof getLessonContent>>;

/**
 * "Add to flashcards" goes through the mining door (mineWords: one deck, the
 * right language tag, every cache told).
 */
type SrsAdd = (content: LessonContent, token: string) => Promise<"added" | "idle">;
const mineLessonWords =
  (lang: LessonLang): SrsAdd =>
  async (content, token) => {
    const res = await mineWords(
      content.vocab.map((v) => ({ word: v.word, reading: v.kana, meaning: v.meaning })),
      { lang, sTag: "learn-path", idToken: token }
    );
    return res.failed.length === 0 ? "added" : "idle";
  };
const SRS_ADD: Record<LessonLang, SrsAdd> = {
  ja: mineLessonWords("ja"),
};

/** The kanji plane, read once for a whole glyph grid (Japanese kanji units only). */
function WithKanjiPlane({ children }: { children: (kk: KnownKanji | null) => ReactNode }) {
  const kk = useKnownKanji();
  return <>{children(kk)}</>;
}

/**
 * Wrap of a passed kanji unit: queue the unit's kanji the learner does not
 * have yet at the front of their kanji flashcards. Signed-in only (no plane,
 * no offer); quiet until the plane has loaded.
 */
function QueueUnitKanji({ entries }: { entries: string[] }) {
  const kk = useKnownKanji();
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [queued, setQueued] = useState(0);
  const todo = useMemo(
    () => kk ? entries.filter((c) => /[一-龯々]/.test(c) && !kanjiStatusOf(kk, c)) : [],
    [kk, entries]
  );
  if (!kk || (state !== "done" && todo.length === 0)) return null;
  const queue = async () => {
    if (state === "busy") return;
    setState("busy");
    try {
      const res = await queueKanji(todo);
      if (!res) return setState("error");
      setQueued(res.queued);
      setState("done");
    } catch {
      setState("error");
    }
  };
  return (
    <div className="rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] p-4 flex items-center justify-between gap-3">
      <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
        {state === "done"
          ? `${queued || todo.length} kanji first in your next kanji session.`
          : "Keep these kanji in your kanji flashcards."}
      </p>
      {state === "done" ? (
        <Link
          href={FLASHCARDS_HREF}
          className="flex-shrink-0 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
        >
          Flashcards →
        </Link>
      ) : (
        <button
          type="button"
          onClick={queue}
          disabled={state === "busy"}
          className="flex-shrink-0 inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors disabled:opacity-60"
        >
          {state === "busy" ? "Queueing…" : state === "error" ? "Try again" : `Queue ${todo.length} kanji`}
        </button>
      )}
    </div>
  );
}

/** "In your grammar deck · learning" - only for a point that has a card (s 2 = practised without one). */
function grammarDeckLine(point: GrammarPointStatus | undefined): string | null {
  if (!point || point.s < 1 || point.s === 2) return null;
  const label = grammarStateLabel(point);
  return `In your grammar deck · ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
}

// Exam wrap only - keep the satori-backed share modal out of the base bundle.
const ShareCardModal = dynamic(() => import("@/components/share/ShareCardModal"), {
  ssr: false,
});

type Phase = "teach" | "match" | "drill" | "scramble" | "wrap";
type SrsState = "idle" | "adding" | "added";

const srsAddedKey = (unitId: string) => `lessonSrsAdded:${unitId}`;

function playClip(src: string | undefined) {
  if (!src) return;
  try {
    new Audio(src).play().catch(() => {});
  } catch {}
}

const playVocab = (word: string, lang: LessonLang) => playClip(vocabAudioSrc(word, lang));

/** A word in the study language. */
function LessonWord({ word, lang, className }: { word: string; lang: LessonLang; className?: string }) {
  return (
    <span lang={htmlLang(lang)} className={className}>
      {word}
    </span>
  );
}

/** Native half of a DB grammar title - strips the romaji/gloss tail:
 *  "Noun は～ (Noun wa〜)" → "Noun は～". */
const nativeTitle = (title: string): string =>
  title
    .replace(/\s*\[[^\]]*\]\s*/g, " ")
    .replace(/\s*[（(][^）)]*[）)]\s*$/, "")
    .trim() || title;

async function preflightAudio(urls: string[]): Promise<Set<string>> {
  const ok = new Set<string>();
  await Promise.all(
    urls.map(async (u) => {
      try {
        const r = await fetch(u, { method: "HEAD" });
        if (r.ok) ok.add(u);
      } catch {}
    })
  );
  return ok;
}

export default function LessonPlayerPage() {
  return <AccountBoundary>{(owner) => <LessonPlayerPageBody owner={owner} />}</AccountBoundary>;
}

function LessonPlayerPageBody({ owner }: { owner: Owner }) {
  const params = useParams<{ unitId: string }>();
  const unitId = decodeURIComponent(params.unitId ?? "");
  const content = getLessonContent(unitId);
  const lang = lessonLang(unitId);

  const [phase, setPhase] = useState<Phase>("teach");
  const [grammarDetails, setGrammarDetails] = useState<GrammarDetail[] | null>(null);
  const [questions, setQuestions] = useState<ReturnType<typeof buildLessonQuestions>["questions"] | null>(null);
  const [building, setBuilding] = useState(false);
  const [xp, setXp] = useState(0);
  const [drillResults, setDrillResults] = useState<SessionResult[]>([]);
  const [scrambleResults, setScrambleResults] = useState<LessonScrambleResult[]>([]);
  // Readings above kanji. On by default - the path teaches 38 kanji but drills
  // sentences containing ~259, so a kana-only learner needs them to read at all.
  const [showFurigana, setShowFurigana] = useState(true);
  const [matchBoard, setMatchBoard] = useState(0);

  // The learner's reading-aid choice (furigana) - shared across every lesson
  // of the path.
  const readingAid = LESSON_LANGS[lang].reading;
  const readingPref = useReadingPref();
  useEffect(() => {
    try {
      const stored = localStorage.getItem(readingAid.storageKey);
      setShowFurigana(stored === null ? readingAid.defaultOn(unitId) : stored !== "0");
    } catch {}
  }, [readingAid, unitId]);

  const toggleFurigana = useCallback(() => {
    setShowFurigana((v) => {
      try {
        localStorage.setItem(readingAid.storageKey, v ? "0" : "1");
      } catch {}
      return !v;
    });
  }, [readingAid]);
  const [alreadyDone, setAlreadyDone] = useState(() => isUnitComplete(unitId, owner));
  const [streak, setStreak] = useState<{ days: number; activeToday: boolean } | null>(null);
  const [stageGoalLine, setStageGoalLine] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  // A unit may ship before its photo does - never show a broken-image box.
  const [heroOk, setHeroOk] = useState(true);
  const [srsState, setSrsState] = useState<SrsState>(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(srsAddedKey(unitId))
        ? "added"
        : "idle";
    } catch {
      return "idle";
    }
  });

  // One tap → every unit word becomes a card in the "Guided Lessons" mining
  // deck (SRS_ADD above).
  const addToSrs = useCallback(async () => {
    if (!content || srsState === "adding" || srsState === "added") return;
    setSrsState("adding");
    try {
      const { fetchTokensCached, pickBestToken } = await import("@/utils/api");
      const token = pickBestToken(await fetchTokensCached());
      if (!token) {
        setSrsState("idle");
        return;
      }
      const outcome = await SRS_ADD[lang](content, token);
      if (outcome === "added") {
        try {
          localStorage.setItem(srsAddedKey(unitId), "1");
        } catch {}
      }
      setSrsState(outcome);
    } catch {
      setSrsState("idle");
    }
  }, [content, srsState, unitId, lang]);

  // What the learner already has among this unit's words (one batched read):
  // a dot on those tiles, known ones dimmed, a count in the section header.
  const vocabWords = useMemo(() => (content?.vocab ?? []).map((v) => v.word), [content]);
  const vocabStates = useLexemeStates(vocabWords, lang, { flags: true });
  // Grammar cards name the point's state when it is in the learner's deck.
  const grammarStatus = useGrammarStatus(lang);

  // Opening a lesson makes its language the active path - outside doors
  // (grammar callouts) can deep-link without a lang param.
  useEffect(() => {
    if (content) setPathLang(lang);
  }, [content, lang]);

  // Grammar details for the teach cards + translation questions.
  useEffect(() => {
    if (!content || content.grammar.length === 0) {
      setGrammarDetails([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const results = await loadGrammarDetails(content.grammar, lang);
      // Authored examples lead the DB's own; read the ones the furigana map lacks.
      if (lang === "ja") await prefetchRuby(Object.values(content.beginnerExamples ?? {}).flatMap((rows) => rows.map((e) => e.text)));
      if (!cancelled) setGrammarDetails(results.filter(Boolean) as GrammarDetail[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [content, lang]);


  // Inline-authored points (DB has no entry) become first-class details:
  // same teach card, same translation drills, minus the reference link.
  const allDetails = useMemo<GrammarDetail[]>(() => {
    const inline: GrammarDetail[] = (content?.inlineGrammar ?? []).map((g) => ({
      title: g.title,
      inline: true,
      short_explanation: g.meaning,
      formation: g.formation,
      ...(g.practice ? { practice: g.practice } : {}),
      ...(g.speak !== undefined ? { speak: g.speak } : {}),
      examples: g.examples.map((e) => ({
        jp: e.text,
        en: e.en,
        grammar_audio: sentenceClip(e.text, lang),
      })),
    }));
    // Inline cards come first: they exist because the DB has no entry, and they
    // are usually the prerequisite (食べる → 食べます)
    // for the points that follow.
    // Authored beginner examples lead the DB's own for that point.
    const withBeginner = (grammarDetails ?? []).map((g) => {
      const authored = content?.beginnerExamples?.[g.title];
      if (!authored?.length) return g;
      // An authored example may repeat one of the reference's - list it once.
      const authoredText = new Set(authored.map((e) => e.text));
      return {
        ...g,
        examples: [
          ...authored.map((e) => ({
            jp: e.text,
            en: e.en,
            grammar_audio: sentenceClip(e.text, lang),
          })),
          ...g.examples.filter((e) => !authoredText.has(e.jp)),
        ],
      };
    });
    return [...inline, ...withBeginner];
  }, [content, grammarDetails, lang]);

  // Teach-screen section numbers - a unit may carry any mix of the three.
  const hasGrammarSection =
    (content?.grammar.length ?? 0) > 0 || (content?.inlineGrammar?.length ?? 0) > 0;
  const vocabSectionNo =
    1 + (hasGrammarSection ? 1 : 0) + ((content?.kanji?.length ?? 0) > 0 ? 1 : 0);

  /** Clip for the pattern on a grammar card, when one was generated. */
  const patternAudio = useCallback(
    (g: GrammarDetail) => {
      const pattern = g.speak !== undefined ? g.speak : speakablePattern(g.title);
      return pattern ? sentenceClip(pattern, lang) : undefined;
    },
    [lang]
  );

  const reviewPool = useMemo(() => earlierVocab(unitId), [unitId]);

  /**
   * What a learner sees by default versus what waits behind "Longer examples".
   * Anything over the unit's sentence budget is deferred, never dropped -
   * long sentences are the point where a beginner stops reading.
   */
  const examplesFor = useCallback(
    (g: GrammarDetail) => {
      const taught = new Set([...(content?.vocab ?? []), ...reviewPool].map((v) => v.word));
      const { short, long } = splitByBudget(g.examples, (e) => e.jp, unitId, lang);
      const ranked = rankExamples(short, taught, lang, unitId);
      const shown = (ranked.length ? ranked : short).slice(0, 2);
      const rest = [...short.filter((e) => !shown.includes(e)), ...long];
      return { shown, rest };
    },
    [content, reviewPool, lang, unitId]
  );
  const reviewCloze = useMemo(() => earlierCloze(unitId), [unitId]);

  const allMatchPairs = useMemo<MatchPair[]>(() => {
    if (!content) return [];
    if (content.vocab.length > 0)
      return content.vocab.map((v) => ({
        key: `word:${v.word}`,
        left: { label: v.word, sub: v.kana, ruby: wordChoiceRuby(v, lang) },
        right: { label: v.meaning },
        audio: vocabAudioSrc(v.word, lang),
      }));
    // Kanji units: match entry ↔ example-word meaning instead.
    return (content.kanji ?? []).slice(0, 10).map((k) => ({
      key: `kanji:${k.entry}`,
      left: { label: k.entry, sub: k.reading },
      right: { label: k.meaning },
      audio: kanjiAudioSrc(k, lang),
    }));
  }, [content, lang]);

  const startPractice = useCallback(async () => {
    if (!content || building) return;
    setBuilding(true);
    setMatchBoard(0);
    const set = buildLessonQuestions(content, allDetails, reviewPool, reviewCloze, lang);
    // Drop listening questions whose audio is unavailable (e.g. dev without d-api).
    const okAudio = await preflightAudio(set.audioPreflight);
    setQuestions(
      set.questions.filter(
        (q) => !q.prompt.audioSrc || okAudio.has(q.prompt.audioSrc)
      )
    );
    setBuilding(false);
    // Exams skip the warm-up board - straight into the (no-feedback) drill -
    // and so do sound units, which have no word / meaning pairs to match.
    setPhase(content.exam || allMatchPairs.length === 0 ? "drill" : "match");
  }, [content, building, allDetails, reviewPool, reviewCloze, lang, allMatchPairs.length]);

  // Boards of five: ten unfamiliar words at once is the wall beginners hit
  // first. Each board ends in a small win before the next five arrive.
  const matchBoards = useMemo<MatchPair[][]>(() => {
    const out: MatchPair[][] = [];
    for (let i = 0; i < allMatchPairs.length; i += VOCAB_BATCH) {
      out.push(allMatchPairs.slice(i, i + VOCAB_BATCH));
    }
    // A trailing board of one has no matching to do - fold it into the previous.
    if (out.length > 1 && out[out.length - 1].length === 1) {
      out[out.length - 2].push(...out.pop()!);
    }
    return out;
  }, [allMatchPairs]);
  const matchPairs = matchBoards[matchBoard] ?? [];

  const onMatchComplete = useCallback(() => {
    if (matchBoard + 1 < matchBoards.length) setMatchBoard(matchBoard + 1);
    else setPhase("drill");
  }, [matchBoard, matchBoards.length]);

  const onDrillComplete = useCallback(
    (results: SessionResult[], sessionXP: number) => {
      setDrillResults(results);
      setXp((x) => x + sessionXP);
      setPhase(content && content.scramble.length > 0 ? "scramble" : "wrap");
    },
    [content]
  );

  const onScrambleComplete = useCallback((results: LessonScrambleResult[]) => {
    setScrambleResults(results);
    setPhase("wrap");
  }, []);

  // Each phase starts at the top. The teach screen is long and its button sits
  // at the bottom; without this the shorter practice screen opens scrolled past
  // its own content.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [phase, matchBoard]);

  // Pass = first-try accuracy across drill + scramble (match is a warm-up).
  const { correct, total, passed } = useMemo(() => {
    const graded =
      drillResults.length + scrambleResults.length > 0
        ? [
            ...drillResults.map((r) => r.firstTryCorrect),
            ...scrambleResults.map((r) => r.firstTryCorrect),
          ]
        : [];
    const c = graded.filter(Boolean).length;
    return {
      correct: c,
      total: graded.length,
      passed: graded.length > 0 && c / graded.length >= passRatioFor(unitId),
    };
  }, [drillResults, scrambleResults]);

  // Completion: path progress + familiarity exposure for every unit word -
  // the words light up as "seen" in the parser/reader/extension heat.
  // Outcome event fires once per wrap, pass or fail (funnel drop-off).
  useEffect(() => {
    if (phase !== "wrap" || total === 0) return;
    // Missed words come back tomorrow as a rescue round on /learn - this is
    // what the first-run explainer promises. Vocab and glyph items only:
    // they map cleanly onto match pairs.
    const missed = drillResults
      .filter((r) => !r.firstTryCorrect)
      .map((r) => r.question.itemKey)
      .filter((k) => k.startsWith("word:") || k.startsWith("kanji:"));
    if (missed.length) {
      addRescueItems(lang, missed.map((itemKey) => ({ unitId, itemKey })), owner);
    }
    // Showing up counts, pass or fail - a failed lesson must not also cost
    // the learner their streak.
    recordPathActivity(lang, owner);
    setStreak(getPathStreak(lang, owner));
  }, [phase, passed, total, drillResults, lang, unitId]);

  useEffect(() => {
    if (phase !== "wrap" || !passed || !content) return;
    markUnitComplete(content.id, owner);
    // First time this stage is finished: name the goal it moves them toward.
    if (!alreadyDone) {
      const found = findUnitFor(content.id);
      if (found && found.stage.units.every((u) => isUnitComplete(u.id, owner))) {
        const goal = getProfile(lang, owner)?.goal;
        const phrase = (goal && GOAL_PHRASES[lang][goal]) || `real ${LANG_NAME[lang]}`;
        setStageGoalLine(`Stage complete - one big step toward ${phrase}.`);
      }
    }
    // The unit's words become "met" everywhere: flip-store exposure, pushed now.
    void recordUnitExposure(content.vocab, lang, unitLevelTag(content.id));
  }, [phase, passed, content, lang]);

  if (!content) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center p-6">
        <div className="text-center">
          <p className="text-gray-600 dark:text-[#d8dee9]">Unknown lesson.</p>
          <Link href="/learn" className="text-indigo-600 dark:text-[#88c0d0] underline text-sm">
            Back to your path
          </Link>
        </div>
      </div>
    );
  }

  const stage = stageLessons(unitId);
  const lessonIdx = stage.findIndex((u) => u.id === unitId);
  const next = nextUnitAfterFor(unitId);
  // Mix-ups this unit completes (both sides now taught) - Japanese path only.
  const watchOuts = lessonLang(unitId) === "ja" ? watchOutsFor(unitId) : [];
  const nextHref = next
    ? next.steps[0]?.kind === "session"
      ? `/learn/lesson/${next.id}`
      : next.steps[0]?.kind === "kana"
        ? `/learn/kana/${next.id}`
        : "/learn"
    : "/learn";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-2xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-1">
          <Link
            href="/learn"
            className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" /> Your path
          </Link>
          <div className="flex items-center gap-3">
            <button
                type="button"
                onClick={toggleFurigana}
                aria-pressed={showFurigana}
                title={showFurigana ? "Hide reading help" : readingAid.showTitle}
                className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium transition-colors ${
                  showFurigana
                    ? "bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]"
                    : "bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1]"
                }`}
              >
                <span lang={lang === "ja" && readingPref === "romaji" ? undefined : readingAid.lang} className={showFurigana ? "" : "line-through"}>{lang === "ja" && readingPref === "romaji" ? "romaji" : readingAid.label}</span>
              </button>
            <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
              Lesson {lessonIdx + 1} / {stage.length}
            </span>
          </div>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
          {content.title}
          {(alreadyDone || (phase === "wrap" && passed)) && (
            <CheckCircleIcon className="h-6 w-6 text-emerald-500 dark:text-[#a3be8c]" title="Completed" />
          )}
        </h1>

        {/* TEACH */}
        {phase === "teach" && (
          <div className="mt-3 space-y-5 mb-10">
            <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
              You&apos;ll be able to: <span className="font-medium">{content.canDo}</span>
            </p>

            {content.image && heroOk && (
              <div>
                <div className="aspect-[3/1] w-full overflow-hidden rounded-xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={content.image.src}
                    alt={content.image.alt}
                    loading="lazy"
                    onError={() => setHeroOk(false)}
                    className="w-full h-full object-cover saturate-[.85] dark:brightness-[.8]"
                  />
                </div>
                {content.image.credit && (
                  <a
                    href={content.image.creditUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 block text-right text-[10px] text-gray-300 dark:text-[#4c566a] hover:text-gray-400 dark:hover:text-[#81a1c1] transition-colors"
                  >
                    {content.image.credit}
                  </a>
                )}
              </div>
            )}

            {/* Section numbers depend on which sections this unit actually has */}
            {/* Grammar cards */}
            {(content.grammar.length > 0 || (content.inlineGrammar?.length ?? 0) > 0) && (
              <section>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1] mb-2">
                  1 · {content.grammar.length > 0 ? "Grammar" : "How it works"}
                  {grammarDetails === null && (
                    <span className="ml-2 normal-case font-normal text-blue-500 dark:text-[#88c0d0]">
                      Loading…
                    </span>
                  )}
                </h2>
                <div className="space-y-3">
                  {allDetails.map((g) => {
                    const cardExamples = examplesFor(g);
                    return (
                    <div
                      key={g.title}
                      className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden"
                    >
                      <div className="px-4 py-3 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center gap-2">
                        <h3 lang={htmlLang(lang)} className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
                          {g.heading ?? nativeTitle(g.title)}
                          {patternAudio(g) && (
                            <AudioButton
                              src={patternAudio(g)!}
                              size="sm"
                              label={`Play ${g.heading ?? nativeTitle(g.title)}`}
                            />
                          )}
                        </h3>
                        {!g.inline && (
                          <span className="flex items-center gap-3 flex-shrink-0">
                            {grammarDeckLine(grammarStatus.get(g.title)) && (
                              <span className="text-[11px] text-gray-400 dark:text-[#81a1c1] whitespace-nowrap">
                                {grammarDeckLine(grammarStatus.get(g.title))}
                              </span>
                            )}
                            <Link
                              href={grammarHref(g.title, lang)}
                              target="_blank"
                              className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                            >
                              Full lesson →
                            </Link>
                          </span>
                        )}
                        {g.inline && g.practice && (
                          <Link
                            href={g.practice.href}
                            className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] flex-shrink-0"
                          >
                            {g.practice.label} →
                          </Link>
                        )}
                      </div>
                      <div className="px-4 py-3 space-y-2.5">
                        {g.short_explanation && (
                          <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
                            {g.short_explanation}
                          </p>
                        )}
                        {g.formation && (
                          <p lang={htmlLang(lang)} className="text-xs rounded-md p-2.5 bg-blue-50 dark:bg-[#5e81ac]/30 text-gray-700 dark:text-[#d8dee9]">
                            {g.formation}
                          </p>
                        )}
                        <ul className="space-y-1.5">
                          {cardExamples.shown.map((ex) => (
                            <li key={ex.jp} className="flex items-start gap-2 text-sm">
                              <div className="min-w-0 flex-1">
                                <LessonSentence
                                  text={ex.jp}
                                  lang={lang}
                                  showReading={showFurigana}
                                  romaji={ex.romaji}
                                  className="text-gray-900 dark:text-[#eceff4]"
                                />
                                <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic">{ex.en}</p>
                              </div>
                              {ex.grammar_audio && (
                                <AudioButton src={ex.grammar_audio} size="sm" label={`Play ${ex.jp}`} />
                              )}
                            </li>
                          ))}
                        </ul>

                        {/* Longer sentences stay one tap away, never on first paint */}
                        {cardExamples.rest.length > 0 && (
                          <details className="group mt-1">
                            <summary className="flex cursor-pointer list-none items-center gap-1 text-xs text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors">
                              <ChevronDownIcon className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                              Longer examples ({cardExamples.rest.length})
                            </summary>
                            <ul className="mt-1.5 space-y-1.5 border-l-2 border-gray-100 dark:border-[#434c5e] pl-3">
                              {cardExamples.rest.map((ex) => (
                            <li key={ex.jp} className="flex items-start gap-2 text-sm">
                              <div className="min-w-0 flex-1">
                                <LessonSentence
                                  text={ex.jp}
                                  lang={lang}
                                  showReading={showFurigana}
                                  romaji={ex.romaji}
                                  className="text-gray-900 dark:text-[#eceff4]"
                                />
                                <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic">{ex.en}</p>
                              </div>
                              {ex.grammar_audio && (
                                <AudioButton src={ex.grammar_audio} size="sm" label={`Play ${ex.jp}`} />
                              )}
                            </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </div>
                    </div>
                    );
                  })}
                  {grammarDetails !== null && grammarDetails.length < content.grammar.length && (
                    <p className="text-xs text-gray-400 dark:text-[#81a1c1] italic">
                      Some grammar cards couldn&apos;t load -{" "}
                      {content.grammar.map((t, i) => (
                        <Link key={t} href={grammarHref(t, lang)} className="underline">
                          {i > 0 ? ", " : ""}
                          {nativeTitle(t)}
                        </Link>
                      ))}
                    </p>
                  )}
                </div>
              </section>
            )}

            {/* Kanji cards (kanji units) */}
            {(content.kanji?.length ?? 0) > 0 && (
              <section>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1] mb-2">
                  {hasGrammarSection ? "2" : "1"} · {LESSON_LANGS[lang].glyphSection} - tap to hear
                </h2>
                {(() => {
                  const tiles = (kk?: KnownKanji | null) => (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {content.kanji!.map((k) => (
                        <button
                          key={k.entry}
                          type="button"
                          onClick={() => playClip(kanjiAudioSrc(k, lang))}
                          className="relative flex flex-col items-center rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] px-2 py-3 hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50/50 dark:hover:bg-[#5e81ac]/20 active:scale-95 transition-all"
                        >
                          {kk !== undefined && <KanjiKnownDot char={k.entry} kk={kk} className="top-1.5 right-1.5" />}
                          <span lang={htmlLang(lang)} className="text-4xl font-bold text-gray-900 dark:text-[#eceff4]">
                            {k.entry}
                          </span>
                          <span lang={htmlLang(lang)} className="mt-0.5 text-[11px] text-orange-700 dark:text-[#d08770]">
                            {k.reading}
                          </span>
                          <span lang={htmlLang(lang)} className="text-xs text-gray-600 dark:text-[#d8dee9]">
                            {k.exampleWord}（{k.exampleReading}）
                          </span>
                          <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{k.meaning}</span>
                        </button>
                      ))}
                    </div>
                  );
                  return LESSON_LANGS[lang].kanjiPlane ? <WithKanjiPlane>{(kk) => tiles(kk)}</WithKanjiPlane> : tiles();
                })()}
                {LESSON_LANGS[lang].drawingHref && (
                  <p className="mt-2 text-[11px] text-gray-400 dark:text-[#81a1c1]">
                    Stroke practice: try these in the{" "}
                    <Link
                      href={LESSON_LANGS[lang].drawingHref!}
                      className="underline hover:text-indigo-600 dark:hover:text-[#88c0d0]"
                    >
                      drawing canvas
                    </Link>
                    .
                  </p>
                )}
              </section>
            )}

            {/* Vocab cards */}
            {content.vocab.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1] mb-2">
                {vocabSectionNo} · New words - tap to hear
                {vocabStates.counts.known > 0 && (
                  <span className="normal-case tracking-normal font-normal">
                    {" "}· {vocabStates.counts.known} you already know
                  </span>
                )}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {content.vocab.map((v) => (
                  <button
                    key={v.word}
                    type="button"
                    onClick={() => playVocab(v.word, lang)}
                    className={`relative flex flex-col items-center rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] px-2 py-3 hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50/50 dark:hover:bg-[#5e81ac]/20 active:scale-95 transition-all ${
                      vocabStates.get(v.word)?.tier === "known" ? "opacity-60 hover:opacity-100" : ""
                    }`}
                  >
                    <WordStateDot
                      word={v.word}
                      lang={lang}
                      state={vocabStates.get(v.word)}
                      className="absolute top-1.5 right-1.5"
                    />
                    {v.emoji && <span className="text-xl mb-0.5">{v.emoji}</span>}
                    <LessonWord word={v.word} lang={lang} className="text-xl font-medium text-gray-900 dark:text-[#eceff4]" />
                    <LessonWordReading v={v} lang={lang} />
                    <span className="text-xs text-gray-600 dark:text-[#d8dee9]">{v.meaning}</span>
                  </button>
                ))}
              </div>
            </section>
            )}

            <button
              type="button"
              onClick={startPractice}
              disabled={building}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-600 dark:bg-[#5e81ac] px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors disabled:opacity-60"
            >
              <BookOpenIcon className="h-5 w-5" />
              {building ? "Preparing…" : `Start practice (${Math.round(passRatioFor(unitId) * 100)}% to pass)`}
            </button>
          </div>
        )}

        {/* MATCH warm-up */}
        {phase === "match" && (
          <div className="mt-4 mb-10">
            <MatchRound
              key={matchBoard}
              pairs={matchPairs}
              lang={lang}
              boardLabel={
                matchBoards.length > 1
                  ? `Warm-up ${matchBoard + 1} / ${matchBoards.length}`
                  : "Warm-up"
              }
              instructions="Match each word to its meaning."
              sfxEnabled
              sessionXP={xp}
              showReading={showFurigana}
              onPairAnswered={(_key, _firstTry, xpDelta) => setXp((x) => x + xpDelta)}
              onComplete={onMatchComplete}
              onExit={() => setPhase("teach")}
            />
          </div>
        )}

        {/* DRILL */}
        {phase === "drill" && questions && (
          <div className="mt-4 mb-10">
            <QuizEngine
              questions={questions}
              sfxEnabled
              autoAdvance
              exam={content.exam}
              showFurigana={showFurigana}
              onAnswer={(q, correct, firstTry) =>
                logLessonAnswer(q.itemKey, correct, { lang, firstTry, level: unitLevelTag(unitId) })
              }
              onComplete={onDrillComplete}
              onExit={() => setPhase("teach")}
            />
          </div>
        )}

        {/* SCRAMBLE */}
        {phase === "scramble" && (
          <div className="mt-4 mb-10">
            <LessonScramble
              items={content.scramble}
              sfxEnabled
              lang={lang}
              showFurigana={showFurigana}
              onComplete={onScrambleComplete}
            />
          </div>
        )}

        {/* WRAP */}
        {phase === "wrap" && (
          <div className="mt-4 mb-10 space-y-4">
            <div
              className={`rounded-xl border p-6 text-center ${
                passed
                  ? "border-emerald-200 dark:border-[#a3be8c]/40 bg-emerald-50 dark:bg-[#a3be8c]/30"
                  : "border-amber-200 dark:border-[#ebcb8b]/40 bg-amber-50 dark:bg-[#ebcb8b]/30"
              }`}
            >
              <p className="text-4xl mb-1">{passed ? "🌸" : "💪"}</p>
              <p className="font-semibold text-gray-900 dark:text-[#eceff4]">
                {correct} / {total} first try {passed ? "- lesson complete!" : "- almost there"}
              </p>
              {passed ? (
                <p className="text-sm text-gray-600 dark:text-[#d8dee9] mt-1">
                  {content.vocab.length > 0
                    ? `${content.vocab.length} words added to your knowledge - they'll light up across Hanabira.`
                    : `${content.kanji?.length ?? 0} ${LESSON_LANGS[lang].kanjiPlane ? "kanji" : "letters"} learned - you'll spot them everywhere now.`}
                </p>
              ) : (
                <p className="text-sm text-gray-600 dark:text-[#d8dee9] mt-1">
                  You need {Math.ceil(total * passRatioFor(unitId))} correct. Review the words
                  above and try again.
                </p>
              )}
              {streak && streak.days > 0 && (
                <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-[#a3be8c]">
                  {streak.days === 1
                    ? "Day 1 - come back tomorrow to make it two."
                    : `Day ${streak.days} in a row.`}
                </p>
              )}
              {stageGoalLine && (
                <p className="mt-1 text-sm font-medium text-gray-700 dark:text-[#d8dee9]">
                  {stageGoalLine}
                </p>
              )}
              <div className="mt-4 flex flex-col sm:flex-row gap-2 justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setDrillResults([]);
                    setScrambleResults([]);
                    setQuestions(null);
                    setXp(0);
                    setPhase("teach");
                  }}
                  className="rounded-lg border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] px-4 py-2 text-sm font-medium text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                >
                  {passed ? "Practice again" : "Retry lesson"}
                </button>
                {passed && (
                  <Link
                    href={nextHref}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 dark:bg-[#5e81ac] px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
                  >
                    {next ? `Next: ${next.title}` : "Back to your path"}
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                )}
              </div>
              {passed && watchOuts.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-gray-500 dark:text-[#81a1c1]">
                  <span>Now you know both - watch out:</span>
                  {watchOuts.map((w) => (
                    <Link
                      key={w.slug}
                      href={`/japanese/mix-ups/${w.slug}`}
                      lang="ja"
                      className="inline-flex items-center px-2 py-0.5 rounded-md border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] text-sm text-gray-800 dark:text-[#eceff4] hover:border-indigo-300 dark:hover:border-[#5e81ac] transition-colors"
                    >
                      {w.title}
                    </Link>
                  ))}
                </div>
              )}
              {passed && next && getLessonContent(next.id)?.canDo && (
                <p className="mt-3 text-xs text-gray-500 dark:text-[#81a1c1]">
                  Up next: {getLessonContent(next.id)!.canDo}
                </p>
              )}
              {/* Stage exams: the pass is worth showing off */}
              {passed && content.exam && (
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="mt-3 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] underline"
                >
                  Share your result
                </button>
              )}
            </div>

            {/* Micro-story - "you can already read this", the first real-text payoff */}
            {passed && content.story && (
              <div className="rounded-xl border border-indigo-100 dark:border-[#5e81ac]/40 bg-white dark:bg-[#3b4252] p-5">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-indigo-500 dark:text-[#88c0d0]">
                  You can already read this
                </p>
                <p className="mt-0.5 text-sm text-gray-500 dark:text-[#81a1c1]">{content.story.title}</p>
                <ul className="mt-3 space-y-3">
                  {content.story.lines.map((line) => (
                    <li key={line.text} className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <LessonSentence
                          text={line.text}
                          lang={lang}
                          showReading={showFurigana}
                          className="text-lg text-gray-900 dark:text-[#eceff4]"
                        />
                        <p className="text-xs text-gray-500 dark:text-[#81a1c1] italic">{line.en}</p>
                      </div>
                      {sentenceClip(line.text, lang) && (
                        <AudioButton src={sentenceClip(line.text, lang)!} size="sm" label={`Play ${line.text}`} />
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {passed && content.vocab.length > 0 && (
              <div className="rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] p-4 flex items-center justify-between gap-3">
                <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
                  {srsState === "added"
                    ? "In your Guided Lessons flashcard deck - review them as they come due."
                    : `Keep these ${content.vocab.length} words fresh with spaced repetition.`}
                </p>
                {srsState === "added" ? (
                  <Link
                    href="/japanese/flashcards"
                    className="flex-shrink-0 text-sm text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                  >
                    Review deck →
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={addToSrs}
                    disabled={srsState === "adding"}
                    className="flex-shrink-0 inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-md shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors disabled:opacity-60"
                  >
                    {srsState === "adding" ? "Adding…" : "Add to flashcards"}
                  </button>
                )}
              </div>
            )}

            {passed && LESSON_LANGS[lang].kanjiPlane && (content.kanji?.length ?? 0) > 0 && (
              <QueueUnitKanji entries={content.kanji!.map((k) => k.entry)} />
            )}

            {/* Word recap with audio */}
            <div className="grid grid-cols-2 gap-2">
              {content.vocab.map((v) => (
                <button
                  key={v.word}
                  type="button"
                  onClick={() => playVocab(v.word, lang)}
                  className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] px-3 py-2 text-left hover:border-indigo-200 dark:hover:border-[#5e81ac] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-base text-gray-900 dark:text-[#eceff4]">
                      <LessonWord word={v.word} lang={lang} />{" "}
                      <span className="text-[11px] text-gray-400 dark:text-[#81a1c1]">{v.kana}</span>
                    </div>
                    <div className="text-xs text-gray-500 dark:text-[#81a1c1] truncate">{v.meaning}</div>
                  </div>
                  <SpeakerWaveIcon className="h-4 w-4 flex-shrink-0 text-gray-300 dark:text-[#4c566a]" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {shareOpen && (
        <ShareCardModal
          cards={[{ type: "quiz", score: correct, total, exam: true, best: false }]}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
