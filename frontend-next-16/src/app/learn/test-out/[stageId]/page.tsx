"use client";

// Stage test-out - prove a stage in one exam-mode session and skip it whole.
// s0 = kana recognition; s1/s2/s4 = vocab + cloze sampled from the stage's
// lesson content. Pass ≥80% → every unit in the stage is marked complete.

import AccountBoundary from "@/components/AccountBoundary";
import type { Owner } from "@/lib/path-progress";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeftIcon, KeyIcon } from "@heroicons/react/24/outline";
import QuizEngine from "@/components/quiz/QuizEngine";
import { QuizQuestion, SessionResult } from "@/components/quiz/types";
import { CURRICULUM, langOfUnit, type PathLang } from "@/content/curriculum/registry";
import { lessonsOfStage, unitLevelTag } from "@/content/curriculum/lessons";
import { logLessonAnswer, recordUnitExposure } from "@/features/lesson-engine/exposure";
import { charsThroughUnit } from "@/content/curriculum/kana-data";
import { markUnitComplete } from "@/lib/path-progress";
import type { LessonUnitContent } from "@/content/curriculum/lessons/types";

const PASS_RATIO = 0.8;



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

function buildStageQuestions(stageId: string): QuizQuestion[] {
  if (stageId === "s0") {
    const pool = charsThroughUnit("0.10");
    return shuffle(pool)
      .slice(0, 12)
      .map((c, i) => {
        const wrong = shuffle(pool.filter((k) => k.romaji !== c.romaji))
          .slice(0, 3)
          .map((k) => k.romaji);
        const { choices, correctId } = toChoices([c.romaji, ...wrong], c.romaji, "en");
        return {
          id: `k${i}`,
          itemKey: `kana:${c.char}`,
          modeLabel: "Kana",
          prompt: { main: c.char, mainLang: "ja" as const },
          choices,
          correctId,
          feedback: { title: c.char, meaning: c.romaji },
        };
      });
  }
  const lessons: LessonUnitContent[] = lessonsOfStage(stageId);
  const tl: PathLang = langOfUnit(lessons[0]?.id ?? "");
  const vocabAll = lessons.flatMap((u) => u.vocab);
  const clozeAll = lessons.flatMap((u) => u.cloze);
  const kanjiAll = lessons.flatMap((u) => u.kanji ?? []);
  // Kanji stages: entry → reading recognition, kana-style.
  const kanjiQs = shuffle(kanjiAll)
    .slice(0, vocabAll.length >= 8 ? 0 : 12)
    .map((k, i): QuizQuestion => {
      const wrong = shuffle(kanjiAll.filter((x) => x.reading !== k.reading))
        .slice(0, 3)
        .map((x) => x.reading);
      const { choices, correctId } = toChoices([k.reading, ...wrong], k.reading, "en");
      return {
        id: `h${i}`,
        itemKey: `kanji:${k.entry}`,
        modeLabel: "Reading",
        prompt: { main: k.entry, mainLang: tl },
        choices,
        correctId,
        feedback: { title: k.entry, meaning: k.reading },
      };
    });
  const vocabQs = shuffle(vocabAll)
    .slice(0, 8)
    .map((v, i): QuizQuestion => {
      const wrong = shuffle(
        vocabAll.filter((x) => x.meaning !== v.meaning && x.word !== v.word)
      )
        .slice(0, 3)
        .map((x) => x.meaning);
      const { choices, correctId } = toChoices([v.meaning, ...wrong], v.meaning, "en");
      return {
        id: `v${i}`,
        itemKey: `word:${v.word}`,
        modeLabel: "Vocabulary",
        prompt: { main: v.word, mainLang: tl, sub: v.kana },
        choices,
        correctId,
        feedback: { title: v.word, titleSub: v.kana, meaning: v.meaning },
      };
    });
  const clozeQs = shuffle(clozeAll)
    .slice(0, 8)
    .map((c, i): QuizQuestion => {
      const { choices, correctId } = toChoices([c.answer, ...c.distractors], c.answer, tl);
      return {
        id: `g${i}`,
        itemKey: `cloze:${c.sentence}`,
        modeLabel: "Grammar",
        prompt: { main: c.sentence, mainLang: tl, sub: c.en },
        choices,
        correctId,
        feedback: { title: c.sentence.replace("＿＿＿", c.answer), meaning: c.en },
      };
    });
  return [...kanjiQs, ...vocabQs, ...clozeQs];
}

