"use client";

import { useMemo, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  SpeakerWaveIcon,
  CheckCircleIcon,
  ArrowRightIcon,
  ArrowLeftIcon,
  AcademicCapIcon,
} from "@heroicons/react/24/outline";
import {
  getKanaUnit,
  charsThroughUnit,
  kanaAudioSrc,
  KANA_UNITS,
  type KanaChar,
} from "@/content/curriculum/kana-data";
import { markUnitComplete, isUnitComplete } from "@/lib/path-progress";
import { nextUnitAfter } from "@/content/curriculum/ja";

const QUIZ_LENGTH = 10;
const PASS_RATIO = 0.8;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

interface Question {
  prompt: KanaChar;
  options: string[]; // romaji choices
}

function buildQuiz(pool: KanaChar[]): Question[] {
  const questions = shuffle(pool).slice(0, QUIZ_LENGTH);
  return questions.map((prompt) => {
    const wrong = shuffle(pool.filter((c) => c.romaji !== prompt.romaji))
      .slice(0, 3)
      .map((c) => c.romaji);
    return { prompt, options: shuffle([prompt.romaji, ...wrong]) };
  });
}

function playKana(char: string) {
  try {
    new Audio(kanaAudioSrc(char)).play().catch(() => {});
  } catch {}
}

