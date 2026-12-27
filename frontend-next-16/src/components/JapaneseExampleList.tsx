import Link from "next/link";
import PlayAudioButton from "@/components/PlayAudioButton";
import kanjiData from "@/data/kanjiDataComplete.json";
import type { SegToken } from "@/utils/readingSegmentation";
import GrammarExampleReader, { GrammarExampleLine } from "@/features/grammarpoint/GrammarExampleReader";

export type JapaneseExample = {
  jp: string;
  romaji: string;
  en: string;
  grammar_audio?: string;
};

// Set of kanji that actually have a /kanji/<char> page (avoids 404 links).
const VALID_KANJI: Set<string> = new Set(
  (kanjiData as { literal: string }[]).map((k) => k.literal)
);

const KANJI_RE = /[一-龯㐀-䶿]/;

// Render a Japanese sentence, linking each kanji that has its own page to
// /kanji/<char> - deep internal linking between grammar and kanji content.
function renderJp(jp: string) {
  return Array.from(jp).map((ch, i) => {
    if (KANJI_RE.test(ch) && VALID_KANJI.has(ch)) {
      return (
        <Link
          key={i}
          href={`/kanji/${encodeURIComponent(ch)}`}
          className="hover:text-blue-600 dark:hover:text-nord8 hover:underline decoration-dotted underline-offset-2"
        >
          {ch}
        </Link>
      );
    }
    return <span key={i}>{ch}</span>;
  });
}

// Renders grammar example sentences with audio. Furigana is handled
// page-wide by GrammarToolbar; example sentences are marked data-nofuri (they
// already show romaji, and per-character furigana would be out of context).
//
// With `segments` (ichiran tokens per example, precomputed at ISR render),
// signed-in learners get tappable lines through a client island; the server
// markup - what guests and crawlers see - is unchanged.
export default function JapaneseExampleList({
  examples,
  segments,
}: {
  examples: JapaneseExample[];
  segments?: (SegToken[] | null)[];
}) {
  const grid = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {examples.map((example, index) => (
        <div
          key={index}
          className="bg-blue-50 dark:bg-nord2 p-3 rounded-md shadow-sm flex items-start space-x-3 hover:bg-blue-100 dark:hover:bg-nord3 transition-colors"
        >
          <PlayAudioButton
            audioSrc={example.grammar_audio || ""}
            ariaLabel={`Play audio for example ${index + 1}`}
          />
          <div>
            <p className="text-base text-gray-800 dark:text-nord6" data-nofuri="1">
              {segments ? (
                <GrammarExampleLine index={index} text={example.jp}>
                  {renderJp(example.jp)}
                </GrammarExampleLine>
              ) : (
                renderJp(example.jp)
              )}
            </p>
            <p className="text-xs italic text-gray-600 dark:text-nord4">{example.romaji}</p>
            <p className="text-sm text-gray-700 dark:text-nord4 mt-0.5">{example.en}</p>
          </div>
        </div>
      ))}
    </div>
  );
  return (
    <section>
      <p className="text-sm md:text-base font-semibold text-gray-800 dark:text-nord6 mb-2">
        Examples
      </p>
      {segments ? (
        <GrammarExampleReader segments={segments} examples={examples.map(({ jp, en }) => ({ jp, en }))}>
          {grid}
        </GrammarExampleReader>
      ) : (
        grid
      )}
    </section>
  );
}
