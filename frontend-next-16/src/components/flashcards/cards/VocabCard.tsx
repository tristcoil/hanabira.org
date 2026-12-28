"use client";

import { useState } from "react";
import parse from "html-react-parser";
import { ChevronDownIcon, ChevronUpIcon } from "@heroicons/react/24/solid";
import CardFace from "../CardFace";
import AudioButton from "../AudioButton";
import ImageLightbox from "@/components/ui/ImageLightbox";
import {
  InContextSentence,
  LexemeStateDot,
  PersonalSentence,
  useOpenKanji,
} from "../useLexemeContext";
import { SentenceData, VocabCardData } from "../types";
import KanjiStatusRow from "@/features/coverage/KanjiStatusRow";
import WordPitch from "@/components/WordPitch";
import { htmlLang, parseStudyLang, type StudyLang } from "@/lib/studyLang";

const HAS_KANJI = /[\u3400-\u4dbf\u4e00-\u9fff々]/;

/** The card's language - mining decks say "jp". */
const cardLang = (lang?: string): StudyLang => parseStudyLang(lang) ?? "ja";

interface VocabFaceProps {
  card: VocabCardData;
  furigana: Record<string, string>;
  /** The deck's language tag ("jp"). */
  lang?: string;
  hint?: string;
}

export function VocabFront({ card, lang, hint }: VocabFaceProps) {
  const kind = cardLang(lang);
  return (
    <CardFace centered hint={hint}>
      {/* No furigana on the front - the reading is part of the answer.
          Audio sits below the word so the word itself stays optically centered. */}
      {(
        <span
          className="font-jp w-full break-words text-center font-bold leading-tight text-gray-900 dark:text-[#eceff4]"
          style={{ fontSize: "clamp(2.5rem, 9vw, 4rem)" }}
          lang={htmlLang(kind)}
        >
          {card.vocabulary_original}
        </span>
      )}
      <div className="flex items-center gap-2">
        {card.word_type && (
          <span className="inline-flex items-center rounded-md bg-gray-50 px-2.5 py-0.5 text-xs font-medium text-gray-500 dark:bg-[#2e3440] dark:text-[#81a1c1]">
            {card.word_type}
          </span>
        )}
        <AudioButton src={card.vocabulary_audio} label="Play word pronunciation" size="sm" />
      </div>
    </CardFace>
  );
}

