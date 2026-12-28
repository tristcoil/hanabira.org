"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Dialog, Transition } from "@headlessui/react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowPathIcon,
  BoltIcon,
  CheckCircleIcon,
  ClockIcon,
  EyeIcon,
  EyeSlashIcon,
  FireIcon,
  SpeakerWaveIcon,
} from "@heroicons/react/24/solid";
import { DIFFICULTY_OPTIONS } from "@/constants/flashcardDifficulty";
import { AUTO_AUDIO_STORAGE_KEY, Rating } from "./types";
import {
  cardAudioUrl,
  cardJapaneseTexts,
  playAudio,
  SessionCard,
  typingTargets,
  useReviewSession,
} from "./useReviewSession";
import { useFurigana } from "./useFurigana";
import { grammarCloze, kanaFromRubyHtml } from "./grammarCloze";
import FlipCard from "./FlipCard";
import TypedRecallInput from "./TypedRecallInput";
import { notifyNewAchievements } from "./achievementToasts";
import { useToast } from "@/components/ui/ToastProvider";
import { useSrsDue } from "@/hooks/useSrsDue";
import { useStreak } from "@/hooks/useStreak";
import LoadingState from "@/components/ui/LoadingState";
import ErrorState from "@/components/ui/ErrorState";
import { KanjiBack, KanjiFront } from "./cards/KanjiCard";
import { VocabBack, VocabFront } from "./cards/VocabCard";
import { GrammarBack, GrammarFront } from "./cards/GrammarCard";
import { LexemeCardProvider, cardHeadword, useLexemeData } from "./useLexemeContext";
import { LEECH_CHIP } from "@/features/knowledge/stateStyles";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import LexemeDossier from "@/components/knowledge/LexemeDossier";
import KanjiPeek from "./KanjiPeek";
// §4 decay suggestion (session recap): same auth + user-vocabulary mechanism
// as HarvestPromptCard, so demoted words count as learning everywhere.
import { useUser } from "@/lib/localUser";
import { makeAuthedRequest } from "@/features/parser/auth";
import { userVocabUrl } from "@/features/parser/config";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import {
  GrammarCardData,
  KanjiCardData,
  VocabCardData,
} from "./types";

interface FlashcardReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: ReturnType<typeof useReviewSession>;
  /** Title shown in the header, e.g. "JLPT_N3 · part_2" or "Due cards". */
  title: string;
  emptyState?: React.ReactNode;
}

/**
 * SRS maturity of the current card (mirrors the backend stage ladder).
 * Falls back to "New" for never-rated cards; hides for legacy-rated cards
 * without a stage.
 */
function srsStageChip(card: SessionCard): { label: string; cls: string } | null {
  const data = card.data as { srs_stage?: number; difficulty?: string };
  if (typeof data.srs_stage === "number") {
    if (data.srs_stage >= 8)
      return { label: "Burned", cls: "bg-gray-50 text-gray-500 dark:bg-[#2e3440] dark:text-[#81a1c1]" };
    if (data.srs_stage >= 7)
      return { label: "Enlightened", cls: "bg-blue-50 text-blue-700 dark:bg-[#88c0d0]/30 dark:text-[#88c0d0]" };
    if (data.srs_stage >= 6)
      return { label: "Master", cls: "bg-green-50 text-green-700 dark:bg-[#a3be8c]/30 dark:text-[#a3be8c]" };
    if (data.srs_stage >= 5)
      return { label: "Guru", cls: "bg-purple-50 text-purple-700 dark:bg-[#b48ead]/30 dark:text-[#b48ead]" };
    return { label: "Apprentice", cls: "bg-yellow-50 text-yellow-700 dark:bg-[#ebcb8b]/30 dark:text-[#ebcb8b]" };
  }
  if (!data.difficulty || data.difficulty === "unknown")
    return { label: "New", cls: "bg-blue-50 text-blue-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]" };
  return null;
}

