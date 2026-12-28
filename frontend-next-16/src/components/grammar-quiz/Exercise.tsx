"use client";

// One quiz exercise card. Three input modes (word bank with tap/drag, typed
// cloze, sentence arranging), optional listening mode (sentence blurred until
// solved), per-blank first-try tracking, audio, hints, and analysis tools.

import React, { useEffect, useRef, useState } from "react";
import { EnglishFlagIcon, JapaneseFlagIcon } from "@/components/ui/FlagIcons";
import {
  PlayIcon as HeroPlayIcon,
  PauseIcon as HeroPauseIcon,
  ArrowPathRoundedSquareIcon,
  ArrowPathIcon,
  ChevronRightIcon as HeroChevronRight,
  ShareIcon,
  BeakerIcon,
} from "@heroicons/react/24/solid";
import type {
  SentenceExercise,
  SentenceItem,
  BlankSentenceItem,
  WordType,
} from "@/data/grammar-quiz";
import { InputMode, ExerciseResult, shuffleArray } from "./logic";
import { answersMatch } from "./kana";
import { useFurigana, FuriganaText } from "./furigana";
import { Word, Blank, TypedBlank, CheckIcon } from "./dnd";
import { ArrangePuzzle } from "./ArrangePuzzle";
import { GrammarExplanationInline } from "./GrammarExplanationInline";
import { currentMiss } from "./explain";
import { BookmarkIcon } from "./BookmarkIcon";
import { useQuizLang } from "./langContext";

const gptGrammarUrl = "/llm-api/v1/grammar";

export interface ExerciseProps {
  data: SentenceExercise;
  gpId: string;
  onComplete: (gpId: string, exId: string, result: ExerciseResult) => void;
  isBookmarked?: boolean;
  onToggleBookmark?: (exerciseId: string) => void;
  inputMode: InputMode;
  listening?: boolean;
  onContinue?: () => void;
  continueLabel?: string;
  // Shown in the completion banner: what the pattern means + where to study it.
  explanation?: string;
  lessonHref?: string;
}

