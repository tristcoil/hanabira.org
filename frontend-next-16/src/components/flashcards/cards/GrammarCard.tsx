"use client";

import { useState } from "react";
import parse from "html-react-parser";
import { ChevronDownIcon, ChevronUpIcon, LightBulbIcon } from "@heroicons/react/24/solid";
import CardFace from "../CardFace";
import AudioButton from "../AudioButton";
import { grammarCloze } from "../grammarCloze";
import { splitGrammarTitle } from "../grammarTitle";
import { LexemeStateDot, PersonalSentence } from "../useLexemeContext";
import { GrammarCardData, GrammarExample } from "../types";

interface GrammarFaceProps {
  card: GrammarCardData;
  furigana: Record<string, string>;
  hint?: string;
}

const VISIBLE_EXAMPLES = 2;

/** Text language + font for a grammar card. */
const textLang = (_card: GrammarCardData) => ({ lang: "ja", font: "font-jp " });
const lessonHref = (card: GrammarCardData) =>
  `/japanese/grammarpoint/${encodeURIComponent(card.title.replace(/\//g, "-"))}`;

/**
 * BunPro-style cloze front: the example sentence with the grammar pattern
 * blanked out + its translation. The pattern title stays hidden (it IS the
 * answer); a hint button reveals the nuance on demand. Cards whose pattern
 * can't be located in any example fall back to the title-prompt front.
 */
