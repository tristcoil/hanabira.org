"use client";

// Placement check - 3 blocks (script → vocab → grammar cloze) run as one
// exam-mode QuizEngine session (no feedback, no re-queues). Block scores map
// to a path level → setProfile + applyLevelSkips, same contract as the
// /start wizard.
// See docs/GUIDED_PATH_PRODUCTION_PLAN.md §3.6.

import AccountBoundary from "@/components/AccountBoundary";
import type { Owner } from "@/lib/path-progress";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeftIcon, SparklesIcon } from "@heroicons/react/24/outline";
import QuizEngine from "@/components/quiz/QuizEngine";
import { QuizQuestion, SessionResult } from "@/components/quiz/types";
import { JA_LESSONS } from "@/content/curriculum/lessons";
import { LANG_NAME } from "@/lib/studyLang";
import type { LessonUnitContent } from "@/content/curriculum/lessons/types";
import { charsThroughUnit, type KanaChar } from "@/content/curriculum/kana-data";
import { getPathLang, isPathLang, setPathLang, type PathLang } from "@/content/curriculum/registry";
import {
  applyLevelSkips,
  getProfile,
  setProfile,
  type PathProfile,
} from "@/lib/path-progress";

const BLOCK_SIZE = 8;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const toChoices = (labels: string[], correct: string, lang: PathLang | "en") => {
  const choices = shuffle(labels).map((label, i) => ({ id: `c${i}`, label, lang }));
  return { choices, correctId: choices.find((c) => c.label === correct)!.id };
};

/** Block 1 - script recognition: kana. */
function scriptBlock(_lang: PathLang): QuizQuestion[] {
  const pool = charsThroughUnit("0.10");
  return shuffle(pool)
    .slice(0, BLOCK_SIZE)
    .map((c: KanaChar, i: number): QuizQuestion => {
      const wrong = shuffle(pool.filter((k) => k.romaji !== c.romaji))
        .slice(0, 3)
        .map((k) => k.romaji);
      const { choices, correctId } = toChoices([c.romaji, ...wrong], c.romaji, "en");
      return {
        id: `k${i}`,
        itemKey: `script:${c.char}`,
        modeLabel: "Kana",
        prompt: { main: c.char, mainLang: "ja" },
        choices,
        correctId,
        feedback: { title: c.char, meaning: c.romaji },
      };
    });
}

/** Sample n items evenly across the curriculum so difficulty ramps. */
function spread<T>(all: T[], n: number): T[] {
  if (all.length === 0) return [];
  const step = Math.max(1, Math.floor(all.length / n));
  return Array.from(
    { length: n },
    (_, i) => all[(i * step + Math.floor(Math.random() * step)) % all.length]
  );
}

/** Block 2 - vocabulary spread across the whole curriculum. */
function vocabBlock(lessons: LessonUnitContent[], lang: PathLang): QuizQuestion[] {
  const all = lessons.flatMap((u) => u.vocab);
  return shuffle(spread(all, BLOCK_SIZE)).map((v, i): QuizQuestion => {
    const wrong = shuffle(all.filter((x) => x.meaning !== v.meaning && x.word !== v.word))
      .slice(0, 3)
      .map((x) => x.meaning);
    const { choices, correctId } = toChoices([v.meaning, ...wrong], v.meaning, "en");
    return {
      id: `v${i}`,
      itemKey: `word:${v.word}`,
      modeLabel: "Vocabulary",
      prompt: { main: v.word, mainLang: lang, sub: v.kana },
      choices,
      correctId,
      feedback: { title: v.word, titleSub: v.kana, meaning: v.meaning },
    };
  });
}

/** Block 3 - grammar cloze spread across the whole curriculum. */
function clozeBlock(lessons: LessonUnitContent[], lang: PathLang): QuizQuestion[] {
  const all = lessons.flatMap((u) => u.cloze);
  return spread(all, BLOCK_SIZE).map((c, i): QuizQuestion => {
    const { choices, correctId } = toChoices([c.answer, ...c.distractors], c.answer, lang);
    return {
      id: `g${i}`,
      itemKey: `cloze:${c.sentence}`,
      modeLabel: "Grammar",
      prompt: { main: c.sentence, mainLang: lang, sub: c.en },
      choices,
      correctId,
      feedback: { title: c.sentence.replace("＿＿＿", c.answer), meaning: c.en },
    };
  });
}

const PATH_LESSONS: Record<PathLang, LessonUnitContent[]> = { ja: JA_LESSONS, };

function buildQuestions(lang: PathLang): QuizQuestion[] {
  const lessons = PATH_LESSONS[lang];
  return [...scriptBlock(lang), ...vocabBlock(lessons, lang), ...clozeBlock(lessons, lang)];
}

const QUESTION_BUILDERS: Record<PathLang, () => QuizQuestion[]> = {
  ja: () => buildQuestions("ja"),
};

/** Questions and minutes, for the intro copy. */
const CHECK_SIZE: Record<PathLang, { questions: number; minutes: number }> = {
  ja: { questions: 24, minutes: 3 },
};

/** The "skip to immersion" tier. */
const TOP_LEVEL: Record<PathLang, PathProfile["level"]> = { ja: 3, };

/** What the first block tests, in the intro copy. */
const SCRIPT_NAME: Record<PathLang, string> = { ja: "kana", };

function placementLevelFor(results: SessionResult[], lang: PathLang): PathProfile["level"] {
  const score = (prefix: string) =>
    results.filter((r) => r.question.itemKey.startsWith(prefix) && r.firstTryCorrect).length;
  const script = score("script:");
  const vocab = score("word:");
  const grammar = score("cloze:");
  if (script < 6) return 0;
  if (vocab < 5) return 1;
  if (grammar < 5) return 2;
  if (TOP_LEVEL[lang] < 3) return 2;
  return vocab >= 7 && grammar >= 7 ? 3 : 2;
}