// Deterministic shuffle seeded from the exercise id: identical on server and
// client (no hydration mismatch), and never the answers-first file order.
function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), h | 1);
    h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
    return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
  };
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const Exercise: React.FC<ExerciseProps> = ({
  data,
  gpId,
  onComplete,
  isBookmarked = false,
  onToggleBookmark,
  inputMode,
  listening = false,
  onContinue,
  continueLabel = "Continue",
  explanation,
  lessonHref,
}) => {
  const { fetchFurigana } = useFurigana();
  const [sentence, setSentence] = useState<SentenceItem[]>(() =>
    data.sentence.map((i) => ({ ...i }))
  );
  const [wordBank, setWordBank] = useState<WordType[]>(() =>
    seededShuffle(data.wordBank.map((w) => ({ ...w })), data.id)
  );

  const [showEng, setShowEng] = useState(false);
  const [showRom, setShowRom] = useState(false);
  const [showFull, setShowFull] = useState(false);
  const [notified, setNotified] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioFailed, setAudioFailed] = useState(!data.audioSrc); // no clip (not verified) counts as unavailable

  // Typing mode state
  const [typedAnswers, setTypedAnswers] = useState<Record<string, string>>({});
  const [wrongChecks, setWrongChecks] = useState<Record<string, boolean>>({});
  const [checking, setChecking] = useState(false);

  // Arrange mode remounts its puzzle on reset
  const [resetCounter, setResetCounter] = useState(0);

  // First attempt per blank (blank id -> was the first placement/check correct)
  const firstAttemptRef = useRef<Record<string, boolean>>({});

  // Entering typing mode: return any misplaced (incorrect) words to the bank
  // so they aren't stranded if the user switches back to word-bank mode.
  useEffect(() => {
    if (inputMode !== "typing") return;
    const stray = sentence.filter(
      (i): i is BlankSentenceItem => i.type === "blank" && Boolean(i.content) && !i.isCorrect
    );
    if (stray.length === 0) return;
    setWordBank((bank) => [...bank, ...stray.map((b) => b.content as WordType)]);
    setSentence((prev) =>
      prev.map((i) =>
        i.type === "blank" && i.content && !i.isCorrect
          ? { ...i, content: null, isCorrect: false }
          : i
      )
    );
  }, [inputMode, sentence]);

  // Prefetch furigana for word bank items and sentence text
  useEffect(() => {
    data.wordBank.forEach((w) => {
      fetchFurigana(w.content);
    });
    data.sentence.forEach((item) => {
      if (item.type === "text" && item.content) {
        fetchFurigana(item.content);
      }
    });
  }, [data, fetchFurigana]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onEnded = () => setIsPlaying(false);
    const onError = () => {
      setIsPlaying(false);
      setAudioFailed(true);
    };
    a.addEventListener("ended", onEnded);
    a.addEventListener("error", onError);
    return () => {
      a.removeEventListener("ended", onEnded);
      a.removeEventListener("error", onError);
    };
  }, []);

  const togglePlay = () => {
    const a = audioRef.current;
    if (!a || audioFailed) return;
    if (isPlaying) {
      a.pause();
      setIsPlaying(false);
    } else {
      a.play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          setIsPlaying(false);
          setAudioFailed(true);
        });
    }
  };

  const handleDrop = (word: WordType, idx: number) => {
    const newSent = [...sentence];
    const newBank = [...wordBank];
    if (word.fromWordBank) {
      const i = newBank.findIndex((w) => w.id === word.id);
      if (i > -1) newBank.splice(i, 1);
    } else if (typeof word.fromBlankIndex === "number") {
      const prev = newSent[word.fromBlankIndex];
      if (prev.type === "blank")
        newSent[word.fromBlankIndex] = {
          ...prev,
          content: null,
          isCorrect: false,
        };
    }
    const target = newSent[idx];
    if (target.type !== "blank") return;
    if (target.content) newBank.push(target.content);
    const correct = word.id === target.correctWordId;
    if (!(target.id in firstAttemptRef.current)) {
      firstAttemptRef.current[target.id] = correct;
    }
    newSent[idx] = {
      ...target,
      content: { id: word.id, content: word.content },
      isCorrect: correct,
    };
    setSentence(newSent);
    setWordBank(newBank);
  };

  // Tap / keyboard placement: put the word into the first empty blank
  const handleTapWord = (word: WordType) => {
    const idx = sentence.findIndex((i) => i.type === "blank" && !i.content);
    if (idx > -1) handleDrop({ ...word, fromWordBank: true }, idx);
  };

  const handleReturn = (word: WordType, idx: number) => {
    setSentence((prev) =>
      prev.map((it, i) =>
        i === idx && it.type === "blank"
          ? { ...it, content: null, isCorrect: false }
          : it
      )
    );
    // Guard against duplicate ids (a blank filled by check/reveal whose word
    // was never removed from the bank would otherwise appear twice).
    setWordBank((prev) =>
      prev.some((w) => w.id === word.id) ? prev : [...prev, word]
    );
  };

  // Typing mode: check inputs (kana-tolerant - 遅れない and おくれない both pass)
  const handleCheckTyped = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const verdicts = new Map<string, boolean>();
      const emptyIds = new Set<string>();
      await Promise.all(
        sentence.map(async (item) => {
          if (item.type !== "blank" || item.isCorrect) return;
          const correctWord = data.wordBank.find((w) => w.id === item.correctWordId);
          const typed = (typedAnswers[item.id] || "").trim();
          if (!correctWord) return;
          if (!typed) {
            // Empty input is not scored as an attempt, but it must produce
            // visible feedback rather than a silent no-op.
            emptyIds.add(item.id);
            return;
          }
          verdicts.set(item.id, await answersMatch(typed, correctWord.content));
        })
      );
      const nextWrong: Record<string, boolean> = {};
      emptyIds.forEach((id) => {
        nextWrong[id] = true;
      });
      const filledIds = new Set<string>();
      const next = sentence.map((item) => {
        if (item.type !== "blank" || item.isCorrect) return item;
        const verdict = verdicts.get(item.id);
        if (verdict === undefined) return item;
        if (!(item.id in firstAttemptRef.current)) {
          firstAttemptRef.current[item.id] = verdict;
        }
        if (verdict) {
          const correctWord = data.wordBank.find((w) => w.id === item.correctWordId)!;
          filledIds.add(correctWord.id);
          return { ...item, content: { id: correctWord.id, content: correctWord.content }, isCorrect: true };
        }
        nextWrong[item.id] = true;
        return item;
      });
      setSentence(next);
      // Remove solved answers from the bank so switching back to word-bank
      // mode doesn't show them as still-available chips.
      if (filledIds.size > 0)
        setWordBank((bank) => bank.filter((w) => !filledIds.has(w.id)));
      setWrongChecks(nextWrong);
    } finally {
      setChecking(false);
    }
  };

  // Typing mode: give up and fill in the answers (counts as missed first tries)
  const handleRevealTyped = () => {
    const filledIds = new Set<string>();
    const next = sentence.map((item) => {
      if (item.type !== "blank" || item.isCorrect) return item;
      const correctWord = data.wordBank.find((w) => w.id === item.correctWordId);
      if (!correctWord) return item;
      if (!(item.id in firstAttemptRef.current)) {
        firstAttemptRef.current[item.id] = false;
      }
      filledIds.add(correctWord.id);
      return { ...item, content: { id: correctWord.id, content: correctWord.content }, isCorrect: true };
    });
    setSentence(next);
    if (filledIds.size > 0)
      setWordBank((bank) => bank.filter((w) => !filledIds.has(w.id)));
    setWrongChecks({});
  };

  // Arrange mode solved: fill all blanks; first-try applies to every blank
  const handleArrangeSolved = (firstTryCorrect: boolean) => {
    const filledIds = new Set<string>();
    const next = sentence.map((item) => {
      if (item.type !== "blank" || item.isCorrect) return item;
      const correctWord = data.wordBank.find((w) => w.id === item.correctWordId);
      if (!correctWord) return item;
      if (!(item.id in firstAttemptRef.current)) {
        firstAttemptRef.current[item.id] = firstTryCorrect;
      }
      filledIds.add(correctWord.id);
      return { ...item, content: { id: correctWord.id, content: correctWord.content }, isCorrect: true };
    });
    setSentence(next);
    if (filledIds.size > 0)
      setWordBank((bank) => bank.filter((w) => !filledIds.has(w.id)));
  };

  const reset = () => {
    setSentence(data.sentence.map((i) => ({ ...i })));
    setWordBank(shuffleArray(data.wordBank.map((w) => ({ ...w }))));
    setShowEng(false);
    setShowRom(false);
    setShowFull(false);
    setIsPlaying(false);
    setNotified(false);
    setTypedAnswers({});
    setWrongChecks({});
    setResetCounter((c) => c + 1);
    firstAttemptRef.current = {};
    audioRef.current?.pause();
  };

  const shuffleWordBank = () => {
    setWordBank((prev) => shuffleArray([...prev]));
  };

  const total = sentence.filter((i) => i.type === "blank").length;
  const correctCount = sentence.filter(
    (i) => i.type === "blank" && i.isCorrect
  ).length;
  const isComplete = total > 0 && correctCount === total;
  const firstTryCount = sentence.filter(
    (i) => i.type === "blank" && firstAttemptRef.current[i.id] === true
  ).length;

  useEffect(() => {
    if (isComplete && !notified) {
      const blanks = sentence.filter((i) => i.type === "blank");
      onComplete(gpId, data.id, {
        firstTry: blanks.filter((b) => firstAttemptRef.current[b.id] === true).length,
        blanks: blanks.length,
      });
      setNotified(true);
    }
  }, [isComplete, notified, gpId, data.id, onComplete, sentence]);

  const sentenceString = data.hints.full || "";
  const quizLang = useQuizLang();
  const language = quizLang.analysisLanguage;
  // Explain on miss: the wrong answer on show, if any.
  const miss = quizLang.explainOnMiss && !isComplete
    ? currentMiss(sentence, inputMode, wrongChecks, typedAnswers)
    : null;

  const handleSendSentenceGraph = () => {
    if (sentenceString) {
      const url = `/grammar-graph?sentence=${encodeURIComponent(sentenceString)}&language=${encodeURIComponent(language ?? "")}`;
      window.open(url, "_blank");
    }
  };

  const handleSendSentenceMorphology = () => {
    if (sentenceString) {
      const url = `/sentence-analysis?sentence=${encodeURIComponent(sentenceString)}&language=${encodeURIComponent(language ?? "")}`;
      window.open(url, "_blank");
    }
  };

  // Listening mode blurs sentence text until solved (not in arrange mode,
  // where the pieces themselves are the puzzle).
  const blurText = listening && !isComplete && inputMode !== "arrange";

  return (
    <div className={`rounded-xl border-2 transition-all duration-300 overflow-hidden
      ${isComplete
        ? "bg-emerald-50 dark:bg-[#a3be8c]/10 border-emerald-300 dark:border-[#a3be8c]"
        : "bg-white dark:bg-[#3b4252] border-gray-200 dark:border-[#4c566a]"
      }`}
    >
      {/* Header with audio and score */}
      <div className={`px-4 py-3 flex items-center justify-between border-b
        ${isComplete
          ? "bg-emerald-100 dark:bg-[#a3be8c]/20 border-emerald-200 dark:border-[#a3be8c]/30"
          : "bg-gray-50 dark:bg-[#2e3440] border-gray-100 dark:border-[#4c566a]"
        }`}
      >
        <div className="flex items-center gap-3">
          <button
            onClick={togglePlay}
            disabled={audioFailed}
            className={`p-2.5 rounded-full transition-all duration-200 shadow-sm
              ${audioFailed
                ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#616e88] cursor-not-allowed"
                : isPlaying
                  ? "bg-indigo-600 dark:bg-[#5e81ac] text-white"
                  : "bg-white dark:bg-[#434c5e] text-indigo-600 dark:text-[#88c0d0] hover:bg-indigo-50 dark:hover:bg-[#4c566a]"
              } border border-gray-200 dark:border-[#4c566a]
              ${listening && !audioFailed && !isPlaying ? "ring-2 ring-indigo-300 dark:ring-[#88c0d0]" : ""}`}
            aria-label={audioFailed ? "Audio unavailable" : isPlaying ? "Pause" : "Play"}
            title={audioFailed ? "Audio unavailable" : undefined}
          >
            {isPlaying ? <HeroPauseIcon className="w-5 h-5" /> : <HeroPlayIcon className="w-5 h-5" />}
          </button>
          {data.audioSrc && <audio ref={audioRef} src={data.audioSrc} preload="none" className="hidden" />}

          {/* Progress indicator */}
          <div className="flex items-center gap-2">
            <div className="flex gap-1">
              {sentence
                .filter((s): s is BlankSentenceItem => s.type === "blank")
                .map((blank) => (
                  <div
                    key={blank.id}
                    className={`w-3 h-3 rounded-full transition-all duration-200 ${
                      blank.isCorrect
                        ? "bg-emerald-500 dark:bg-[#a3be8c]"
                        : blank.content
                          ? "bg-red-400 dark:bg-[#bf616a]"
                          : "bg-gray-300 dark:bg-[#4c566a]"
                    }`}
                  />
                ))}
            </div>
            <span className={`text-sm font-medium ${isComplete ? "text-emerald-600 dark:text-[#a3be8c]" : "text-gray-600 dark:text-[#d8dee9]"}`}>
              {correctCount}/{total}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Bookmark button */}
          {onToggleBookmark && (
            <button
              onClick={() => onToggleBookmark(data.id)}
              className={`p-2 rounded-lg transition-all duration-200 ${
                isBookmarked
                  ? "text-amber-500 dark:text-[#ebcb8b] bg-amber-50 dark:bg-[#ebcb8b]/10"
                  : "text-gray-400 dark:text-[#616e88] hover:text-amber-500 dark:hover:text-[#ebcb8b] hover:bg-amber-50 dark:hover:bg-[#ebcb8b]/10"
              }`}
              title={isBookmarked ? "Remove bookmark" : "Bookmark this exercise"}
            >
              <BookmarkIcon filled={isBookmarked} />
            </button>
          )}

          {isComplete && (
            <span className="flex items-center gap-1 text-sm font-medium text-emerald-600 dark:text-[#a3be8c] bg-emerald-100 dark:bg-[#a3be8c]/20 px-3 py-1 rounded-full">
              <CheckIcon /> Complete!
            </span>
          )}
        </div>
      </div>

      {/* Main content */}
      <div className="p-4 sm:p-6">
        {/* Hints section - collapsible cards */}
        <div className="mb-6 space-y-2">
          {/* Hint buttons */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowEng((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-200
                ${showEng
                  ? "bg-blue-100 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0] ring-2 ring-blue-300 dark:ring-[#5e81ac]"
                  : "bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-blue-50 dark:hover:bg-[#4c566a]"
                }`}
            >
              <EnglishFlagIcon size={18} /> English
            </button>
            <button
              onClick={() => setShowRom((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-200
                ${showRom
                  ? "bg-slate-200 dark:bg-[#4c566a] text-slate-800 dark:text-[#eceff4] ring-2 ring-slate-400 dark:ring-[#616e88]"
                  : "bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-slate-100 dark:hover:bg-[#4c566a]"
                }`}
            >
              <span className="text-lg">Aa</span> {quizLang.romanizationLabel}
            </button>
            <button
              onClick={() => setShowFull((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-200
                ${showFull
                  ? "bg-purple-100 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead] ring-2 ring-purple-300 dark:ring-[#b48ead]"
                  : "bg-gray-100 dark:bg-[#434c5e] text-gray-700 dark:text-[#d8dee9] hover:bg-purple-50 dark:hover:bg-[#4c566a]"
                }`}
            >
              {(
                <JapaneseFlagIcon size={18} className="inline-block" />
              )}{" "}
              {quizLang.fullSentenceLabel}
            </button>
          </div>

          {/* Hint content */}
          {(showEng || showRom || showFull) && (
            <div className="mt-3 space-y-2">
              {showEng && (
                <div className="p-3 rounded-lg bg-blue-50 dark:bg-[#5e81ac]/20">
                  <p className="text-sm text-blue-800 dark:text-[#d8dee9]">{data.hints.english}</p>
                </div>
              )}
              {showRom && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#4c566a]/30">
                  <p className="text-sm text-slate-700 dark:text-[#d8dee9] font-mono">{data.hints.romaji}</p>
                </div>
              )}
              {showFull && (
                <div className="p-3 rounded-lg bg-purple-50 dark:bg-[#b48ead]/20">
                  <p className="text-sm text-purple-800 dark:text-[#eceff4]">{data.hints.full}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {inputMode === "arrange" ? (
          <ArrangePuzzle
            key={`${data.id}-${resetCounter}`}
            exercise={data}
            onSolved={handleArrangeSolved}
            solved={isComplete}
          />
        ) : (
          /* Sentence with blanks */
          <div className="mb-6 p-4 rounded-xl bg-gray-50 dark:bg-[#2e3440] border border-gray-100 dark:border-[#4c566a]">
            {blurText && (
              <p className="mb-2 text-xs text-indigo-600 dark:text-[#88c0d0] font-medium">
                🎧 Listening mode - play the audio, then fill the blanks
              </p>
            )}
            <div className="flex flex-wrap items-center gap-1 text-lg text-gray-800 dark:text-[#eceff4] leading-relaxed">
              {sentence.map((item, i) =>
                item.type === "text" ? (
                  <FuriganaText
                    key={item.id}
                    text={item.content || ""}
                    className={`mx-0.5 ${blurText ? "blur-sm select-none" : ""}`}
                  />
                ) : inputMode === "typing" ? (
                  <TypedBlank
                    key={item.id}
                    blank={item}
                    answer={typedAnswers[item.id] || ""}
                    wrong={Boolean(wrongChecks[item.id])}
                    correctLength={
                      data.wordBank.find((w) => w.id === item.correctWordId)?.content.length || 6
                    }
                    onChange={(v) => {
                      setTypedAnswers((prev) => ({ ...prev, [item.id]: v }));
                      setWrongChecks((prev) => ({ ...prev, [item.id]: false }));
                    }}
                    onEnter={handleCheckTyped}
                  />
                ) : (
                  <Blank
                    key={item.id}
                    index={i}
                    blank={item}
                    onDropWord={handleDrop}
                    onReturnWordToBank={handleReturn}
                  />
                )
              )}
            </div>

            {/* Typing mode controls */}
            {inputMode === "typing" && !isComplete && (
              <div className="mt-4 flex items-center justify-end gap-3">
                <button
                  onClick={handleRevealTyped}
                  className="text-sm text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0] transition-colors"
                >
                  Reveal answers
                </button>
                <button
                  onClick={handleCheckTyped}
                  disabled={checking}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium text-white
                    shadow-sm transition-colors
                    focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]
                    ${checking
                      ? "bg-indigo-400 dark:bg-[#5e81ac]/70 cursor-wait"
                      : "bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                    }`}
                >
                  <CheckIcon /> {checking ? "Checking…" : "Check"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Explain on miss (QuizLang.explainOnMiss): the rule and why the choice does not fit */}
        {miss && (
          <div role="status" className="mb-6 p-4 rounded-lg bg-yellow-50 dark:bg-[#ebcb8b]/30 text-sm">
            <p className="font-semibold text-gray-900 dark:text-[#eceff4]">
              <span lang={quizLang.flag}>{miss.chosen}</span> does not fit this blank
            </p>
            {explanation && (
              <p className="mt-1 text-gray-700 dark:text-[#d8dee9]">
                <span className="font-medium">Rule:</span> {explanation}
              </p>
            )}
            <p className="mt-1 text-gray-700 dark:text-[#d8dee9]">
              <span className="font-medium">Why:</span> the sentence means &ldquo;{data.hints.english}&rdquo;, and{" "}
              <span lang={quizLang.flag}>{miss.chosen}</span> does not give that meaning or form here. Try the form the rule asks for.
              {lessonHref && (
                <>
                  {" "}
                  <a
                    href={lessonHref}
                    className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] whitespace-nowrap"
                  >
                    Full lesson →
                  </a>
                </>
              )}
            </p>
          </div>
        )}

        {/* Word Bank (word-bank mode only) */}
        {inputMode === "bank" && (
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold text-gray-700 dark:text-[#d8dee9] uppercase tracking-wide">
                Word Bank
              </h4>
              <div className="flex gap-2">
                <button
                  onClick={shuffleWordBank}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md
                    bg-gray-100 dark:bg-[#434c5e] text-gray-600 dark:text-[#d8dee9]
                    hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors"
                  title="Shuffle word bank"
                >
                  <ArrowPathRoundedSquareIcon className="w-4 h-4" /> Shuffle
                </button>
                <button
                  onClick={reset}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md
                    bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]
                    hover:bg-red-100 dark:hover:bg-[#bf616a]/30 transition-colors"
                  title="Reset exercise"
                >
                  <ArrowPathIcon className="w-4 h-4" /> Reset
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1 p-3 rounded-lg bg-gray-100 dark:bg-[#2e3440] border border-gray-200 dark:border-[#4c566a] min-h-[60px]">
              {wordBank.length > 0 ? (
                wordBank.map((w) => <Word key={w.id} word={w} onTap={handleTapWord} />)
              ) : (
                <span className="text-gray-400 dark:text-[#616e88] text-sm italic">
                  All words placed! Tap or drag them from blanks to rearrange.
                </span>
              )}
            </div>
          </div>
        )}

        {/* Reset for typing / arrange modes */}
        {inputMode !== "bank" && (
          <div className="mb-6 flex justify-end">
            <button
              onClick={reset}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md
                bg-red-50 dark:bg-[#bf616a]/20 text-red-600 dark:text-[#bf616a]
                hover:bg-red-100 dark:hover:bg-[#bf616a]/30 transition-colors"
              title="Reset exercise"
            >
              <ArrowPathIcon className="w-4 h-4" /> Reset
            </button>
          </div>
        )}

        {/* Completion banner */}
        {isComplete && (
          <div className="mb-6 p-4 rounded-lg bg-emerald-50 dark:bg-[#a3be8c]/15 border border-emerald-200 dark:border-[#a3be8c]/40 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-emerald-700 dark:text-[#a3be8c]">
                🎉 Well done - {firstTryCount}/{total} correct on the first try
              </p>
              {explanation && (
                <p className="mt-1 text-sm text-gray-700 dark:text-[#d8dee9]">
                  {explanation}
                  {lessonHref && (
                    <>
                      {" "}
                      <a
                        href={lessonHref}
                        className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] whitespace-nowrap"
                      >
                        Full lesson →
                      </a>
                    </>
                  )}
                </p>
              )}
            </div>
            {onContinue && (
              <button
                onClick={onContinue}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium text-white
                  bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]
                  shadow-sm transition-colors
                  focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
              >
                {continueLabel} <HeroChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* Analysis Tools */}
        {language && <div className="border-t border-gray-100 dark:border-[#4c566a] pt-4 space-y-3">
          <details className="group">
            <summary className="flex items-center gap-2 cursor-pointer text-sm font-medium text-gray-700 dark:text-[#d8dee9] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors">
              <HeroChevronRight className="w-5 h-5" />
              <span className="group-open:hidden">Show Analysis Tools</span>
              <span className="hidden group-open:inline">Hide Analysis Tools</span>
            </summary>
            <div className="mt-4 space-y-4">
              {/* Grammar Explanation */}
              <GrammarExplanationInline sentence={data.hints.full} url={gptGrammarUrl} />

              {/* Quick links */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSendSentenceGraph}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg
                    bg-indigo-50 dark:bg-[#5e81ac]/20 text-indigo-700 dark:text-[#88c0d0]
                    hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/30 transition-colors"
                >
                  <ShareIcon className="w-4 h-4" /> Sentence Analyzer
                </button>
                <button
                  type="button"
                  onClick={handleSendSentenceMorphology}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg
                    bg-emerald-50 dark:bg-[#a3be8c]/20 text-emerald-700 dark:text-[#a3be8c]
                    hover:bg-emerald-100 dark:hover:bg-[#a3be8c]/30 transition-colors"
                >
                  <BeakerIcon className="w-4 h-4" /> Morphology Analysis
                </button>
              </div>
            </div>
          </details>
        </div>}
      </div>
    </div>
  );
};