export default function KanaUnitPage() {
  const params = useParams<{ unit: string }>();
  const unitId = decodeURIComponent(params.unit ?? "");
  const unit = getKanaUnit(unitId);

  // Review unit (empty chars) quizzes everything learned so far
  const quizPool = useMemo(
    () => (unit && unit.chars.length > 0 ? unit.chars : charsThroughUnit(unitId)),
    [unit, unitId]
  );

  const [quiz, setQuiz] = useState<Question[] | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [alreadyDone] = useState(() => isUnitComplete(unitId));

  const startQuiz = useCallback(() => {
    setQuiz(buildQuiz(quizPool));
    setQIndex(0);
    setScore(0);
    setPicked(null);
    setFinished(false);
  }, [quizPool]);

  if (!unit) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-[#2e3440] flex items-center justify-center p-6">
        <div className="text-center">
          <p className="text-gray-600 dark:text-[#d8dee9]">Unknown kana unit.</p>
          <Link href="/learn" className="text-indigo-600 dark:text-[#88c0d0] underline text-sm">
            Back to your path
          </Link>
        </div>
      </div>
    );
  }

  const unitIdx = KANA_UNITS.findIndex((u) => u.id === unitId);
  const passed = finished && quiz !== null && score / quiz.length >= PASS_RATIO;
  const next = nextUnitAfter(unitId);

  const answer = (romaji: string) => {
    if (picked !== null || !quiz) return;
    setPicked(romaji);
    const correct = romaji === quiz[qIndex].prompt.romaji;
    if (correct) setScore((s) => s + 1);
    playKana(quiz[qIndex].prompt.char);
    setTimeout(() => {
      if (qIndex + 1 >= quiz.length) {
        setFinished(true);
        const finalScore = correct ? score + 1 : score;
        if (finalScore / quiz.length >= PASS_RATIO) markUnitComplete(unitId);
      } else {
        setQIndex((i) => i + 1);
        setPicked(null);
      }
    }, 700);
  };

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
          <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
            Kana {unitIdx + 1} / {KANA_UNITS.length}
          </span>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
          {unit.title}
          {(alreadyDone || passed) && (
            <CheckCircleIcon className="h-6 w-6 text-emerald-500 dark:text-[#a3be8c]" title="Completed" />
          )}
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">{unit.intro}</p>

        {/* LEARN - character grid */}
        {unit.chars.length > 0 && (
          <section className="mt-5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1] mb-2">
              1 · Learn - tap to hear
            </h2>
            <div className="grid grid-cols-5 gap-2">
              {unit.chars.map((c) => (
                <button
                  key={c.char}
                  type="button"
                  onClick={() => playKana(c.char)}
                  className="flex flex-col items-center justify-center rounded-lg border border-indigo-100 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] py-2.5 hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30 hover:border-indigo-300 dark:hover:border-[#5e81ac] active:scale-95 transition-all"
                >
                  <span className="text-2xl text-gray-900 dark:text-[#eceff4]">{c.char}</span>
                  <span className="text-[10px] text-gray-400 dark:text-[#81a1c1]">{c.romaji}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* PRACTICE - quiz */}
        <section className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1] mb-2">
            {unit.chars.length > 0 ? "2" : "1"} · Practice - quiz
          </h2>

          {!quiz && (
            <button
              type="button"
              onClick={startQuiz}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-indigo-600 dark:bg-[#5e81ac] px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
            >
              <AcademicCapIcon className="h-5 w-5" />
              Start the quiz ({QUIZ_LENGTH} questions, {Math.round(PASS_RATIO * 100)}% to pass)
            </button>
          )}

          {quiz && !finished && (
            <div className="rounded-xl border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] p-5">
              <div className="flex items-center justify-between text-xs text-gray-400 dark:text-[#81a1c1] mb-4">
                <span>
                  Question {qIndex + 1} / {quiz.length}
                </span>
                <span>Score {score}</span>
              </div>
              <div className="text-center text-6xl mb-5 text-gray-900 dark:text-[#eceff4]">{quiz[qIndex].prompt.char}</div>
              <div className="grid grid-cols-2 gap-2">
                {quiz[qIndex].options.map((opt) => {
                  const isCorrect = opt === quiz[qIndex].prompt.romaji;
                  const state =
                    picked === null
                      ? "bg-white dark:bg-[#434c5e] border-gray-200 dark:border-[#4c566a] dark:text-[#eceff4] hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:bg-indigo-50 dark:hover:bg-[#5e81ac]/30"
                      : isCorrect
                        ? "bg-emerald-50 dark:bg-[#a3be8c]/30 border-emerald-400 dark:border-[#a3be8c] text-emerald-700 dark:text-[#a3be8c]"
                        : picked === opt
                          ? "bg-rose-50 dark:bg-[#bf616a]/20 border-rose-300 dark:border-[#bf616a] text-rose-600 dark:text-[#bf616a]"
                          : "bg-white dark:bg-[#3b4252] border-gray-100 dark:border-[#4c566a] text-gray-300 dark:text-[#4c566a]";
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => answer(opt)}
                      className={`rounded-lg border px-4 py-3 text-lg font-medium transition-colors ${state}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {quiz && finished && (
            <div
              className={`rounded-xl border p-5 text-center ${
                passed
                  ? "border-emerald-200 dark:border-[#a3be8c]/40 bg-emerald-50 dark:bg-[#a3be8c]/30"
                  : "border-amber-200 dark:border-[#ebcb8b]/40 bg-amber-50 dark:bg-[#ebcb8b]/30"
              }`}
            >
              <p className="text-3xl mb-1">{passed ? "🎉" : "💪"}</p>
              <p className="font-semibold text-gray-900 dark:text-[#eceff4]">
                {score} / {quiz.length} {passed ? "- unit complete!" : "- almost there"}
              </p>
              {!passed && (
                <p className="text-sm text-gray-600 dark:text-[#d8dee9] mt-1">
                  You need {Math.ceil(quiz.length * PASS_RATIO)} correct. Review the characters above and retry.
                </p>
              )}
              <div className="mt-4 flex flex-col sm:flex-row gap-2 justify-center">
                <button
                  type="button"
                  onClick={startQuiz}
                  className="rounded-lg border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] px-4 py-2 text-sm font-medium text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                >
                  Retry quiz
                </button>
                {passed &&
                  (next ? (
                    <Link
                      href={
                        next.steps[0]?.kind === "kana"
                          ? `/learn/kana/${next.id}`
                          : "/learn"
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 dark:bg-[#5e81ac] px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
                    >
                      Next: {next.title} <ArrowRightIcon className="h-4 w-4" />
                    </Link>
                  ) : (
                    <Link
                      href="/learn"
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 dark:bg-[#5e81ac] px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors"
                    >
                      Back to your path <ArrowRightIcon className="h-4 w-4" />
                    </Link>
                  ))}
              </div>
            </div>
          )}
        </section>

        {/* APPLY - real words */}
        <section className="mt-6 mb-10">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1] mb-2">
            {unit.chars.length > 0 ? "3" : "2"} · Apply - real words you can now read
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {unit.applyWords.map((w) => (
              <button
                key={w.word}
                type="button"
                onClick={() => {
                  try {
                    new Audio(`/d-api/v1/audio/v_${encodeURIComponent(w.word)}.mp3`)
                      .play()
                      .catch(() => {});
                  } catch {}
                }}
                className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-[#4c566a] bg-white dark:bg-[#3b4252] px-3 py-2.5 text-left hover:border-indigo-200 dark:hover:border-[#5e81ac] hover:bg-indigo-50/50 dark:hover:bg-[#5e81ac]/20 transition-colors"
              >
                <div>
                  <div className="text-lg text-gray-900 dark:text-[#eceff4]">{w.word}</div>
                  <div className="text-[11px] text-gray-400 dark:text-[#81a1c1]">
                    {w.romaji} · {w.meaning}
                  </div>
                </div>
                <SpeakerWaveIcon className="h-4 w-4 text-gray-300 dark:text-[#4c566a]" />
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-gray-400 dark:text-[#81a1c1]">
            Stroke practice: try these in the{" "}
            <Link href="/japanese/drawing" className="underline hover:text-indigo-600 dark:hover:text-[#88c0d0]">
              drawing canvas
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