export function VocabBack({ card, furigana, lang }: VocabFaceProps) {
  const kind = cardLang(lang);
  const openKanji = useOpenKanji();
  
  const hasSentences = Boolean(card.sentences?.length);
  return (
    <CardFace>
      <div className="w-full space-y-2 text-center">
        {/* The furigana arrives async; until it does, an invisible one-kana
            ruby holds its row (leading alone left the line 15px short, so
            the card grew when the readings landed). One kana stays narrower
            than the glyphs, so the placeholder never widens the word. */}
        <div
          className="font-jp break-words text-3xl font-bold leading-[1.7] text-gray-900 dark:text-[#eceff4] sm:text-4xl"
          lang={"ja"}
        >
          {furigana[card.vocabulary_original] ? (
            parse(furigana[card.vocabulary_original])
          ) : HAS_KANJI.test(card.vocabulary_original) ? (
            <ruby>
              {card.vocabulary_original}
              <rt className="invisible" aria-hidden>
                あ
              </rt>
            </ruby>
          ) : (
            card.vocabulary_original
          )}
          <LexemeStateDot />
        </div>
        {(
          // Reading + audio share one line (audio is the reading, spoken).
          // The plain reading holds the line while the pitch accent loads, so
          // the card doesn't grow (and jump) when it arrives. A kana-only
          // headword already is its reading - no plain repeat for it.
          <div className="flex items-center justify-center gap-1 text-base text-gray-500 dark:text-[#81a1c1]">
            <WordPitch
              word={card.vocabulary_original}
              reading={card.vocabulary_simplified}
              fallback={
                card.vocabulary_simplified && HAS_KANJI.test(card.vocabulary_original) ? (
                  // Same box as PitchAccent, "[0]" included (invisible), so
                  // the audio button beside it doesn't slide when it lands.
                  <span className="inline-flex items-baseline gap-1">
                    <span className="font-jp inline-flex" lang="ja">
                      <span className="border-t-[1.5px] border-transparent pt-px">{card.vocabulary_simplified}</span>
                    </span>
                    <span className="invisible text-[0.7em]" aria-hidden>
                      [0]
                    </span>
                  </span>
                ) : null
              }
              className="font-jp"
            />
            <AudioButton src={card.vocabulary_audio} label="Play word pronunciation" size="sm" />
          </div>
        )}
        {card.vocabulary_english && (
          <div className="break-words text-lg text-gray-700 dark:text-[#d8dee9] sm:text-xl">
            {card.vocabulary_english}
          </div>
        )}
        
        {/* Per-kanji knowledge chips; data-no-flip keeps chip taps from
            flipping the card, and the peek callback keeps them from
            navigating out of the session. */}
        {(
          <div data-no-flip className="flex justify-center">
            <KanjiStatusRow
              word={card.vocabulary_original}
              label=""
              onKanjiClick={openKanji}
            />
          </div>
        )}
      </div>

      {/* Personal (mined) sentence outranks the canned examples below */}
      <PersonalSentence hideIfIn={card.sentences?.map((s) => s.sentence_original)} />
      {/* No mined sentence → best i+1 sentence from the tokenized bank */}
      <InContextSentence hideIfIn={card.sentences?.map((s) => s.sentence_original)} />

      {hasSentences && (
        <>
          <div className="w-full border-t border-gray-200 dark:border-[#4c566a]" />
          <div className="w-full space-y-3">
            {card.sentences.slice(0, 3).map((sentence, i) => (
              <SentenceRow key={i} sentence={sentence} furigana={furigana} lang={kind} />
            ))}
          </div>
        </>
      )}
    </CardFace>
  );
}

function SentenceRow({
  sentence,
  furigana,
  lang,
}: {
  sentence: SentenceData;
  furigana: Record<string, string>;
  lang: StudyLang;
}) {
  const [showRomaji, setShowRomaji] = useState(false);
  const ruby = lang === "ja" ? furigana[sentence.sentence_original] : undefined;
  const romajiLabel = "romaji";
  return (
    <div className="rounded-md bg-gray-50 p-3 dark:bg-[#2e3440]">
      <div className="flex items-start gap-2">
        <AudioButton src={sentence.sentence_audio} label="Play sentence audio" size="sm" />
        <div className="min-w-0 flex-1 space-y-1">
          {/* leading-loose reserves room for async ruby annotations (no shift) */}
          <div
            className={`${"font-jp "}break-words text-base leading-loose text-gray-900 dark:text-[#eceff4]`}
            lang={htmlLang(lang)}
          >
            {ruby ? parse(ruby) : sentence.sentence_original}
          </div>
          {sentence.sentence_english && (
            <div className="break-words text-sm italic text-gray-600 dark:text-[#d8dee9]">
              {sentence.sentence_english}
            </div>
          )}
          {showRomaji && sentence.sentence_romaji && (
            <div className="break-words text-xs text-gray-500 dark:text-[#81a1c1]">
              {sentence.sentence_romaji}
            </div>
          )}
        </div>
        {sentence.sentence_romaji && (
          <button
            type="button"
            onClick={() => setShowRomaji((v) => !v)}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:bg-[#4c566a] dark:hover:text-[#88c0d0]"
            aria-label={showRomaji ? `Hide ${romajiLabel}` : `Show ${romajiLabel}`}
          >
            {showRomaji ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
          </button>
        )}
      </div>
      {sentence.sentence_picture && (
        <div data-no-flip>
          {/* min-h reserves space while the scene screenshot loads */}
          <ImageLightbox
            src={sentence.sentence_picture}
            containerClassName="mt-2 min-h-[8rem] rounded-lg overflow-hidden border border-gray-200 dark:border-[#4c566a] bg-black/5 dark:bg-black/20"
            className="w-full max-h-48 object-contain"
          />
        </div>
      )}
    </div>
  );
}