export default function TestOutPage() {
  return <AccountBoundary>{(owner) => <TestOutPageBody owner={owner} />}</AccountBoundary>;
}
function TestOutPageBody({ owner }: { owner: Owner }) {
  const params = useParams<{ stageId: string }>();
  const stageId = params.stageId ?? "";
  const router = useRouter();
  const stage = Object.values(CURRICULUM).flat().find((s) => s.id === stageId);
  const supported = stageId === "s0" || lessonsOfStage(stageId).length > 0;

  const [phase, setPhase] = useState<"intro" | "quiz" | "result">("intro");
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [passed, setPassed] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  // Words of the stage recorded as met on a pass (0 for kana and sound stages).
  const [metWords, setMetWords] = useState(0);
  const stageLang: PathLang | null = useMemo(() => {
    const first = lessonsOfStage(stageId)[0];
    return first ? langOfUnit(first.id) : stageId === "s0" ? "ja" : null;
  }, [stageId]);

  const start = () => {
    setQuestions(buildStageQuestions(stageId));
    setPhase("quiz");
  };

  const onComplete = (results: SessionResult[]) => {
    const correct = results.filter((r) => r.firstTryCorrect).length;
    const ok = results.length > 0 && correct / results.length >= PASS_RATIO;
    setScore({ correct, total: results.length });
    setPassed(ok);
    if (ok && stage) {
      for (const u of stage.units) markUnitComplete(u.id, owner);
      // A pass counts like passing every lesson of the stage: its words are
      // met (flip exposure), never declared known - the exam samples them.
      const lessons = lessonsOfStage(stageId);
      const vocab = lessons.flatMap((u) => u.vocab.map((v) => ({ ...v, level: unitLevelTag(u.id) })));
      if (vocab.length && stageLang) {
        void recordUnitExposure(vocab, stageLang);
        setMetWords(new Set(vocab.map((v) => v.word)).size);
      }
    }
    setPhase("result");
  };

  const needed = useMemo(
    () => (questions ? Math.ceil(questions.length * PASS_RATIO) : 0),
    [questions]
  );

  if (!stage || !supported) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center p-6">
        <div className="text-center">
          <p className="text-gray-600 dark:text-[#d8dee9]">This stage has no test-out.</p>
          <Link href={stage?.id.startsWith("cs") ? "/learn?lang=zh" : "/learn"} className="text-indigo-600 dark:text-[#88c0d0] underline text-sm">
            Back to your path
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440]">
      <div className="max-w-2xl mx-auto px-4 py-6">
        <Link
          href={stage?.id.startsWith("cs") ? "/learn?lang=zh" : "/learn"}
          className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" /> Your path
        </Link>

        {phase === "intro" && (
          <div className="mt-4 rounded-2xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] p-6">
            <h1 className="text-xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
              <KeyIcon className="h-5 w-5 text-indigo-500 dark:text-[#88c0d0]" />
              Test out of {stage.title}
            </h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-[#d8dee9]">
              One exam - no feedback until the end. Score{" "}
              {Math.round(PASS_RATIO * 100)}% or better and the whole stage is
              marked complete.
            </p>
            <button
              type="button"
              onClick={start}
              className="mt-4 w-full rounded-xl bg-indigo-600 dark:bg-[#5e81ac] px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              Start the test
            </button>
          </div>
        )}

        {phase === "quiz" && questions && (
          <div className="mt-4 mb-10">
            <QuizEngine
              questions={questions}
              sfxEnabled={false}
              autoAdvance={false}
              exam
              onAnswer={(q, correct, firstTry) => {
                if (stageLang) logLessonAnswer(q.itemKey, correct, { lang: stageLang, firstTry });
              }}
              onComplete={onComplete}
              onExit={() => setPhase("intro")}
            />
          </div>
        )}

        {phase === "result" && (
          <div
            className={`mt-4 rounded-2xl border p-6 text-center ${
              passed
                ? "border-emerald-200 dark:border-[#a3be8c]/40 bg-emerald-50 dark:bg-[#a3be8c]/30"
                : "border-amber-200 dark:border-[#ebcb8b]/40 bg-amber-50 dark:bg-[#ebcb8b]/30"
            }`}
          >
            <p className="text-3xl mb-2">{passed ? "🗝️" : "💪"}</p>
            <p className="font-semibold text-gray-900 dark:text-[#eceff4]">
              {score.correct} / {score.total}{" "}
              {passed ? "- stage complete!" : "- not this time"}
            </p>
            <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
              {passed
                ? "Everything in this stage is marked done. On to the next one."
                : `You need ${needed} correct. The lessons will get you there fast.`}
            </p>
            {passed && metWords > 0 && (
              <p className="mt-1 text-xs text-gray-500 dark:text-[#81a1c1]">
                {metWords} words from this stage now show as met across Hanabira.
              </p>
            )}
            <button
              type="button"
              onClick={() => router.push("/learn")}
              className="mt-4 rounded-lg bg-indigo-600 dark:bg-[#5e81ac] px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              Back to your path →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
