"use client";

import { useState } from "react";
import parse from "html-react-parser";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import CardFace from "../CardFace";
import AudioButton from "../AudioButton";
import StrokeOrder from "@/components/StrokeOrder";
import KanjiMnemonic from "@/features/kanji-pages/KanjiMnemonic";
import { LexemeStateDot, PersonalSentence } from "../useLexemeContext";
import { KanjiCardData } from "../types";

interface KanjiFaceProps {
  card: KanjiCardData;
  furigana: Record<string, string>;
  hint?: string;
}

const STROKE_ORDER_KEY = "hanabira.flashcards.kanjiStrokeOrder";

export function KanjiFront({ card, hint }: KanjiFaceProps) {
  return (
    <CardFace centered hint={hint}>
      <span
        className="font-jp font-bold leading-none text-gray-900 dark:text-[#eceff4]"
        style={{ fontSize: "clamp(6rem, 22vw, 9rem)" }}
        lang="ja"
      >
        {card.kanji}
      </span>
    </CardFace>
  );
}

/** Stroke order on request: the diagram cost every kanji card 174px of a
 *  phone screen. Opening it once keeps it open on later cards. Read in the
 *  initializer, not an effect: the review modal only renders client-side,
 *  and an effect would pop the diagram in after the card painted. */
function StrokeOrderToggle({ character }: { character: string }) {
  const [open, setOpen] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(STROKE_ORDER_KEY) === "open";
    } catch {
      return false; // private mode: stays closed
    }
  });
  const toggle = () => {
    setOpen((was) => {
      try {
        localStorage.setItem(STROKE_ORDER_KEY, was ? "closed" : "open");
      } catch {
        /* the choice just isn't remembered */
      }
      return !was;
    });
  };
  return (
    <div data-no-flip className="flex flex-col items-center">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-500 transition-colors hover:text-gray-700 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]"
      >
        Stroke order
        <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="flex min-h-[174px] items-center justify-center">
          <StrokeOrder character={character} size={120} />
        </div>
      )}
    </div>
  );
}

export function KanjiBack({ card, furigana }: KanjiFaceProps) {
  const meanings = (card.meanings ?? []).slice(0, 3).join(", ");
  const single = Boolean(card.kanji) && card.kanji.length === 1;
  return (
    <CardFace>
      {/* The answer: glyph, meaning, reading. The back is also the whole card
          in browse mode, so the kanji stays prominent. */}
      <div className="flex flex-col items-center gap-2">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {/* The state dot hangs off the glyph, not the row: as its own flex
              item it added a gap and shifted the row when it appeared. */}
          <span className="font-jp text-6xl font-bold text-gray-900 dark:text-[#eceff4] sm:text-7xl" lang="ja">
            {card.kanji}
            <LexemeStateDot />
          </span>
          {card.reading && (
            <div className="flex items-center gap-2 rounded-md bg-blue-50 px-3 py-2 dark:bg-[#5e81ac]/30">
              <span className="font-jp text-2xl text-gray-900 dark:text-[#eceff4]" lang="ja">
                {furigana[card.reading] ? parse(furigana[card.reading]) : card.reading}
              </span>
              <AudioButton src={card.k_audio} label="Play kanji reading" size="sm" />
            </div>
          )}
        </div>
        {meanings && (
          <p className="text-center text-lg font-medium text-gray-700 dark:text-[#d8dee9]">{meanings}</p>
        )}
      </div>

      {/* How to remember it - the story, built from named parts */}
      {card.mnemonic_meaning && (
        <KanjiMnemonic meaning={card.mnemonic_meaning} reading={card.mnemonic_reading} parts={card.parts} />
      )}

      {/* Personal (mined) sentence outranks the canned example below */}
      <PersonalSentence />

      {/* Example usage */}
      {card.exampleWord && (
        <div className="flex items-center justify-center gap-3 rounded-md bg-green-50 p-3 dark:bg-[#a3be8c]/30">
          <div className="flex-1 space-y-1 text-center">
            {/* leading-[1.7] reserves room for async ruby annotations (no shift) */}
            <div className="font-jp break-words text-2xl font-bold leading-[1.7] text-gray-900 dark:text-[#eceff4]" lang="ja">
              {furigana[card.exampleWord] ? parse(furigana[card.exampleWord]) : card.exampleWord}
            </div>
            {card.exampleReading && (
              <div className="font-jp text-sm text-gray-700 dark:text-[#d8dee9]" lang="ja">
                {card.exampleReading}
              </div>
            )}
            {card.translation && (
              <p className="text-sm italic text-gray-600 dark:text-[#d8dee9]">{card.translation}</p>
            )}
          </div>
          <AudioButton src={card.audio} label="Play example word" size="sm" />
        </div>
      )}

      {(single || card.queued_word) && (
        <div className="flex flex-col items-center gap-1">
          {single && <StrokeOrderToggle character={card.kanji} />}
          {card.queued_word && card.queued_word !== card.kanji && (
            <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
              Saved from <span lang="ja" className="font-jp text-gray-700 dark:text-[#d8dee9]">{card.queued_word}</span>
            </p>
          )}
        </div>
      )}
    </CardFace>
  );
}