function cardFaces(
  card: SessionCard,
  furigana: Record<string, string>,
  hint?: string
): { front: React.ReactNode; back: React.ReactNode } {
  switch (card.deckType) {
    case "kanji": {
      const data = card.data as KanjiCardData;
      return {
        front: <KanjiFront card={data} furigana={furigana} hint={hint} />,
        back: <KanjiBack card={data} furigana={furigana} />,
      };
    }
    case "grammar": {
      const data = card.data as GrammarCardData;
      return {
        front: <GrammarFront card={data} furigana={furigana} hint={hint} />,
        back: <GrammarBack card={data} furigana={furigana} />,
      };
    }
    default: {
      const data = card.data as VocabCardData;
      return {
        front: <VocabFront card={data} furigana={furigana} lang={card.lang} hint={hint} />,
        back: <VocabBack card={data} furigana={furigana} lang={card.lang} />,
      };
    }
  }
}

export default function FlashcardReviewModal({
  isOpen,
  onClose,
  session,
  title,
  emptyState,
}: FlashcardReviewModalProps) {
  const {
    cards,
    currentCard,
    currentIndex,
    currentRating,
    flipped,
    flip,
    studyMode,
    setStudyMode,
    newCardSide,
    setNewCardSide,
    currentIsLesson,
    rate,
    skip,
    prev,
    sessionDone,
    summary,
    moreWaiting,
    continueSession,
    resetSession,
    loading,
    error,
    retry,
  } = session;

  const [autoAudio, setAutoAudio] = useState(false);
  useEffect(() => {
    try {
      setAutoAudio(localStorage.getItem(AUTO_AUDIO_STORAGE_KEY) === "1");
    } catch {}
  }, []);
  const toggleAutoAudio = () => {
    setAutoAudio((v) => {
      try {
        localStorage.setItem(AUTO_AUDIO_STORAGE_KEY, v ? "0" : "1");
      } catch {}
      return !v;
    });
  };

  // Auto-play the card's audio when the answer is revealed (recall mode) or
  // when a new card appears (browse mode, where nothing is hidden).
  useEffect(() => {
    if (!autoAudio || !currentCard || sessionDone) return;
    if (studyMode === "browse" || flipped) playAudio(cardAudioUrl(currentCard));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flipped, currentIndex, studyMode]);


  const furigana = useFurigana(
    currentCard ? cardJapaneseTexts(currentCard) : [],
    currentCard?.lang !== "ko" && currentCard?.lang !== "zh"
  );

  // Result of the typed-recall check for the current card. Drives the
  // BunPro-style flow: type → Enter (check) → Enter again = continue,
  // auto-rating Medium on correct / Hard on miss.
  const [typedResult, setTypedResult] = useState<boolean | null>(null);
  useEffect(() => {
    setTypedResult(null);
  }, [currentIndex, studyMode]);

  // P2.3 personal context: the lexeme profile loads once the answer side is
  // visible (browse mode shows it immediately), never in the flip path, and
  // the next card's is prefetched so it arrives with the card. The dossier
  // popover is opened from the state dot on the card back.
  const revealed = !sessionDone && Boolean(currentCard) && (studyMode === "browse" || flipped);
  const lexeme = useLexemeData(currentCard, revealed, cards?.[currentIndex + 1]);
  const lexemeProfile = lexeme.profile;
  const [dossierWord, setDossierWord] = useState<string | null>(null);
  // Single-kanji peek, opened from the kanji chips on a vocabulary back -
  // the alternative was a link out of the modal, which ended the session.
  const [peekKanji, setPeekKanji] = useState<string | null>(null);
  useEffect(() => {
    setDossierWord(null);
    setPeekKanji(null);
  }, [currentIndex, sessionDone, isOpen]);
  const lexemeCtx = useMemo(
    () => ({ profile: lexemeProfile, bank: lexeme.bank, lang: lexeme.lang, openDossier: setDossierWord, openKanji: setPeekKanji }),
    [lexemeProfile, lexeme.bank, lexeme.lang]
  );

  // Keyboard shortcuts
  const handleKey = useCallback(
    (e: KeyboardEvent) => {
      if (!isOpen || e.repeat) return;
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
        return;
      if (sessionDone) {
        if (e.key === "Escape") onClose();
        return;
      }
      // An open overlay (word dossier / kanji peek) owns the keyboard, so a
      // stray "1" while reading it can't rate the card behind it.
      if (dossierWord || peekKanji) {
        if (e.key === "Escape") {
          setDossierWord(null);
          setPeekKanji(null);
        }
        return;
      }
      switch (e.key) {
        case "Enter":
          // After a typed check, Enter continues (rates by correctness)
          // instead of flipping the card back to the question.
          if (studyMode === "type" && typedResult !== null) {
            e.preventDefault();
            rate(typedResult ? "medium" : "hard");
            break;
          }
        // fall through - Enter otherwise behaves like Space
        case " ":
          if (studyMode !== "browse") {
            e.preventDefault();
            flip();
          }
          break;
        case "1":
          rate("easy");
          break;
        case "2":
          rate("medium");
          break;
        case "3":
          rate("hard");
          break;
        case "ArrowLeft":
          prev();
          break;
        case "ArrowRight":
          skip();
          break;
        case "a":
        case "A":
          if (currentCard) playAudio(cardAudioUrl(currentCard));
          break;
        case "Escape":
          onClose();
          break;
      }
    },
    [
      isOpen,
      sessionDone,
      studyMode,
      typedResult,
      flip,
      rate,
      prev,
      skip,
      currentCard,
      onClose,
      dossierWord,
      peekKanji,
    ]
  );

  // Only the open modal listens - the page renders one (closed) modal per
  // deck tile, and they shouldn't all process every keystroke.
  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, handleKey]);

  // Reset scroll when moving to another card so long content starts at the top
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [currentIndex, sessionDone]);

  const total = cards?.length ?? 0;
  const progressPct = total > 0 ? (Math.min(currentIndex + (sessionDone ? 1 : 0), total) / total) * 100 : 0;

  // Typed-recall targets: readings for kanji/vocab; for grammar the cloze gap
  // itself (BunPro-style), also accepting its kana reading when it has kanji.
  const isGrammarCloze = currentCard?.deckType === "grammar";
  const typeTargets = useMemo(() => {
    if (studyMode !== "type" || !currentCard) return null;
    if (currentCard.deckType === "grammar") {
      const cloze = grammarCloze(currentCard.data as GrammarCardData);
      if (!cloze) return null;
      const targets = [cloze.gap];
      const ruby = furigana[cloze.gap];
      if (ruby) {
        const kana = kanaFromRubyHtml(ruby);
        if (kana && kana !== cloze.gap) targets.push(kana);
      }
      return targets;
    }
    return typingTargets(currentCard);
  }, [studyMode, currentCard, furigana]);

  // The hint stays mounted while flipped: the front face is hidden by
  // backface-visibility anyway, and dropping it mid-flip shrank the front by
  // ~24px, which re-centered (and visibly dropped) the card before it rotated.
  const faces =
    currentCard &&
    cardFaces(
      currentCard,
      furigana,
      studyMode !== "browse"
        ? typeTargets
          ? isGrammarCloze
            ? "Type the missing grammar below, or tap to reveal"
            : "Type the reading below, or tap to reveal"
          : "Tap to reveal"
        : undefined
    );

  return (
    <Transition.Root show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" open={isOpen} onClose={() => {}}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div
            className="fixed inset-0 bg-gray-500 bg-opacity-75 backdrop-blur-sm transition-opacity dark:bg-black dark:bg-opacity-80"
            onClick={onClose}
            aria-hidden="true"
          />
        </Transition.Child>

        <div className="fixed inset-0 z-50 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-0 sm:p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 translate-y-4 sm:scale-95"
              enterTo="opacity-100 translate-y-0 sm:scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 translate-y-0 sm:scale-100"
              leaveTo="opacity-0 translate-y-4 sm:scale-95"
            >
              <Dialog.Panel
                className="relative flex h-[100dvh] max-h-[100dvh] w-full max-w-2xl transform flex-col overflow-hidden border border-gray-200 bg-gray-50 text-left shadow-2xl transition-all dark:border-[#4c566a] dark:bg-[#2e3440] sm:h-[85vh] sm:max-h-[85vh] sm:rounded-2xl lg:max-w-3xl"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Header: title, mode toggle, auto-audio, close (pinned) */}
                <div className="flex-shrink-0 space-y-2 border-b border-gray-200 bg-white px-4 py-3 dark:border-[#4c566a] dark:bg-[#3b4252] sm:px-6">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="min-w-0 truncate text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
                      {title}
                    </h2>
                    <div className="flex flex-shrink-0 items-center gap-1.5">
                      {/* Study mode toggle */}
                      <div
                        className="flex items-center rounded-lg bg-gray-100 p-0.5 dark:bg-[#2e3440]"
                        role="group"
                        aria-label="Study mode"
                      >
                        {(
                          [
                            ["recall", "Recall"],
                            ["type", "Type"],
                            ["browse", "Browse"],
                          ] as const
                        ).map(([mode, label]) => (
                          <button
                            key={mode}
                            onClick={() => setStudyMode(mode)}
                            className={`rounded-md px-2 py-1 text-xs font-medium transition-colors sm:px-2.5 ${
                              studyMode === mode
                                ? "bg-white text-gray-900 shadow-sm dark:bg-[#434c5e] dark:text-[#eceff4]"
                                : "text-gray-500 hover:text-gray-700 dark:text-[#81a1c1] dark:hover:text-[#d8dee9]"
                            }`}
                            aria-pressed={studyMode === mode}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {/* Auto-audio toggle */}
                      <button
                        onClick={toggleAutoAudio}
                        className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                          autoAudio
                            ? "bg-indigo-50 text-indigo-600 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]"
                            : "text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]"
                        }`}
                        aria-label={autoAudio ? "Disable auto-play audio on reveal" : "Auto-play audio on reveal"}
                        title="Auto-play audio when the answer is revealed"
                      >
                        <SpeakerWaveIcon className="h-4 w-4" />
                      </button>
                      {/* Close */}
                      <button
                        onClick={onClose}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-xl font-bold text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:bg-[#4c566a] dark:hover:text-[#88c0d0]"
                        aria-label="Close flashcards"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  {/* Progress - the row is there while the cards load too,
                      so the card body doesn't drop 27px when they arrive */}
                  {(total > 0 || (loading && !error)) && !sessionDone && (
                    <div className="flex min-h-5 items-center gap-3">
                      <div
                        className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-[#4c566a]"
                        role="progressbar"
                        aria-label={total > 0 ? `Card ${currentIndex + 1} of ${total}` : "Loading cards"}
                      >
                        <div
                          className="h-full rounded-full bg-indigo-600 transition-all duration-300 dark:bg-[#88c0d0]"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      {lexemeProfile?.leech && (
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium ${LEECH_CHIP}`}
                          title="Leech - you keep missing this one. Try a mnemonic or an example sentence."
                        >
                          leech
                        </span>
                      )}
                      {currentCard && (() => {
                        const chip = srsStageChip(currentCard);
                        if (!chip) return null;
                        const chipCls = `inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium ${chip.cls}`;
                        // On a lesson card in Recall mode the New chip doubles
                        // as the "new cards open on" switch - it sits where
                        // the choice matters and adds nothing to the chrome.
                        if (currentIsLesson && studyMode === "recall") {
                          const answerFirst = newCardSide === "answer";
                          const label = answerFirst
                            ? "New cards open on the answer side. Switch to question first"
                            : "New cards open on the question side. Switch to answer first";
                          return (
                            <button
                              type="button"
                              onClick={() => setNewCardSide(answerFirst ? "question" : "answer")}
                              className={`${chipCls} relative transition-shadow after:absolute after:-inset-2 hover:ring-1 hover:ring-blue-300 dark:hover:ring-[#5e81ac]`}
                              title={label}
                              aria-label={label}
                            >
                              {answerFirst ? (
                                <EyeIcon className="h-3 w-3" aria-hidden />
                              ) : (
                                <EyeSlashIcon className="h-3 w-3" aria-hidden />
                              )}
                              {chip.label}
                            </button>
                          );
                        }
                        return (
                          <span className={chipCls} title="SRS stage of this card">
                            {chip.label}
                          </span>
                        );
                      })()}
                      {total > 0 && (
                        <span className="text-xs font-medium tabular-nums text-gray-500 dark:text-[#81a1c1]">
                          {Math.min(currentIndex + 1, total)} / {total}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Scrollable card body - short cards center vertically via the
                    my-auto wrapper; tall cards start at the top and scroll.
                    scrollbar-gutter keeps the gutter reserved so content that
                    grows after the reveal (lexeme strips, furigana) can't
                    reflow the card sideways by toggling the scrollbar. */}
                <div
                  ref={bodyRef}
                  className="flex-1 overflow-y-auto px-4 py-4 [scrollbar-gutter:stable] sm:px-6"
                >
                  <div className="flex min-h-full flex-col">
                    <div className="my-auto w-full">
                      <LexemeCardProvider value={lexemeCtx}>
                      {error ? (
                        <ErrorState
                          message="Failed to load flashcards"
                          onRetry={retry}
                          details={error.message}
                        />
                      ) : loading && !cards ? (
                        <LoadingState message="Loading flashcards..." type="modal" />
                      ) : sessionDone ? (
                        <SessionSummary
                          summary={summary}
                          moreWaiting={moreWaiting}
                          onContinue={continueSession}
                          onRestart={resetSession}
                          onClose={onClose}
                        />
                      ) : !currentCard ? (
                        emptyState ?? (
                          <p className="py-12 text-center text-gray-500 dark:text-[#81a1c1] italic">
                            No cards in this deck yet.
                          </p>
                        )
                      ) : studyMode !== "browse" && faces ? (
                        // Keyed per card: a fresh mount starts un-flipped with no
                        // transition, so advancing never animates through (and
                        // spoils) the next card's answer side.
                        <FlipCard
                          key={currentIndex}
                          front={faces.front}
                          back={faces.back}
                          flipped={flipped}
                          onFlip={flip}
                        />
                      ) : faces ? (
                        // Browse mode: the answer face is the complete card -
                        // rendering front + back would duplicate the prompt.
                        <div key={currentIndex}>{faces.back}</div>
                      ) : null}
                      </LexemeCardProvider>
                    </div>
                  </div>
                </div>

                {/* Footer: typed recall + rating + navigation (pinned) */}
                {!sessionDone && currentCard && !error && (
                  <div className="flex-shrink-0 space-y-2.5 border-t border-gray-200 bg-white px-4 py-3 dark:border-[#4c566a] dark:bg-[#3b4252] sm:px-6">
                    {typeTargets && (
                      <TypedRecallInput
                        key={currentIndex}
                        targets={typeTargets}
                        placeholder={
                          isGrammarCloze
                            ? "Type the missing grammar, then Enter…"
                            : "Type the reading, then Enter…"
                        }
                        onCheck={(correct) => {
                          // Objectively judged recall - production evidence
                          // (distinct from the self-rating that follows).
                          // Typed with the answer side showing, it's copying,
                          // not recall: no evidence then.
                          if (currentCard && !flipped) {
                            (correct
                              ? vocabularyActivityLogger.logQuizCorrect
                              : vocabularyActivityLogger.logQuizWrong)(
                              cardHeadword(currentCard),
                              currentCard.p_tag,
                              "production"
                            );
                          }
                          setTypedResult(correct);
                          if (!flipped) flip();
                        }}
                      />
                    )}
                    <div
                      className="flex items-center justify-center gap-2 sm:gap-3"
                      role="group"
                      aria-label="Rate this card"
                    >
                      {DIFFICULTY_OPTIONS.map((option) => {
                        const isActive = currentRating === option.value;
                        return (
                          <button
                            key={option.value}
                            onClick={() => rate(option.value as Rating)}
                            className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border-2 px-3 py-2 text-sm font-semibold transition-all duration-200 active:scale-95 sm:flex-none sm:px-8 ${
                              isActive ? option.colorActive : option.colorInactive
                            }`}
                            aria-label={`Rate as ${option.label} and go to next card`}
                          >
                            <span>{option.label}</span>
                            {isActive && <CheckCircleIcon className="h-4 w-4" aria-hidden />}
                            <kbd className="hidden rounded bg-black/5 px-1 text-[10px] font-normal dark:bg-white/10 sm:inline">
                              {option.key}
                            </kbd>
                          </button>
                        );
                      })}
                    </div>

                    {/* Navigation recedes: the rating row above is the
                        footer's focal point; the side toggle is a small
                        segmented switch (stable labels, the lit half is the
                        side you are looking at) rather than a second
                        primary button. */}
                    <div className="mx-auto flex w-full max-w-md items-center justify-between gap-2">
                      <button
                        onClick={prev}
                        disabled={currentIndex === 0}
                        className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent dark:text-[#81a1c1] dark:hover:bg-[#4c566a] dark:hover:text-[#d8dee9]"
                        aria-label="Previous card"
                        title="Previous card (←)"
                      >
                        <ArrowLeftIcon className="h-4 w-4" />
                        <span className="hidden sm:inline">Back</span>
                      </button>

                      {studyMode !== "browse" && (
                        <div
                          className="flex items-center rounded-lg bg-gray-100 p-0.5 dark:bg-[#2e3440]"
                          role="group"
                          aria-label="Card side"
                          title="Flip the card (Space)"
                        >
                          {(
                            [
                              [false, "Question"],
                              [true, "Answer"],
                            ] as const
                          ).map(([answerSide, label]) => (
                            <button
                              key={label}
                              type="button"
                              onClick={() => {
                                if (flipped !== answerSide) flip();
                              }}
                              className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] sm:px-4 ${
                                flipped === answerSide
                                  ? "bg-white text-gray-900 shadow-sm dark:bg-[#434c5e] dark:text-[#eceff4]"
                                  : "text-gray-500 hover:text-gray-700 dark:text-[#81a1c1] dark:hover:text-[#d8dee9]"
                              }`}
                              aria-pressed={flipped === answerSide}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        onClick={skip}
                        className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-[#81a1c1] dark:hover:bg-[#4c566a] dark:hover:text-[#d8dee9]"
                        aria-label={studyMode === "browse" ? "Next card" : "Skip card without rating"}
                        title={studyMode === "browse" ? "Next card (→)" : "Skip without rating (→)"}
                      >
                        <span className="hidden sm:inline">{studyMode === "browse" ? "Next" : "Skip"}</span>
                        <ArrowRightIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Word dossier popover - opened from the state dot on a card
                    back; small-scale modal-recipe overlay inside the panel. */}
                {dossierWord && (
                  <div
                    className="absolute inset-0 z-20 flex items-center justify-center p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Word details"
                  >
                    <div
                      className="absolute inset-0 bg-gray-500 bg-opacity-75 dark:bg-black dark:bg-opacity-80 transition-opacity"
                      onClick={() => setDossierWord(null)}
                      aria-hidden="true"
                    />
                    <div className="relative max-h-full overflow-y-auto">
                      <LexemeDossier word={dossierWord} lang={lexeme.lang} onClose={() => setDossierWord(null)} />
                    </div>
                  </div>
                )}

                {/* Kanji peek - opened from a kanji chip on a vocabulary
                    back; keeps the session alive where the old chip link
                    navigated the whole page away. */}
                {peekKanji && (
                  <div
                    className="absolute inset-0 z-20 flex items-center justify-center p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-label="Kanji details"
                  >
                    <div
                      className="absolute inset-0 bg-gray-500 bg-opacity-75 transition-opacity dark:bg-black dark:bg-opacity-80"
                      onClick={() => setPeekKanji(null)}
                      aria-hidden="true"
                    />
                    <div className="relative max-h-full overflow-y-auto">
                      <KanjiPeek character={peekKanji} onClose={() => setPeekKanji(null)} />
                    </div>
                  </div>
                )}
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition.Root>
  );
}

function SessionSummary({
  summary,
  moreWaiting = 0,
  onContinue,
  onRestart,
  onClose,
}: {
  summary: { total: number; rated: Record<Rating, number>; skipped: number };
  /** Due cards still waiting beyond this session (0 = all caught up). */
  moreWaiting?: number;
  onContinue?: () => void;
  onRestart: () => void;
  onClose: () => void;
}) {
  const reviewed = summary.rated.easy + summary.rated.medium + summary.rated.hard;
  // W6.1 recap data: the due forecast re-renders when the session-end
  // refreshSrsDue() settles; the streak line appears once refreshStreak()
  // (chained after track-activity in useReviewSession) confirms today's credit.
  const { data: srsDue } = useSrsDue();
  const { data: streak } = useStreak();
  const next24h = srsDue?.forecast?.next24h;
  // Approximate SRS movement, derived from ratings - the flashcard POST
  // returns no new stage. Easy/Medium advance a stage, Hard drops/lapses.
  const movedUp = summary.rated.easy + summary.rated.medium;
  const movedDown = summary.rated.hard;
  const accuracy = reviewed > 0 ? Math.round((movedUp / reviewed) * 100) : 0;

  // W6.2: one achievement check per completed session (this component only
  // mounts when a session ends).
  const { showToast } = useToast();
  const achievementsChecked = useRef(false);
  useEffect(() => {
    if (achievementsChecked.current) return;
    achievementsChecked.current = true;
    notifyNewAchievements(showToast);
  }, [showToast]);

  // §4 decay suggestion: one fetch per session end. Words the user marked
  // known but keeps looking up - offered as a *suggestion* only (demotion is
  // always the user's explicit choice, never automatic). Hidden while
  // anonymous (401 → catch) or when nothing has decayed.
  const { user } = useUser();
  const decayUserId = user?.sub || "";
  const [decayed, setDecayed] = useState<
    { word: string; lookups: number; lastLookup: string | null }[]
  >([]);
  const [demoting, setDemoting] = useState(false);
  const [demoted, setDemoted] = useState(false);
  const decayFetched = useRef(false);
  useEffect(() => {
    if (decayFetched.current) return;
    decayFetched.current = true;
    makeAuthedRequest("GET", "/f-api/v1/decayed-words?limit=20")
      .then((res) => {
        const rows = Array.isArray(res?.words) ? res.words : [];
        setDecayed(rows.slice(0, 3));
      })
      .catch(() => {
        /* anonymous or endpoint unavailable → line stays hidden */
      });
  }, []);

  const demoteDecayed = async () => {
    if (demoting || !decayUserId || decayed.length === 0) return;
    setDemoting(true);
    try {
      // Same user-vocabulary mechanism as the harvest card: status "seen"
      // moves them back to learning and updates coverage everywhere.
      for (const d of decayed) {
        await makeAuthedRequest("POST", userVocabUrl, {
          userId: decayUserId,
          original: d.word,
          dictionary: d.word,
          furigana: "",
          status: "seen",
        });
      }
      notifyWordStatusWritten();
      showToast({
        type: "success",
        message: `${decayed.length} ${decayed.length === 1 ? "word" : "words"} moved back to learning`,
        description: "Marked as seen - they'll count as learning until you re-confirm them.",
        duration: 7000,
      });
      setDemoted(true);
    } catch {
      showToast({
        type: "error",
        message: "Could not update words",
        description: "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setDemoting(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center gap-5 py-10 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-50 dark:bg-[#a3be8c]/30">
        <CheckCircleIcon className="h-9 w-9 text-green-600 dark:text-[#a3be8c]" />
      </div>
      <div>
        <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">Session complete</h3>
        <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
          You rated {reviewed} of {summary.total} cards.
        </p>
      </div>

      <div className="grid w-full max-w-xs grid-cols-2 gap-2 text-xs">
        <div className="rounded bg-green-50 p-2 dark:bg-[#a3be8c]/30">
          <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Easy:</span>{" "}
          <span className="dark:text-[#d8dee9]">{summary.rated.easy}</span>
        </div>
        <div className="rounded bg-yellow-50 p-2 dark:bg-[#ebcb8b]/30">
          <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Medium:</span>{" "}
          <span className="dark:text-[#d8dee9]">{summary.rated.medium}</span>
        </div>
        <div className="rounded bg-red-50 p-2 dark:bg-[#bf616a]/20">
          <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Hard:</span>{" "}
          <span className="dark:text-[#d8dee9]">{summary.rated.hard}</span>
        </div>
        <div className="rounded bg-blue-50 p-2 dark:bg-[#5e81ac]/30">
          <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Skipped:</span>{" "}
          <span className="dark:text-[#d8dee9]">{summary.skipped}</span>
        </div>
        {reviewed > 0 && (
          <>
            <div className="rounded bg-purple-50 p-2 dark:bg-[#b48ead]/30">
              <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Accuracy:</span>{" "}
              <span className="dark:text-[#d8dee9]">{accuracy}%</span>
            </div>
            <div
              className="rounded bg-orange-50 p-2 dark:bg-[#d08770]/30"
              title="Approximate - derived from your ratings (Easy/Medium move a card up, Hard drops it)"
            >
              <span className="font-semibold text-gray-900 dark:text-[#eceff4]">SRS:</span>{" "}
              <span className="dark:text-[#d8dee9]">≈ ↑{movedUp} ↓{movedDown}</span>
            </div>
          </>
        )}
      </div>

      {(typeof next24h === "number" ||
        (streak?.todayCredited && (streak?.currentStreak ?? 0) > 0)) && (
        <div className="space-y-1.5">
          {typeof next24h === "number" && (
            <p className="flex items-center justify-center gap-1.5 text-sm text-gray-600 dark:text-[#d8dee9]">
              <ClockIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" aria-hidden />
              Next reviews: {next24h.toLocaleString()} in the next 24h
            </p>
          )}
          {streak?.todayCredited && (streak?.currentStreak ?? 0) > 0 && (
            <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-sm font-medium text-gray-900 dark:text-[#eceff4]">
              <FireIcon className="h-4 w-4 text-yellow-400 dark:text-[#ebcb8b]" aria-hidden />
              Day {streak.currentStreak} secured
            </p>
          )}
        </div>
      )}

      {/* §4 decay suggestion - known words the lookup log says are fading */}
      {decayed.length > 0 && !demoted && (
        <div className="w-full max-w-xs space-y-1.5">
          <p className="text-xs italic text-gray-500 dark:text-[#81a1c1]">
            Fading? You&apos;ve looked these up since marking them known
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {decayed.map((d) => (
              <span
                key={d.word}
                lang="ja"
                title={`Looked up ${d.lookups}× in the last 30 days`}
                className="inline-flex items-center rounded-md bg-yellow-50 px-2 py-0.5 text-sm text-gray-900 dark:bg-[#ebcb8b]/30 dark:text-[#eceff4]"
              >
                {d.word}
                <span className="ml-1 text-xs text-gray-500 dark:text-[#81a1c1]">
                  ×{d.lookups}
                </span>
              </span>
            ))}
            <button
              type="button"
              onClick={demoteDecayed}
              disabled={demoting || !decayUserId}
              title={
                !decayUserId
                  ? "Not ready yet"
                  : "Move these back to learning (marks them seen - your choice, never automatic)"
              }
              className="text-xs text-indigo-600 transition-colors hover:text-indigo-800 disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]"
            >
              {demoting ? "Reviewing…" : "Review →"}
            </button>
          </div>
        </div>
      )}

      {moreWaiting > 0 && onContinue && (
        <button
          onClick={onContinue}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1]"
        >
          <BoltIcon className="h-4 w-4" />
          {moreWaiting.toLocaleString()} more waiting - keep going?
        </button>
      )}

      <div className="flex items-center gap-3">
        <button
          onClick={onRestart}
          className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-[#4c566a] dark:bg-[#434c5e] dark:text-[#eceff4] dark:hover:bg-[#4c566a]"
        >
          <ArrowPathIcon className="h-4 w-4" />
          Study again
        </button>
        <button
          onClick={onClose}
          className="inline-flex items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 dark:bg-[#5e81ac] dark:hover:bg-[#81a1c1]"
        >
          Done
        </button>
      </div>
    </div>
  );
}
