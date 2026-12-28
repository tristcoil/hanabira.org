"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckIcon,
  XMarkIcon,
  BoltIcon,
  LightBulbIcon,
  ArrowRightIcon,
  ArrowTopRightOnSquareIcon,
  SpeakerWaveIcon,
  ClockIcon,
  ShareIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/solid";
import AudioButton from "@/components/flashcards/AudioButton";
import { playAudio } from "@/components/flashcards/useReviewSession";
import KanjiStrokeAnimation from "@/components/KanjiStrokeAnimation";
import KanjiRadicals from "@/components/KanjiRadicals";
import { sfx } from "./sfx";
import { Furi } from "./Furi";
import StrokePick from "./StrokePick";
import TypedAnswer from "./TypedAnswer";
import { SLIP_MESSAGE, kanaSlip, toHira } from "./kanaSlip";
import Tell from "@/components/mixups/Tell";
import { QuizQuestion, SessionResult, type QuizLang, type SessionEndInfo } from "./types";
import { htmlLang } from "@/lib/studyLang";

/** The lang attribute for a quiz string (none for English). */
const langAttr = (l?: QuizLang) => (!l || l === "en" ? undefined : htmlLang(l));
// The hint label is in the prompt's language.
export const HINT_LABEL: Record<QuizLang, string> = { ja: "ヒント", en: "Hint" };
export const CHAR_LINKS_LABEL: Record<QuizLang, string> = { ja: "漢字", en: "漢字" };

import { useKnownKanji } from "@/features/coverage/useKnownKanji";

/** Stroke picks are right on any of the telling strokes; choices on the one id. */
/** pickedId of a wrong typed answer - never a real choice id. */
const TYPED_WRONG = "__typed";

const isRight = (q: QuizQuestion, choiceId: string) =>
  q.strokePick ? q.strokePick.correct.includes(Number(choiceId.slice(1))) : choiceId === q.correctId;

interface QuizEngineProps {
  questions: QuizQuestion[];
  sfxEnabled: boolean;
  autoAdvance: boolean;
  /**
   * Exam mode (模試): no feedback, hints, sounds or re-queues - answers
   * advance immediately and correctness is only revealed on the results
   * screen. Pair with `timeLimitSec` for a countdown; on timeout the
   * remaining questions count as wrong.
   */
  exam?: boolean;
  timeLimitSec?: number;
  /** Show pre-generated readings above kanji (guided lessons). Default on. */
  showFurigana?: boolean;
  /** Fired once per answered question (including re-queued copies).
   *  `pickedId` is the choice the learner chose (confusion-pair logging). */
  onAnswer: (
    question: QuizQuestion,
    correct: boolean,
    firstTry: boolean,
    xpDelta: number,
    streak: number,
    pickedId?: string
  ) => void;
  /** Fired when the queue is exhausted. Results cover original questions only. */
  onComplete: (results: SessionResult[], sessionXP: number, info?: SessionEndInfo) => void;
  /**
   * The learner left mid-session. When at least one question was answered the
   * partial results come along, so pages can show them instead of dropping
   * the round (callers that ignore the arguments keep the old behaviour).
   */
  onExit: (results?: SessionResult[], sessionXP?: number) => void;
}

const AUTO_ADVANCE_MS = 1600;
const multiplierFor = (combo: number) => Math.min(5, 1 + Math.floor(combo / 3));
const EXAM_XP_PER_CORRECT = 10;

const fmtTime = (s: number) =>
  `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

const KanjiChips: React.FC<{ chars: string[] }> = ({ chars }) => {
  // Portal-wide kanji knowledge - tints the post-answer kanji links.
  const knownKanji = useKnownKanji();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chars.map((ch, i) => {
        const known = knownKanji?.known.has(ch) ?? false;
        const learning = !known && (knownKanji?.learning.has(ch) ?? false);
        return (
          <Link
            key={`${ch}-${i}`}
            href={`/kanji/${encodeURIComponent(ch)}`}
            target="_blank"
            rel="noopener noreferrer"
            lang="ja"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-sm font-medium border transition-colors ${
              known
                ? "bg-green-50 dark:bg-[#a3be8c]/20 text-green-700 dark:text-[#a3be8c] border-green-200 dark:border-[#a3be8c]/40 hover:bg-green-100 dark:hover:bg-[#a3be8c]/30"
                : learning
                  ? "bg-yellow-50 dark:bg-[#ebcb8b]/15 text-yellow-800 dark:text-[#ebcb8b] border-yellow-200 dark:border-[#ebcb8b]/40 hover:bg-yellow-100 dark:hover:bg-[#ebcb8b]/25"
                  : "bg-indigo-50 dark:bg-[#5e81ac]/25 text-indigo-700 dark:text-[#88c0d0] border-indigo-100 dark:border-[#5e81ac]/40 hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/40"
            }`}
            title={`Open kanji ${ch}${known ? " · known in SRS" : learning ? " · learning in SRS" : ""}`}
          >
            {ch}
            <ArrowTopRightOnSquareIcon className="w-3 h-3 opacity-70" />
          </Link>
        );
      })}
    </div>
  );
};

