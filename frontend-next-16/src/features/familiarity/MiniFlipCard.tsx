"use client";

/**
 * MiniFlipCard - the quick_vocab flip mechanic as a portable micro-interaction.
 *
 * Rendered at the top of the shared word-analysis panel (parser text mode,
 * epub docked sidebar, YouTube player panel): tap any token and the first
 * thing you see is YOUR card for that word - same 3D flip, same heat tint,
 * same green known-check, feeding the same vocabularyData store the
 * quick_vocab page uses (key = dictionary form, matching its Tanos keys).
 *
 * A flip increments flipCount (never writing jlptLevel/sTag - same
 * no-regression rule as quick_vocab plain flips), bumps the lifetime/daily
 * flip counters and logs card_flip. The known-check writes the blob locally
 * and delegates server persistence to the panel's existing markStatus flow
 * (which logs marked_known once - no double emit). Works logged-out with
 * pure-local writes.
 */

import React, { useEffect, useRef, useState } from "react";
import { CheckCircleIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon as CheckCircleSolidIcon } from "@heroicons/react/24/solid";
import { jpVocabStore } from "@/app/japanese/quick_vocab/vocabStore";
import { playWordAudio, bumpGlobalClicks, bumpDailyCounter } from "@/app/japanese/quick_vocab/helpers";
import { vocabularyActivityLogger } from "@/utils/vocabularyActivityLogger";
import { lookupVocabulary } from "@/features/parser/vocabLookup";
import { familiarityTint } from "./heat";
import { flushBlobPush, scheduleBlobPush } from "./blobSync";

interface MiniFlipCardProps {
  /** Surface form as encountered in the text. */
  word: string;
  /** Dictionary form - the flip-store key (falls back to `word`). */
  dictionary?: string;
  furigana?: string;
  /** Card language: routes the flip store, blob push and audio. */
  lang?: "ja";
  /** Pre-supplied meaning; when present the jp dictionary fetch is skipped. */
  gloss?: { gloss: string[]; reading?: string };
  /** The panel's declared status - renders the check as already-known. */
  declaredKnown?: boolean;
  /** Panel persist flow for a known-mark (server write + toast). */
  onMarkKnown?: () => void;
  /** Skip the word-panel wrapper chrome (grid/rail placements). */
  bare?: boolean;
  /**
   * Card height. Phone panels pass a shorter card (shorter again in landscape,
   * where the whole sheet is only ~200px tall) so the touch targets below it
   * can reach 44px without pushing the meaning off screen.
   */
  heightClass?: string;
  /** Activity-log source tag (e.g. "quick_vocab" when embedded in that page's
   *  media deck) - keeps the leaderboard's per-surface flip boards accurate. */
  source?: string;
  /** "answer": no flip - the meaning shows at once, right under the word
   *  (the immersion word card: a lookup mid-video wants the answer, not a
   *  self-test). Nothing is flipped, so no flip is counted. */
  variant?: "flip" | "answer";
  /** Answer variant: the word + reading line. Off when the host's own
   *  header already shows the word (desktop side panel). */
  showWord?: boolean;
}

// Session gloss cache - reflips and revisits don't refetch.
interface GlossEntry {
  gloss: string[];
  /** Dictionary-form kana reading - the token's furigana is the SURFACE
   *  reading (いき for 行き) and must not be shown over the base form. */
  reading?: string;
}
const glossCache = new Map<string, GlossEntry>();