export function GrammarFront({ card, furigana, hint }: GrammarFaceProps) {
  const [showHint, setShowHint] = useState(false);
  const cloze = grammarCloze(card);
  const example = cloze ? card.examples[cloze.exampleIndex] : card.examples?.[0];
  const t = textLang(card);

  if (cloze) {
    return (
      <CardFace centered hint={hint}>
        {/* pre/post get their own furigana so kanji-heavy sentences stay readable */}
        <p
          className={`${t.font}px-2 text-center text-xl leading-loose text-gray-900 dark:text-[#eceff4] sm:text-2xl`}
          lang={t.lang}
        >
          {cloze.pre && (furigana[cloze.pre] ? parse(furigana[cloze.pre]) : cloze.pre)}
          <span
            className="mx-1 inline-block min-w-[3.5em] rounded border-b-2 border-dashed border-indigo-400 px-2 text-center text-indigo-400 dark:border-[#88c0d0] dark:text-[#88c0d0]"
            aria-label="missing grammar"
          >
            ？
          </span>
          {cloze.post && (furigana[cloze.post] ? parse(furigana[cloze.post]) : cloze.post)}
        </p>
        {example?.en && (
          <p className="px-2 text-center text-sm italic text-gray-600 dark:text-[#d8dee9]">
            {example.en}
          </p>
        )}
        <button
          type="button"
          onClick={() => setShowHint((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-gray-400 transition-colors hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#88c0d0]"
          aria-expanded={showHint}
        >
          <LightBulbIcon className="h-3.5 w-3.5" />
          {showHint ? "Hide hint" : "Hint"}
        </button>
        {showHint && card.short_explanation && (
          <p className="max-w-md px-2 text-center text-sm text-gray-600 dark:text-[#d8dee9]">
            {card.short_explanation}
          </p>
        )}
      </CardFace>
    );
  }

  // The bracketed romanization is deliberately absent from the prompt side -
  // on a title-prompt card it would hand the learner the reading for free.
  const { core } = splitGrammarTitle(card.title);
  return (
    <CardFace centered hint={hint}>
      {/* leading reserves room for async ruby annotations (no layout shift) */}
      <h2
        className={`${t.font}px-2 text-center text-3xl font-bold leading-[1.7] text-gray-900 dark:text-[#eceff4] sm:text-4xl`}
        lang={t.lang}
      >
        {furigana[core] ? parse(furigana[core]) : core}
      </h2>
      {/* One example, untranslated: "what does this pattern do here?" */}
      {example?.jp && (
        <p
          className={`${t.font}px-2 text-center text-lg leading-loose text-gray-700 dark:text-[#d8dee9]`}
          lang={t.lang}
        >
          {furigana[example.jp] ? parse(furigana[example.jp]) : example.jp}
        </p>
      )}
    </CardFace>
  );
}

export function GrammarBack({ card, furigana }: GrammarFaceProps) {
  // Grammar backs are text-heavy: keep the long explanation collapsed and cap
  // visible examples so the card stays scannable; both expand on demand.
  const [showDetails, setShowDetails] = useState(false);
  const [showAllExamples, setShowAllExamples] = useState(false);

  const cloze = grammarCloze(card);
  // Pattern and romanization are separate lines: the pattern is the answer,
  // the romanization is a
  // footnote and gets footnote styling.
  const { core, readings } = splitGrammarTitle(card.title);
  const examples = card.examples ?? [];
  const t = textLang(card);
  // Show the sentence that was cloze-gapped on the front first
  const ordered = cloze
    ? [
        examples[cloze.exampleIndex],
        ...examples.filter((_, i) => i !== cloze.exampleIndex),
      ]
    : examples;
  const visibleExamples = showAllExamples ? ordered : ordered.slice(0, VISIBLE_EXAMPLES);
  const hiddenCount = ordered.length - VISIBLE_EXAMPLES;

  return (
    <CardFace>
      <div className="text-center">
        {cloze && (
          <div className="mb-2 flex justify-center">
            <span
              className={`${t.font}inline-flex items-center rounded-md bg-indigo-50 px-3 py-1 text-lg font-semibold text-indigo-700 dark:bg-[#5e81ac]/30 dark:text-[#88c0d0]`}
              lang={t.lang}
              aria-label="Answer"
            >
              {cloze.gap}
            </span>
          </div>
        )}
        <h2
          className={`${t.font}px-2 text-2xl font-bold leading-[1.7] text-gray-900 dark:text-[#eceff4]`}
          lang={t.lang}
        >
          {furigana[core] ? parse(furigana[core]) : core}
          <LexemeStateDot />
        </h2>
        {readings.length > 0 && (
          <p className="mt-0.5 px-2 text-xs text-gray-400 dark:text-[#81a1c1]">
            {readings.join(" · ")}
          </p>
        )}
        {card.short_explanation && (
          <p className="mt-1 px-2 text-sm italic text-gray-600 dark:text-[#d8dee9]">
            {card.short_explanation}
          </p>
        )}
      </div>

      {card.formation && (
        <div className="w-full rounded-md bg-purple-50 p-4 dark:bg-[#b48ead]/30">
          <h3 className="text-sm font-semibold text-purple-700 dark:text-[#eceff4]">Formation</h3>
          <p className={`${t.font}mt-1 text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]`} lang={t.lang}>
            {card.formation}
          </p>
        </div>
      )}

      {card.long_explanation && (
        <div className="w-full rounded-md bg-gray-50 dark:bg-[#2e3440]">
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="flex w-full items-center justify-between p-4 text-sm font-semibold text-gray-700 transition-colors hover:text-gray-900 dark:text-[#eceff4] dark:hover:text-[#88c0d0]"
            aria-expanded={showDetails}
          >
            Details
            <ChevronDownIcon
              className={`h-4 w-4 transform text-gray-400 transition-transform dark:text-[#81a1c1] ${
                showDetails ? "rotate-180" : ""
              }`}
            />
          </button>
          {showDetails && (
            <p className="px-4 pb-4 text-sm leading-relaxed text-gray-700 dark:text-[#d8dee9]">
              {card.long_explanation}
            </p>
          )}
        </div>
      )}

      {/* Personal (mined) sentence outranks the canned examples below */}
      <PersonalSentence />

      {examples.length > 0 && (
        <div className="w-full space-y-3">
          {visibleExamples.map((ex, i) => (
            <ExampleRow key={i} example={ex} furigana={furigana} lang={t.lang} font={t.font} />
          ))}
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllExamples((v) => !v)}
              className="flex w-full items-center justify-center gap-1.5 py-1.5 text-sm text-indigo-600 transition-colors hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]"
              aria-expanded={showAllExamples}
            >
              {showAllExamples ? (
                <>
                  <ChevronUpIcon className="h-4 w-4" />
                  Show less
                </>
              ) : (
                <>
                  <ChevronDownIcon className="h-4 w-4" />
                  {hiddenCount} more example{hiddenCount > 1 ? "s" : ""}
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* Deep-dive link (same slug scheme as the grammar list / sitemap) */}
      <a
        href={lessonHref(card)}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm text-indigo-600 transition-colors hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]"
      >
        Full grammar point →
      </a>
    </CardFace>
  );
}

function ExampleRow({
  example,
  furigana,
  lang,
  font,
}: {
  example: GrammarExample;
  furigana: Record<string, string>;
  lang: string;
  font: string;
}) {
  const [showRomaji, setShowRomaji] = useState(false);
  return (
    <div className="rounded-md bg-blue-50 p-3 dark:bg-[#5e81ac]/30">
      <div className="flex items-start gap-2">
        <AudioButton src={example.grammar_audio} label="Play example audio" size="sm" />
        <div className="min-w-0 flex-1 space-y-1">
          {/* leading-loose reserves room for async ruby annotations (no shift) */}
          <div
            className={`${font}break-words text-base leading-loose text-gray-900 dark:text-[#eceff4]`}
            lang={lang}
          >
            {furigana[example.jp] ? parse(furigana[example.jp]) : example.jp}
          </div>
          {example.en && (
            <div className="break-words text-sm italic text-gray-600 dark:text-[#d8dee9]">
              {example.en}
            </div>
          )}
          {showRomaji && example.romaji && (
            <div className="break-words text-xs text-gray-500 dark:text-[#81a1c1]">
              {example.romaji}
            </div>
          )}
        </div>
        {example.romaji && (
          <button
            type="button"
            onClick={() => setShowRomaji((v) => !v)}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:bg-[#4c566a] dark:hover:text-[#88c0d0]"
            aria-label={showRomaji ? "Hide romaji" : "Show romaji"}
          >
            {showRomaji ? <ChevronUpIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
          </button>
        )}
      </div>
    </div>
  );
}