const ReadingChips: React.FC<{ label: string; readings: string[]; tint: "orange" | "green" }> = ({
  label,
  readings,
  tint,
}) => {
  if (readings.length === 0) return null;
  const cls =
    tint === "orange"
      ? "bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]"
      : "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-gray-400 dark:text-[#81a1c1]">{label}</span>
      {readings.map((r) => (
        <span key={r} lang="ja" className={`px-2 py-0.5 rounded-md text-xs font-medium ${cls}`}>
          {r}
        </span>
      ))}
    </div>
  );
};

/** Reading after an example word: Japanese 【】, English plain brackets. */
const READING_BRACKETS: Record<QuizLang, [string, string]> = { ja: ["【", "】"], en: ["(", ")"] };
const readingBrackets = (lang: QuizLang | undefined, reading: string) => {
  const [open, close] = READING_BRACKETS[lang ?? "ja"];
  return `${open}${reading}${close}`;
};

/** The answer after a wrong typed attempt (the field above shows what was typed), plus the slip if it was close. */
const TypedVerdict: React.FC<{ answer: string; typed: string; accept: string[] }> = ({ answer, typed, accept }) => {
  const slip = typed ? accept.map((a) => kanaSlip(typed, a)).find(Boolean) ?? null : null;
  return (
    <div className="rounded-xl bg-gray-50 dark:bg-[#2e3440] px-4 py-3">
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-xs text-gray-500 dark:text-[#81a1c1]">Answer</span>
        <span lang="ja" className="text-2xl font-semibold text-green-700 dark:text-[#a3be8c]">
          {answer}
        </span>
      </p>
      {slip && <p className="mt-1 text-sm text-amber-700 dark:text-[#ebcb8b]">{SLIP_MESSAGE[slip]}</p>}
    </div>
  );
};

/** The phone's fixed bottom nav (MobileBottomNav, lg:hidden) is ~56px + safe area. */
const STICKY_BOTTOM = "bottom-[calc(3.75rem+env(safe-area-inset-bottom))] lg:bottom-4";

const QuizEngine: React.FC<QuizEngineProps> = ({
  questions,
  sfxEnabled,
  autoAdvance,
  exam = false,
  timeLimitSec,
  showFurigana = true,
  onAnswer,
  onComplete,
  onExit,
}) => {
  const [queue, setQueue] = useState<QuizQuestion[]>(questions);
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<"answer" | "feedback">("answer");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [typedValue, setTypedValue] = useState("");
  const [slipWarning, setSlipWarning] = useState<string | null>(null);
  const [hintShown, setHintShown] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [combo, setCombo] = useState(0);
  const [lastGain, setLastGain] = useState(0);
  const [sessionXP, setSessionXP] = useState(0);
  const [timeLeft, setTimeLeft] = useState(timeLimitSec ?? 0);
  const [timeNotice, setTimeNotice] = useState("");
  const [autoAdvancing, setAutoAdvancing] = useState(false);
  const resultsRef = useRef<SessionResult[]>([]);
  // Ref mirror so the auto-advance timer never completes with a stale total.
  const sessionXPRef = useRef(0);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doneRef = useRef(false);
  const slipWarnedRef = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const promptRef = useRef<HTMLDivElement | null>(null);
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const nextRef = useRef<HTMLButtonElement | null>(null);
  const deadlineRef = useRef<number>(0);
  const firstQuestionRef = useRef(true);

  const question = queue[idx];
  const isLast = idx === queue.length - 1;
  const answeredCorrect = !!question && pickedId !== null && isRight(question, pickedId);

  const reducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // After an answer: keyboard focus goes to Next (typed answers keep the
  // field focused so a phone keyboard stays open); a miss brings its lesson
  // into view above the sticky bar.
  useEffect(() => {
    if (phase !== "feedback") return;
    if (!question?.typed) nextRef.current?.focus({ preventScroll: true });
    if (!answeredCorrect) {
      feedbackRef.current?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "nearest" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // A new question: focus its prompt (screen readers hear it) and, if the
  // page scrolled down to a long lesson, bring the question back into view.
  useEffect(() => {
    if (firstQuestionRef.current) {
      firstQuestionRef.current = false;
      return;
    }
    const top = rootRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) rootRef.current?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
    if (!question?.typed) promptRef.current?.focus({ preventScroll: true });
  }, [question?.id, question?.typed]);

  const finish = useCallback(
    (results: SessionResult[], info?: SessionEndInfo) => {
      if (doneRef.current) return;
      doneRef.current = true;
      onComplete(results, sessionXPRef.current, info);
    },
    [onComplete]
  );

  const unansweredAsWrong = useCallback(() => {
    const answered = new Set(resultsRef.current.map((r) => r.question.id));
    return queue.filter((q) => !q.isRequeue && !answered.has(q.id)).map((q) => ({ question: q, firstTryCorrect: false }));
  }, [queue]);

  // Exam clock from a fixed deadline: background tabs throttle intervals,
  // so counting ticks would let time stand still while the tab is hidden.
  useEffect(() => {
    if (!exam || !timeLimitSec) return;
    deadlineRef.current = Date.now() + timeLimitSec * 1000;
    const tick = () => setTimeLeft(Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000)));
    const t = setInterval(tick, 500);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [exam, timeLimitSec]);

  useEffect(() => {
    if (!exam || !timeLimitSec) return;
    if (timeLeft === 60) setTimeNotice("One minute left");
    else if (timeLeft === 30) setTimeNotice("30 seconds left");
    if (timeLeft > 0) return;
    finish([...resultsRef.current, ...unansweredAsWrong()], { timedOut: true });
  }, [timeLeft, exam, timeLimitSec, finish, unansweredAsWrong]);

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    },
    []
  );

  // Listening questions: play the prompt audio when the question appears.
  const promptAudio = question?.prompt.audioSrc;
  useEffect(() => {
    if (promptAudio) playAudio(promptAudio);
  }, [promptAudio, question?.id]);

  const playSfx = useCallback(
    (k: keyof typeof sfx) => {
      if (sfxEnabled) sfx[k]();
    },
    [sfxEnabled]
  );

  const next = useCallback(() => {
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = null;
    }
    setAutoAdvancing(false);
    if (isLast) {
      playSfx("complete");
      finish(resultsRef.current);
      return;
    }
    setIdx((i) => i + 1);
    setPhase("answer");
    setPickedId(null);
    setTypedValue("");
    setSlipWarning(null);
    slipWarnedRef.current = false;
    setHintShown(false);
    setDetailOpen(false);
    setMoreOpen(false);
  }, [isLast, finish, playSfx]);

  const exit = useCallback(() => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current);
    if (exam && resultsRef.current.length > 0) {
      if (!window.confirm("End the exam now? Unanswered questions count as wrong.")) return;
      finish([...resultsRef.current, ...unansweredAsWrong()], { endedEarly: true });
      return;
    }
    if (resultsRef.current.length > 0) onExit(resultsRef.current, sessionXPRef.current);
    else onExit();
  }, [exam, finish, unansweredAsWrong, onExit]);

  const answer = useCallback(
    (choiceId: string, typed?: string) => {
      if (phase !== "answer" || !question || doneRef.current) return;
      const correct = isRight(question, choiceId);
      const firstTry = !question.isRequeue;
      const picked = correct
        ? undefined
        : typed !== undefined
          ? typed || "-"
          : question.choices.find((c) => c.id === choiceId)?.label;

      if (exam) {
        // No feedback of any kind - record and move straight on.
        const xpDelta = correct ? EXAM_XP_PER_CORRECT : 0;
        if (correct) {
          sessionXPRef.current += xpDelta;
          setSessionXP((x) => x + xpDelta);
        }
        resultsRef.current = [...resultsRef.current, { question, firstTryCorrect: correct, picked }];
        onAnswer(question, correct, true, xpDelta, 0, choiceId === TYPED_WRONG ? undefined : choiceId);
        if (isLast) {
          finish(resultsRef.current);
        } else {
          setIdx((i) => i + 1);
        }
        return;
      }

      setPickedId(choiceId);
      setPhase("feedback");

      let xpDelta = 0;
      if (correct) {
        xpDelta = 10 * multiplierFor(combo);
        sessionXPRef.current += xpDelta;
        setSessionXP((x) => x + xpDelta);
        setLastGain(xpDelta);
        setCombo((c) => c + 1);
        playSfx("correct");
        if (question.feedback.audioSrc) playAudio(question.feedback.audioSrc);
        if (autoAdvance) {
          setAutoAdvancing(true);
          advanceTimer.current = setTimeout(next, AUTO_ADVANCE_MS);
        }
      } else {
        setCombo(0);
        playSfx("wrong");
        if (typeof navigator !== "undefined") navigator.vibrate?.(40);
        // Re-drill the miss a few questions later (one re-queue per question).
        if (firstTry) {
          setQueue((q) => {
            const pos = Math.min(q.length, idx + 3 + Math.floor(Math.random() * 3));
            const copy = { ...question, id: `${question.id}-r`, isRequeue: true };
            return [...q.slice(0, pos), copy, ...q.slice(pos)];
          });
        }
      }
      if (firstTry) {
        resultsRef.current = [...resultsRef.current, { question, firstTryCorrect: correct, picked }];
      }
      onAnswer(question, correct, firstTry, xpDelta, correct ? combo + 1 : 0, choiceId === TYPED_WRONG ? undefined : choiceId);
    },
    [phase, question, combo, autoAdvance, playSfx, next, onAnswer, idx, exam, isLast, finish]
  );

  const answerTyped = useCallback(
    (value: string) => {
      if (!question?.typed) return;
      const right = question.typed.accept.some((a) => toHira(a) === toHira(value));
      if (!right && !exam && !slipWarnedRef.current) {
        // One free retry for a spelling slip (っ, long vowel, ゛, small kana).
        const slip = question.typed.accept.map((a) => kanaSlip(value, a)).find(Boolean);
        if (slip) {
          slipWarnedRef.current = true;
          setSlipWarning(`${SLIP_MESSAGE[slip]} Try again.`);
          return;
        }
      }
      setSlipWarning(null);
      setTypedValue(value);
      answer(right ? question.correctId : TYPED_WRONG, value);
    },
    [question, answer, exam]
  );

  const giveUp = useCallback(() => {
    setTypedValue("");
    answer(TYPED_WRONG, "");
  }, [answer]);

  const showHint = useCallback(() => {
    setHintShown(true);
    setCombo(0);
  }, []);

  // Keyboard: 1-4 answer, Enter/Space advance. Modifier chords (Ctrl+1 =
  // browser tab), key repeat and focused links/buttons are left alone.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target;
      if (t instanceof HTMLElement && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
      if (phase === "answer") {
        if (question?.typed) return;
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= (question?.choices.length || 0)) {
          e.preventDefault();
          answer(question.choices[n - 1].id);
        }
      } else if (e.key === "Enter" || e.key === " ") {
        if (t instanceof HTMLElement && t.closest("button, a, summary")) return;
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, question, answer, next]);

  // Monotonic: re-queued misses grow queue.length, which used to make the
  // bar jump backwards mid-round.
  const maxPctRef = useRef(0);
  const progressPct = useMemo(() => {
    const raw = Math.round(((idx + (phase === "feedback" ? 1 : 0)) / queue.length) * 100);
    maxPctRef.current = Math.max(maxPctRef.current, raw);
    return maxPctRef.current;
  }, [idx, phase, queue.length]);

  if (!question) return null;
  const mult = multiplierFor(combo);
  const fb = question.feedback;
  // Feedback title / examples are in the study language even when the prompt
  // is English (meaning -> word).
  const feedbackLang: QuizLang | undefined = fb.lang ?? question.prompt.mainLang;
  // Kanji prompts get the big-glyph sizes.
  const isKanjiScript = question.prompt.mainLang === "ja";
  // Sentence-length choices need the room - a hero glyph must not push them off a phone screen.
  const longChoices = !question.glyphChoices && question.choices.some((c) => c.label.length > 10);
  const correctChoice = question.choices.find((c) => c.id === question.correctId);
  const pickedChoice = pickedId ? question.choices.find((c) => c.id === pickedId) : undefined;
  // Correct answers get the short card; the full lesson is one tap away.
  const showFull = !answeredCorrect || moreOpen;
  const hasMore =
    !!fb.example ||
    !!fb.onReadings?.length ||
    !!fb.kunReadings?.length ||
    !!fb.examples?.length ||
    !!fb.kanjiLinks?.length ||
    !!fb.wordWebHref ||
    !!fb.link ||
    !!fb.strokeChar ||
    !!fb.transcript?.length;

  const choiceState = (choiceId: string): "neutral" | "correct" | "wrong" | "dim" => {
    if (phase === "answer") return "neutral";
    if (choiceId === question.correctId) return "correct";
    if (choiceId === pickedId) return "wrong";
    return "dim";
  };

  const choiceClasses: Record<ReturnType<typeof choiceState>, string> = {
    neutral:
      "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-800 dark:text-[#eceff4] [@media(hover:hover)]:hover:border-indigo-300 dark:[@media(hover:hover)]:hover:border-[#5e81ac] [@media(hover:hover)]:hover:bg-indigo-50 dark:[@media(hover:hover)]:hover:bg-[#434c5e] active:bg-indigo-50 dark:active:bg-[#434c5e] cursor-pointer",
    correct:
      "bg-emerald-50 dark:bg-[#a3be8c]/20 border-emerald-400 dark:border-[#a3be8c] text-emerald-800 dark:text-[#a3be8c]",
    wrong:
      "bg-red-50 dark:bg-[#bf616a]/20 border-red-400 dark:border-[#bf616a] text-red-800 dark:text-[#bf616a] qz-shake",
    dim: "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a] text-gray-800 dark:text-[#eceff4] opacity-50",
  };

  return (
    <div ref={rootRef} className="space-y-4 scroll-mt-20">
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          @keyframes qzPop {0%{transform:scale(.94);opacity:0}60%{transform:scale(1.02)}100%{transform:scale(1);opacity:1}}
          .qz-pop{animation:qzPop .28s ease-out}
          @keyframes qzShake {0%,100%{transform:translateX(0)}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
          .qz-shake{animation:qzShake .3s ease-in-out}
          @keyframes qzRise {0%{transform:translateY(0);opacity:1}100%{transform:translateY(-14px);opacity:0}}
          .qz-rise{animation:qzRise .9s ease-out forwards}
        }
        @keyframes qzFill {from{width:0}to{width:100%}}
        .qz-fill{animation:qzFill ${AUTO_ADVANCE_MS}ms linear forwards}
      `}</style>

      {/* Session HUD */}
      <div className="flex items-center gap-2.5 px-3 py-2 bg-white dark:bg-[#3b4252] rounded-xl border border-gray-200 dark:border-[#4c566a]">
        <span className="text-xs font-bold text-gray-700 dark:text-[#d8dee9] flex-shrink-0 tabular-nums">
          {Math.max(1, queue.slice(0, idx + 1).filter((q) => !q.isRequeue).length)}/{questions.length}
        </span>
        <div
          className="flex-1 min-w-[48px] h-1.5 bg-gray-100 dark:bg-[#2e3440] rounded-full overflow-hidden"
          role="progressbar"
          aria-label="Round progress"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full bg-indigo-500 dark:bg-[#88c0d0] rounded-full transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        {queue.length > questions.length && (
          <span
            className="flex-shrink-0 text-xs text-amber-700 dark:text-[#ebcb8b]"
            title="Missed questions come back once later in the round"
          >
            +{queue.length - questions.length} review
          </span>
        )}
        <span className="relative flex items-center gap-1 text-sm font-bold text-gray-900 dark:text-[#eceff4] tabular-nums" title="Session XP">
          <BoltIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
          {sessionXP}
          {phase === "feedback" && answeredCorrect && lastGain > 0 && (
            <span key={idx} className="qz-rise absolute -top-3 right-0 text-[11px] font-semibold text-emerald-600 dark:text-[#a3be8c]" aria-hidden>
              +{lastGain}
            </span>
          )}
        </span>
        {exam ? (
          <span
            className={`flex items-center gap-1 text-sm font-bold tabular-nums ${
              timeLeft <= 30 ? "text-red-600 dark:text-[#bf616a]" : "text-gray-900 dark:text-[#eceff4]"
            }`}
            title="Time remaining"
          >
            <ClockIcon className="w-4 h-4 text-indigo-500 dark:text-[#88c0d0]" />
            {fmtTime(timeLeft)}
            <span className="sr-only" aria-live="assertive">
              {timeNotice}
            </span>
          </span>
        ) : (
          // Combo appears only once it means something (3 in a row = ×2 XP).
          combo >= 3 && (
            <span
              key={combo}
              className="qz-pop inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-yellow-50 dark:bg-[#ebcb8b]/30 text-amber-700 dark:text-[#ebcb8b] tabular-nums"
              title={`${combo} in a row - XP ×${mult}`}
            >
              ×{mult}
            </span>
          )
        )}
        <button
          type="button"
          onClick={exit}
          className="p-2.5 -m-2.5 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          aria-label="End session"
          title="End session"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>
      </div>

      {/* Prompt */}
      <div
        ref={promptRef}
        tabIndex={-1}
        aria-label={`Question ${Math.max(1, queue.slice(0, idx + 1).filter((q) => !q.isRequeue).length)} of ${questions.length}`}
        className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] px-4 py-5 sm:py-8 text-center focus:outline-none"
      >
        <div className="flex items-center justify-center gap-2 mb-3">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-700 dark:text-[#88c0d0]">
            {question.modeLabel}
          </span>
          {question.isRequeue && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-yellow-50 dark:bg-[#ebcb8b]/30 text-amber-700 dark:text-[#ebcb8b]">
              {question.prompt.mainLang === "ja" || question.choices.some((c) => c.lang === "ja") ? "復習" : "again"}
            </span>
          )}
        </div>
        {question.strokePick ? (
          <StrokePick
            paths={question.strokePick.paths}
            correct={question.strokePick.correct}
            picked={phase === "feedback" && pickedId ? Number(pickedId.slice(1)) : null}
            onPick={(i) => answer(`s${i}`)}
            label={`${question.prompt.main}: tap a stroke`}
          />
        ) : question.prompt.audioSrc ? (
          <button
            type="button"
            onClick={() => playAudio(question.prompt.audioSrc)}
            className="inline-flex items-center justify-center w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0] hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/40 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            aria-label="Play audio"
            title="Play audio again"
          >
            <SpeakerWaveIcon className="w-10 h-10 sm:w-12 sm:h-12" />
          </button>
        ) : (
          <>
          {question.prompt.image && (
            <img
              src={question.prompt.image.src}
              alt={question.prompt.image.alt}
              className="mx-auto mb-4 w-full max-w-sm aspect-[3/2] object-cover rounded-xl"
            />
          )}
          <p
            lang={langAttr(question.prompt.mainLang)}
            className={`font-bold text-gray-900 dark:text-[#eceff4] ${
              question.prompt.image
                ? "text-lg sm:text-xl leading-snug"
                : question.prompt.big
                ? longChoices
                  ? "text-6xl sm:text-7xl leading-tight"
                  : "text-7xl sm:text-8xl leading-tight"
                : isKanjiScript && question.prompt.main.length <= 4
                ? longChoices
                  ? "text-5xl sm:text-6xl leading-tight"
                  : "text-6xl sm:text-7xl leading-tight"
                : isKanjiScript && question.prompt.main.length <= 12
                ? "text-4xl sm:text-5xl leading-tight"
                : isKanjiScript
                ? "text-xl sm:text-2xl leading-relaxed"
                : "text-2xl sm:text-3xl leading-tight"
            }`}
          >
            {question.prompt.ruby ? (
              <Furi text={question.prompt.ruby} show={showFurigana} />
            ) : (question.prompt.underline && question.prompt.main.includes(question.prompt.underline) ? (
              <>
                {question.prompt.main.slice(0, question.prompt.main.indexOf(question.prompt.underline))}
                <span className="underline decoration-2 underline-offset-4 decoration-indigo-400 dark:decoration-[#88c0d0]">{question.prompt.underline}</span>
                {question.prompt.main.slice(question.prompt.main.indexOf(question.prompt.underline) + question.prompt.underline.length)}
              </>
            ) : (
              question.prompt.main
            ))}
          </p>
          </>
        )}
        {question.prompt.playable && phase === "answer" && (
          <div className="mt-2 flex justify-center">
            <AudioButton src={question.prompt.playable} size="sm" label="Play the prompt" />
          </div>
        )}
        {question.prompt.sub && (
          <p className="mt-2 text-sm text-gray-500 dark:text-[#81a1c1]">{question.prompt.sub}</p>
        )}
        {question.prompt.hint && phase === "answer" && !exam && (
          <div className="mt-3">
            {hintShown ? (
              <p
                lang={langAttr(question.prompt.mainLang)}
                className="qz-pop inline-flex items-start gap-1.5 max-w-full text-left text-sm rounded-lg px-3 py-2 bg-yellow-50 dark:bg-[#ebcb8b]/20 text-gray-700 dark:text-[#eceff4]"
              >
                <LightBulbIcon className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-500 dark:text-[#ebcb8b]" aria-label={HINT_LABEL[question.prompt.mainLang]} />
                <span>{question.prompt.hint}</span>
              </p>
            ) : (
              <button
                type="button"
                onClick={showHint}
                className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg text-xs text-gray-500 dark:text-[#81a1c1] hover:text-amber-600 dark:hover:text-[#ebcb8b] hover:bg-yellow-50 dark:hover:bg-[#ebcb8b]/10 transition-colors"
              >
                <LightBulbIcon className="w-4 h-4" /> Hint
                {combo > 0 && <span className="opacity-70">(resets combo)</span>}
              </button>
            )}
          </div>
        )}
      </div>

      {question.typed && (
        <>
          {/* One field for every typed question in a row - see TypedAnswer. */}
          <TypedAnswer
            key="typed"
            resetKey={question.id}
            onSubmit={answerTyped}
            readOnly={phase === "feedback"}
            onNext={next}
            verdict={phase === "feedback" ? (answeredCorrect ? "correct" : "wrong") : null}
            warning={phase === "answer" ? slipWarning : null}
            onGiveUp={exam ? undefined : giveUp}
          />
          {phase === "feedback" && !answeredCorrect && (
            <TypedVerdict
              answer={correctChoice?.label ?? ""}
              typed={typedValue}
              accept={question.typed.accept}
            />
          )}
        </>
      )}

      {/* Choices */}
      {!question.strokePick && !question.typed && (
      <div
        role="group"
        aria-label="Answer choices"
        className={question.glyphChoices ? `grid ${question.choiceColumns === 3 ? "grid-cols-3" : "grid-cols-2"} gap-3` : "space-y-2.5"}
      >
        {question.choices.map((c, i) => {
          const state = choiceState(c.id);
          return (
          <button
            key={c.id}
            type="button"
            aria-disabled={phase === "feedback"}
            aria-label={
              state === "correct" ? `${c.label}, correct answer` : state === "wrong" ? `${c.label}, your answer, wrong` : undefined
            }
            onClick={() => answer(c.id)}
            lang={langAttr(c.lang)}
            className={`w-full rounded-xl border-2 transition-all duration-150 select-none flex items-center ${
              question.glyphChoices
                ? "justify-center py-5 sm:py-7 text-4xl sm:text-5xl font-bold"
                : "gap-3 px-4 py-3 text-left text-lg font-medium"
            } ${phase === "feedback" ? "cursor-default" : ""} ${choiceClasses[state]}`}
          >
            <span
              aria-hidden="true"
              className={`flex-shrink-0 items-center justify-center w-6 h-6 rounded-md text-xs font-bold bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] ${
                question.glyphChoices ? "hidden" : "hidden sm:inline-flex"
              }`}
            >
              {i + 1}
            </span>
            {c.ruby ? (
              <span className="min-w-0"><Furi text={c.ruby} show={showFurigana} /></span>
            ) : (
              <span className="min-w-0">{c.label}</span>
            )}
            {state === "correct" && (
              <CheckIcon aria-hidden className={`w-5 h-5 flex-shrink-0 text-emerald-500 dark:text-[#a3be8c] ${question.glyphChoices ? "ml-2" : "ml-auto"}`} />
            )}
            {state === "wrong" && (
              <XMarkIcon aria-hidden className={`w-5 h-5 flex-shrink-0 text-red-500 dark:text-[#bf616a] ${question.glyphChoices ? "ml-2" : "ml-auto"}`} />
            )}
          </button>
          );
        })}
      </div>
      )}

      {/* Feedback micro-lesson: short on a correct answer, full on a miss */}
      {phase === "feedback" && (
        <div
          ref={feedbackRef}
          className="qz-pop scroll-mb-40 lg:scroll-mb-28 bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-2xl border border-gray-200 dark:border-[#4c566a] p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span
              lang={langAttr(feedbackLang)}
              className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]"
            >
              {fb.titleRuby ? (
                <Furi text={fb.titleRuby} show={showFurigana} />
              ) : (
                fb.title
              )}
            </span>
            {fb.titleSub && (
              <span lang={langAttr(feedbackLang)} className="text-sm text-gray-500 dark:text-[#81a1c1]">
                {fb.titleSub}
              </span>
            )}
            {fb.audioSrc && <AudioButton src={fb.audioSrc} size="sm" label={`Play ${fb.title}`} />}
            {fb.image && !question.prompt.image && (
              <img src={fb.image.src} alt={fb.image.alt} className="ml-auto w-16 h-16 rounded-lg object-cover" />
            )}
          </div>

          {fb.meaning && (
            <p className="text-sm text-gray-700 dark:text-[#d8dee9]">{fb.meaning}</p>
          )}

          {/* What the wrong pick actually means - the confusion, named */}
          {!answeredCorrect && pickedChoice?.gloss && (
            <p className="text-sm text-gray-600 dark:text-[#d8dee9]">
              <span className="text-gray-500 dark:text-[#81a1c1]">You picked </span>
              <span lang={langAttr(pickedChoice.lang)} className="font-medium text-red-700 dark:text-[#bf616a]">
                {pickedChoice.label}
              </span>
              <span className="text-gray-500 dark:text-[#81a1c1]"> - {pickedChoice.gloss}</span>
            </p>
          )}

          {!answeredCorrect && pickedId && fb.mixups?.[pickedId] && (
            <a
              href={fb.mixups[pickedId].href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 bg-yellow-50 dark:bg-[#ebcb8b]/20 text-sm text-gray-800 dark:text-[#eceff4] hover:bg-yellow-100 dark:hover:bg-[#ebcb8b]/30 transition-colors"
            >
              <span>
                A classic mix-up: <span lang="ja" className="font-semibold">{fb.mixups[pickedId].title}</span>
              </span>
              <span className="shrink-0 text-xs text-indigo-600 dark:text-[#88c0d0]">See the difference →</span>
            </a>
          )}

          {fb.note &&
            (fb.glyphNote ? (
              <Tell text={fb.note} className="text-sm rounded-md p-2.5 bg-blue-50 dark:bg-[#5e81ac]/30 text-gray-700 dark:text-[#d8dee9]" />
            ) : (
              <p lang={langAttr(feedbackLang)} className="text-sm rounded-md p-2.5 bg-blue-50 dark:bg-[#5e81ac]/30 text-gray-700 dark:text-[#d8dee9]">
                {fb.note}
              </p>
            ))}

          {showFull && (
            <>
          {fb.transcript && fb.transcript.length > 0 && (
            <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-3 py-2 space-y-1">
              {fb.transcript.map((l, i) => (
                <p key={i} lang={langAttr(feedbackLang)} className="text-base leading-[2.1] text-gray-800 dark:text-[#e5e9f0]">
                  {l.who && <span className="mr-1.5 text-xs font-medium text-gray-500 dark:text-[#81a1c1]">{l.who}</span>}
                  {l.text}
                </p>
              ))}
            </div>
          )}

          {fb.example && (
            <div className="rounded-lg bg-gray-50 dark:bg-[#2e3440] px-3 py-2">
              <p lang={langAttr(feedbackLang)} className="text-base leading-relaxed text-gray-800 dark:text-[#e5e9f0]">
                {(() => {
                  const { jp, highlight } = fb.example;
                  const at = highlight ? jp.indexOf(highlight) : -1;
                  if (!highlight || at < 0) return jp;
                  return (
                    <>
                      {jp.slice(0, at)}
                      <span className="font-semibold text-indigo-700 dark:text-[#88c0d0]">{highlight}</span>
                      {jp.slice(at + highlight.length)}
                    </>
                  );
                })()}
              </p>
              {fb.example.en && <p className="mt-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">{fb.example.en}</p>}
            </div>
          )}

          {(fb.onReadings?.length || fb.kunReadings?.length) && (
            <div className="space-y-1.5">
              <ReadingChips label="音" readings={fb.onReadings || []} tint="orange" />
              <ReadingChips label="訓" readings={fb.kunReadings || []} tint="green" />
            </div>
          )}

          {fb.examples && fb.examples.length > 0 && (
            <ul className="space-y-1">
              {fb.examples.map((ex) => (
                <li key={ex.word} className="flex items-center gap-2 text-sm">
                  <span
                    lang={langAttr(feedbackLang)}
                    className="font-medium text-gray-800 dark:text-[#e5e9f0]"
                  >
                    {ex.word}
                  </span>
                  {ex.reading && (
                    <span
                      lang={langAttr(feedbackLang)}
                      className="text-xs text-gray-500 dark:text-[#81a1c1]"
                    >
                      {readingBrackets(feedbackLang, ex.reading)}
                    </span>
                  )}
                  <span className="text-xs text-gray-500 dark:text-[#81a1c1] truncate">
                    {ex.english}
                  </span>
                  {ex.audioSrc && <AudioButton src={ex.audioSrc} size="sm" label={`Play ${ex.word}`} />}
                </li>
              ))}
            </ul>
          )}

          {fb.kanjiLinks && fb.kanjiLinks.length > 0 && (
            <div className="flex items-center gap-2 pt-1">
              <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{CHAR_LINKS_LABEL[feedbackLang ?? "ja"]}:</span>
              <KanjiChips chars={fb.kanjiLinks} />
            </div>
          )}

          {(fb.wordWebHref || fb.link) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {fb.wordWebHref && (
                <a
                  href={fb.wordWebHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 py-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                  title="See conjugations, synonyms and easily-confused look-alikes"
                >
                  <ShareIcon className="w-3.5 h-3.5" /> Word Web →
                </a>
              )}
              {fb.link && (
                <a
                  href={fb.link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 py-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
                >
                  {fb.link.label}
                </a>
              )}
            </div>
          )}

          {/* On-demand stroke order + radicals (mounted only when opened) */}
          {fb.strokeChar && (
            <div className="border-t border-gray-100 dark:border-[#4c566a] pt-2">
              <button
                type="button"
                onClick={() => setDetailOpen((v) => !v)}
                aria-expanded={detailOpen}
                className="inline-flex items-center gap-1 py-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
              >
                筆順・部首
                <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${detailOpen ? "rotate-180" : ""}`} />
              </button>
              {detailOpen && (
                <div className="qz-pop mt-2 flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                  <KanjiStrokeAnimation character={fb.strokeChar} size={140} autoPlay showControls={false} />
                  <div className="flex-1 min-w-0 w-full">
                    <KanjiRadicals character={fb.strokeChar} />
                  </div>
                </div>
              )}
            </div>
          )}
            </>
          )}

          {answeredCorrect && hasMore && !moreOpen && (
            <button
              type="button"
              onClick={() => {
                // Reading on is a choice to stay: stop the auto-advance.
                if (advanceTimer.current) clearTimeout(advanceTimer.current);
                setAutoAdvancing(false);
                setMoreOpen(true);
              }}
              aria-expanded={false}
              className="inline-flex items-center gap-1 py-1 text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] transition-colors"
            >
              More about it
              <ChevronDownIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Verdict + Next: sticky above the phone's bottom nav, never below the fold */}
      {phase === "feedback" && (
        <div className={`sticky ${STICKY_BOTTOM} z-20`}>
          <div className="flex items-center gap-3 rounded-2xl border border-gray-200 dark:border-[#4c566a] bg-white/95 dark:bg-[#3b4252]/95 backdrop-blur px-4 py-3 shadow-lg">
            <p role="status" aria-live="polite" className="flex-1 min-w-0 flex items-center gap-2 text-sm font-semibold">
              {answeredCorrect ? (
                <>
                  <CheckIcon className="w-5 h-5 flex-shrink-0 text-emerald-500 dark:text-[#a3be8c]" aria-hidden />
                  <span className="text-emerald-700 dark:text-[#a3be8c]">Correct</span>
                  {lastGain > 0 && <span className="text-xs font-medium text-gray-500 dark:text-[#81a1c1]">+{lastGain} XP</span>}
                </>
              ) : (
                <>
                  <XMarkIcon className="w-5 h-5 flex-shrink-0 text-red-500 dark:text-[#bf616a]" aria-hidden />
                  <span className="text-red-700 dark:text-[#bf616a] flex-shrink-0">Not quite</span>
                  {correctChoice && !question.strokePick && (
                    <span lang={langAttr(correctChoice.lang)} className="truncate font-medium text-gray-700 dark:text-[#d8dee9]">
                      <span className="sr-only">The answer is </span>
                      {correctChoice.label}
                    </span>
                  )}
                </>
              )}
            </p>
            <button
              ref={nextRef}
              type="button"
              onClick={next}
              className="relative overflow-hidden flex-shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium text-sm bg-indigo-600 dark:bg-[#5e81ac] text-white hover:bg-indigo-700 dark:hover:bg-[#81a1c1] shadow-md transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
            >
              {autoAdvancing && <span aria-hidden className="qz-fill absolute inset-y-0 left-0 bg-white/20" />}
              <span className="relative">{isLast ? "Results" : "Next"}</span>
              <ArrowRightIcon className="relative w-4 h-4" />
              <kbd className="relative hidden sm:inline text-[10px] font-normal opacity-70">↵</kbd>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuizEngine;