const MiniFlipCard: React.FC<MiniFlipCardProps> = ({
  word,
  dictionary,
  furigana,
  lang = "ja",
  gloss: glossProp,
  declaredKnown = false,
  onMarkKnown,
  bare = false,
  heightClass = "h-[5.5rem]",
  source,
  variant = "flip",
  showWord = true,
}) => {
  const key = dictionary || word;
  const cacheKey = `${lang}:${key}`;
  // Both instances share one hook implementation, so the call structure is
  // stable across renders even though the store object differs by lang.
  const store = jpVocabStore;
  const card = store.useCard(key);
  const [isFlipped, setIsFlipped] = useState(false);
  const [gloss, setGloss] = useState<GlossEntry | null>(
    glossProp ?? glossCache.get(cacheKey) ?? null
  );
  // 'missing' = the dictionary answered and has no entry; 'error' = the
  // lookup itself failed (timeout, network, 5xx). They must not read the same:
  // telling a learner a word is not in the dictionary when the request merely
  // timed out is wrong information.
  const [failure, setFailure] = useState<'none' | 'missing' | 'error'>('none');
  const fetchedRef = useRef(false);
  // The key this component is currently showing - a response that arrives
  // after the learner has tapped a different word must be dropped, not
  // painted onto the new word.
  const currentKeyRef = useRef(cacheKey);

  // New word selected → fresh face
  useEffect(() => {
    currentKeyRef.current = cacheKey;
    setIsFlipped(false);
    setGloss(glossProp ?? glossCache.get(cacheKey) ?? null);
    setFailure('none');
    fetchedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);

  // The answer card fetches its meaning up front - there is nothing to flip.
  const [showAllGlosses, setShowAllGlosses] = useState(false);
  useEffect(() => {
    setShowAllGlosses(false);
    if (variant === "answer") void fetchGloss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, variant]);

  const flipCount = card?.flipCount ?? 0;
  const isKnown = (card?.isKnown ?? false) || declaredKnown;

  const heatPalette =
    typeof window !== "undefined"
      ? window.localStorage.getItem("quickVocabHeatPalette") || "spectrum"
      : "spectrum";
  const heatStrength =
    typeof window !== "undefined"
      ? window.localStorage.getItem("quickVocabHeatStrength") || "normal"
      : "normal";
  const tint = familiarityTint(flipCount, heatPalette, heatStrength);

  const fetchGloss = async () => {
    // A supplied gloss prop wins over the dictionary.
    if (glossProp) return;
    if (fetchedRef.current || glossCache.has(cacheKey)) return;
    fetchedRef.current = true;
    setFailure('none');

    const myKey = cacheKey;

    // The word panel below this card asks for the same word WITH the token's
    // reading; going through the shared lookup means both share one request.
    // Timeout and retry live in that module - a lookup that never answers used
    // to leave this card on "Loading…" forever.
    const surfaceReading = furigana && furigana !== "*" ? furigana : "";
    const attempts = surfaceReading ? [surfaceReading, undefined] : [undefined];

    let sawMissing = false;
    for (const attempt of attempts) {
      const result = await lookupVocabulary(key, attempt);
      if (currentKeyRef.current !== myKey) return; // word changed under us
      if (result.ok) {
        const entry: GlossEntry = {
          gloss: result.data?.englishTranslations || [],
          reading:
            typeof result.data?.hiragana === "string" && result.data.hiragana !== "-"
              ? result.data.hiragana
              : undefined,
        };
        glossCache.set(cacheKey, entry);
        setGloss(entry);
        return;
      }
      if (result.notFound) sawMissing = true;
    }

    if (currentKeyRef.current !== myKey) return;
    // Nothing answered: allow a later reveal to try again.
    fetchedRef.current = false;
    setFailure(sawMissing ? 'missing' : 'error');
  };

  const handleFlip = () => {
    const revealing = !isFlipped;
    setIsFlipped(revealing);
    if (revealing) {
      if (typeof navigator !== "undefined") navigator.vibrate?.(10);
      // Same write rules as a quick_vocab plain flip: count + revisit-day
      // streak, never jlptLevel/sTag (cross-level no-regression rule).
      const prev = store.getCard(key);
      const today = new Date().toDateString();
      store.updateCard(key, {
        flipCount: (prev?.flipCount ?? 0) + 1,
        ...(prev?.lastFlipDate !== today
          ? { streak: (prev?.streak ?? 0) + 1, lastFlipDate: today }
          : {}),
      });
      bumpGlobalClicks();
      vocabularyActivityLogger.logCardFlip(key, card?.jlptLevel ?? "", { source, lang });
      scheduleBlobPush(lang);
      void fetchGloss();
    }
  };

  const handleMarkKnown = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isKnown) return;
    const wasKnown = store.getCard(key)?.isKnown ?? false;
    store.updateCard(key, { isKnown: true });
    if (!wasKnown) bumpDailyCounter("known", 1);
    // A knowledge write: push now and tell every knowledge cache.
    void flushBlobPush(lang);
    onMarkKnown?.();
  };

  const handleAudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    
    playWordAudio("", key);
  };

  const knownButton = (
    <button
      type="button"
      onClick={handleMarkKnown}
      aria-label={isKnown ? "Known" : "Mark as known"}
      title={isKnown ? "You know this word" : "Mark as known"}
      className={`p-1 rounded-md transition-colors ${
        isKnown
          ? "text-green-500 dark:text-[#a3be8c]"
          : "text-gray-300 dark:text-[#4c566a] hover:text-green-500 dark:hover:text-[#a3be8c]"
      }`}
    >
      {isKnown ? (
        <CheckCircleSolidIcon className="w-5 h-5" aria-hidden="true" />
      ) : (
        <CheckCircleIcon className="w-5 h-5" aria-hidden="true" />
      )}
    </button>
  );

  // The token's furigana is the SURFACE reading (いき for 行き); it only fits
  // the card when the card face IS the surface form. For conjugated tokens
  // the base-form reading arrives with the gloss fetch.
  const surfaceFuriValid = furigana && furigana !== "*" && furigana !== key && key === word;
  const frontReading = surfaceFuriValid ? furigana : gloss?.reading && gloss.reading !== key ? gloss.reading : "";
  const backReading = gloss?.reading ?? (surfaceFuriValid ? furigana : "");

  if (variant === "answer") {
    // The first few senses at a glance; the rest one tap away, never dropped.
    const senses = gloss?.gloss ?? [];
    const shown = showAllGlosses ? senses : senses.slice(0, 4);
    const more = senses.length - shown.length;
    const reading = frontReading || (gloss?.reading && gloss.reading !== key ? gloss.reading : "");
    return (
      // Without the word line this block continues the side panel's header
      // (24px inset); in the phone sheet it sits under the sentence (16px).
      <div className={bare ? "" : `${showWord ? "px-4" : "px-6"} pb-3 bg-gray-50 dark:bg-nord1`}>
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            {showWord && (
              <p className="flex items-baseline flex-wrap gap-x-2 pt-1">
                <span className="text-2xl font-semibold text-gray-900 dark:text-[#eceff4] subtitle-cjk" lang={lang}>{key}</span>
                {reading && <span className="text-sm text-gray-500 dark:text-[#81a1c1]">{reading}</span>}
              </p>
            )}
            {/* Three rows reserved (what four senses usually take): the
                meaning arrives after the card opens, and at one row of
                "Loading…" it pushed the status buttons down under the thumb. */}
            <div className="min-h-[4.125rem] text-base leading-snug">
              {shown.length > 0 ? (
                <p className="text-gray-800 dark:text-[#d8dee9]">
                  {shown.join(", ")}
                  {more > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllGlosses(true)}
                      className="ml-1.5 text-sm text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                    >
                      +{more} more
                    </button>
                  )}
                </p>
              ) : failure === "error" ? (
                <button
                  type="button"
                  onClick={() => void fetchGloss()}
                  className="text-sm italic text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                >
                  Couldn&apos;t load the meaning - tap to retry
                </button>
              ) : failure === "missing" || (gloss && senses.length === 0) ? (
                <p className="text-sm italic text-gray-400 dark:text-[#81a1c1]">No dictionary entry</p>
              ) : (
                <p className="text-sm text-gray-400 dark:text-[#81a1c1]">Loading…</p>
              )}
            </div>
          </div>
          <div className={`flex items-center -mr-1.5 ${showWord ? "pt-1.5" : ""}`}>
            <button
              type="button"
              onClick={handleAudio}
              aria-label="Play audio"
              title="Play audio"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              <SpeakerWaveIcon className="w-5 h-5" aria-hidden="true" />
            </button>
            {knownButton}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={bare ? "" : "px-3 pt-2 bg-gray-50 dark:bg-nord1"}>
      <div className={`${heightClass} [perspective:600px]`}>
        <div
          role="button"
          tabIndex={0}
          aria-label={isFlipped ? "Flip back to the word" : "Flip to see the meaning"}
          onClick={handleFlip}
          onKeyDown={(e) => {
            // Bubbled keydown from the nested audio/known buttons must keep
            // its default click activation - only flip on the card itself.
            if (e.target !== e.currentTarget) return;
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              handleFlip();
            }
          }}
          className={`relative w-full h-full cursor-pointer transition-transform duration-300 [transform-style:preserve-3d] ${
            isFlipped ? "[transform:rotateY(180deg)]" : ""
          }`}
        >
          {/* Front - the word, carrying its familiarity heat. The hidden
              face is aria-hidden + pointer-events-none so its buttons leave
              the a11y tree and hit-test path while rotated away. */}
          <div
            aria-hidden={isFlipped}
            className={`absolute inset-0 [backface-visibility:hidden] rounded-lg border border-gray-200 dark:border-nord3 bg-white dark:bg-nord2 overflow-hidden ${
              isFlipped ? "pointer-events-none" : ""
            }`}
          >
            {tint && <div className="absolute inset-0 pointer-events-none" style={{ backgroundColor: tint }} />}
            <div className="relative h-full flex items-center justify-center px-10">
              <ruby className="text-2xl text-gray-900 dark:text-nord6 subtitle-cjk">
                {key}
                {frontReading && <rt className="text-[0.55em] text-gray-400 dark:text-[#81a1c1]">{frontReading}</rt>}
              </ruby>
            </div>
            {flipCount > 1 && (
              <span className="absolute top-1.5 left-2 text-[10px] tabular-nums text-gray-400 dark:text-[#81a1c1]">
                {flipCount}×
              </span>
            )}
            <span className="absolute top-1 right-1.5">{knownButton}</span>
          </div>

          {/* Back - meaning + reading + audio */}
          <div
            aria-hidden={!isFlipped}
            className={`absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)] rounded-lg border border-gray-200 dark:border-nord3 bg-white dark:bg-nord2 overflow-hidden ${
              !isFlipped ? "pointer-events-none" : ""
            }`}
          >
            {tint && <div className="absolute inset-0 pointer-events-none" style={{ backgroundColor: tint }} />}
            <div className="relative h-full flex flex-col items-center justify-center px-10 text-center gap-0.5">
              {gloss === null && failure === 'none' ? (
                <span className="text-xs text-gray-400 dark:text-[#81a1c1]">Loading…</span>
              ) : failure === 'error' ? (
                <span className="text-xs italic text-gray-400 dark:text-[#81a1c1]">
                  Lookup failed - flip again to retry
                </span>
              ) : gloss && gloss.gloss.length > 0 ? (
                <span className="text-sm text-gray-700 dark:text-[#d8dee9] line-clamp-2">
                  {gloss.gloss.slice(0, 3).join("; ")}
                </span>
              ) : (
                <span className="text-xs italic text-gray-400 dark:text-[#81a1c1]">No dictionary entry</span>
              )}
              {backReading && <span className="text-xs text-gray-400 dark:text-[#81a1c1]">{backReading}</span>}
            </div>
            <button
              type="button"
              onClick={handleAudio}
              aria-label="Play audio"
              className="absolute top-1.5 left-1.5 p-1 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              <SpeakerWaveIcon className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="absolute top-1 right-1.5">{knownButton}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MiniFlipCard;