interface Placed {
  level: PathProfile["level"];
  applySkips: () => void;
}

const levelPlacement = (results: SessionResult[], lang: PathLang): Placed => {
  const level = placementLevelFor(results, lang);
  return { level, applySkips: () => applyLevelSkips(level, lang) };
};

const PLACE: Record<PathLang, (results: SessionResult[]) => Placed> = {
  ja: (r) => levelPlacement(r, "ja"),
};

const LEVEL_COPY: Record<PathLang, Record<number, { title: string; body: string }>> = {
  ja: {
    0: { title: "Start at the very beginning", body: "We'll teach you to read Japanese first - every hiragana and katakana with sound, in about 2 weeks." },
    1: { title: "You can read - time for sentences", body: "Kana looks solid. You'll start with your first words and grammar in Stage 1." },
    2: { title: "Basics in place - straight to N5 mastery", body: "You know the core particles. We'll skip the intro and start you in Stage 2." },
    3: { title: "You're ready for real Japanese", body: "Strong across the board - the immersion player is your front door." },
  },
};

function PlacementInner({ owner }: { owner: Owner }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [lang, setLang] = useState<PathLang>("ja");
  const [phase, setPhase] = useState<"intro" | "quiz" | "result">("intro");
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [level, setLevel] = useState<PathProfile["level"]>(0);

  // ?lang= wins (the /start wizard passes it); otherwise the active path.
  useEffect(() => {
    const q = searchParams.get("lang");
    setLang(isPathLang(q) ? q : getPathLang());
  }, [searchParams]);

  const start = () => {
    setQuestions(QUESTION_BUILDERS[lang]());
    setPhase("quiz");
  };

  const onComplete = (results: SessionResult[]) => {
    const placed = PLACE[lang](results);
    const lvl = placed.level;
    setLevel(lvl);
    const existing = getProfile(lang, owner);
    setProfile(
      { level: lvl, goal: existing?.goal, minutesPerDay: existing?.minutesPerDay ?? 15 },
      lang, owner
    );
    placed.applySkips();
    setPathLang(lang);
    setPhase("result");
  };

  const go = () => {
    if (lang === "ja" && level >= 3) {
      router.push(
        "/text-parser?type=youtube&url=" +
          encodeURIComponent("https://www.youtube.com/watch?v=J7BXhKSqH6o") +
          "&lang=ja"
      );
    } else {
      router.push("/learn");
    }
  };

  const copy = useMemo(() => LEVEL_COPY[lang][level] ?? LEVEL_COPY[lang][0], [lang, level]);
  const languageName = LANG_NAME[lang];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-2xl mx-auto px-4 py-6">
        
        <Link
          href="/start"
          className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" /> Back
        </Link>

        {phase === "intro" && (
          <div className="mt-4 rounded-2xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] p-6">
            <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
              <SparklesIcon className="h-5 w-5 text-indigo-500 dark:text-[#88c0d0]" />
              The {CHECK_SIZE[lang].minutes}-minute {languageName} placement check
            </h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-[#d8dee9]">
              {CHECK_SIZE[lang].questions} quick questions - {SCRIPT_NAME[lang]}, vocabulary,
              then grammar. No feedback until the end, wrong answers just move on.
              We&apos;ll place you at the right point on the path so you never
              re-learn what you know.
            </p>
            <button
              type="button"
              onClick={start}
              className="mt-4 w-full rounded-xl bg-indigo-600 dark:bg-[#5e81ac] px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              Start the check
            </button>
            <p className="mt-3 text-center text-xs text-gray-400 dark:text-[#81a1c1]">
              Testing another language instead?{" "}
              {(Object.keys(LANG_NAME) as PathLang[])
                .filter((l) => l !== lang)
                .map((l, i) => (
                  <span key={l}>
                    {i > 0 && " · "}
                    <button
                      type="button"
                      onClick={() => setLang(l)}
                      className="hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors underline-offset-2 hover:underline"
                    >
                      {LANG_NAME[l]}
                    </button>
                  </span>
                ))}
            </p>
          </div>
        )}

        {phase === "quiz" && questions && (
          <div className="mt-4 mb-10">
            <QuizEngine
              questions={questions}
              sfxEnabled={false}
              autoAdvance={false}
              exam
              onAnswer={() => {}}
              onComplete={onComplete}
              onExit={() => setPhase("intro")}
            />
          </div>
        )}

        {phase === "result" && (
          <div className="mt-4 rounded-2xl border border-emerald-200 dark:border-[#a3be8c]/40 bg-emerald-50 dark:bg-[#a3be8c]/30 p-6 text-center">
            <p className="text-3xl mb-2">🎯</p>
            <h2 className="font-semibold text-gray-900 dark:text-[#eceff4]">{copy.title}</h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">{copy.body}</p>
            <button
              type="button"
              onClick={go}
              className="mt-4 rounded-lg bg-indigo-600 dark:bg-[#5e81ac] px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              {lang === "ja" && level >= 3
                ? "Open the immersion player →"
                : "Start your path →"}
            </button>
            {/* Self-report is not evidence: the head start is where the learner
                declares what they already know, on their own terms. */}
            {lang === "ja" && level >= 3 && (
              <p className="mt-3 text-xs">
                <Link
                  href="/user-dashboard?tab=words#head-start"
                  className="text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                >
                  Tell Hanabira what you already know
                </Link>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function PlacementPage() {
  return (
    <Suspense fallback={null}>
      <AccountBoundary>{(owner) => <PlacementInner owner={owner} />}</AccountBoundary>
    </Suspense>
  );
}
