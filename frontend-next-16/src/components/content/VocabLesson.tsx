"use client";

import { Fragment, useCallback, useEffect, useMemo, useState, type SyntheticEvent } from "react";
import parse from "html-react-parser";
import { useUser } from "@/lib/localUser";
import {
  ChevronDownIcon,
  SpeakerWaveIcon,
} from "@heroicons/react/24/outline";
import { fetchFurigana } from "@/utils/api";
import ImageLightbox from "@/components/ui/ImageLightbox";
import KanjiStatusRow from "@/features/coverage/KanjiStatusRow";
import { extractKanji } from "@/features/coverage/knownKanji";
import WordStateDot, { wordStateLabel } from "@/components/knowledge/WordStateDot";
import KnownWordsCaption from "@/components/knowledge/KnownWordsCaption";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { useLexemeStates, type WordState } from "@/features/knowledge/useLexemeStates";
import type { StudyLang } from "@/lib/studyLang";

type Sentence = {
  sentence_original: string;
  sentence_simplified: string;
  sentence_romaji?: string;
  sentence_english: string;
  sentence_audio?: string;
  sentence_picture?: string;
};

type Word = {
  vocabulary_original: string;
  vocabulary_simplified: string;
  vocabulary_english: string;
  vocabulary_audio?: string;
  word_type?: string;
  sentences: Sentence[];
};

const HIDE_KNOWN_KEY = "hideKnownLessonWords";

/**
 * "Hide known" for lesson word lists, remembered on this device like quick
 * vocab's hideKnownWords (one key for every lesson page).
 */
export function usePersistedHideKnown(): [boolean, () => void] {
  const [hide, setHide] = useState(false);
  useEffect(() => {
    try {
      setHide(localStorage.getItem(HIDE_KNOWN_KEY) === "1");
    } catch {
      /* storage blocked - start shown */
    }
  }, []);
  const toggle = useCallback(() => {
    setHide((v) => {
      try {
        localStorage.setItem(HIDE_KNOWN_KEY, v ? "0" : "1");
      } catch {
        /* storage blocked - the toggle still works for this visit */
      }
      return !v;
    });
  }, []);
  return [hide, toggle];
}

/** A dot shows anything but a plain new word. */
const dotVisible = (st: WordState | undefined): st is WordState =>
  !!st && (st.tier !== "new" || st.due || st.leech);

/**
 * A word's state dot inside a row that is itself a button: a span with a
 * button role (no nested <button>) that opens the dossier without toggling
 * the row. Its 6px slot is always there, so nothing shifts.
 */
export function RowWordDot({ word, lang, state }: { word: string; lang: StudyLang; state: WordState | undefined }) {
  const { open } = useDossier();
  if (!dotVisible(state)) return <span className="inline-block w-1.5 h-1.5 shrink-0 self-center" aria-hidden="true" />;
  const go = (e: SyntheticEvent) => {
    e.stopPropagation();
    open(word, lang);
  };
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={`${word}: ${wordStateLabel(state)}. Word details`}
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          go(e);
        }
      }}
      className="self-center inline-flex items-center justify-center p-1.5 -m-1.5 rounded-full hover:bg-gray-100 dark:hover:bg-[#4c566a] transition-colors"
    >
      <WordStateDot word={word} lang={lang} state={state} />
    </span>
  );
}

const playAudio = (src?: string) => {
  if (!src) return;
  new Audio(src).play().catch(() => {
    /* clip missing */
  });
};

/**
 * Compact vocabulary lesson list: one row per word, example sentences
 * expand on demand (all of them, on every screen size - the old layout
 * silently hid sentences 3+ on mobile). A sticky toolbar carries the
 * display toggles and a jump-to-word index.
 */
export default function VocabLesson({
  pTag,
  sTag,
}: {
  pTag: string;
  sTag: string;
}) {
  const [words, setWords] = useState<Word[]>([]);
  const [loading, setLoading] = useState(true);
  const [furiganaMap, setFuriganaMap] = useState<Record<string, string>>({});
  const [showFurigana, setShowFurigana] = useState(true);
  const [showRomaji, setShowRomaji] = useState(false);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const { user } = useUser();
  const [hideKnown, toggleHideKnown] = usePersistedHideKnown();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const res = await fetch(
          `/e-api/v1/words?p_tag=${pTag}&s_tag=${sTag}`,
          { cache: "no-store" }
        );
        const payload = await res.json();
        setWords(payload.words || []);
      } catch {
        setWords([]);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [pTag, sTag]);

  // Furigana for words + sentences, fetched in parallel.
  useEffect(() => {
    if (words.length === 0) return;
    let cancelled = false;

    const texts = new Set<string>();
    words.forEach((w) => {
      if (w.vocabulary_original) texts.add(w.vocabulary_original);
      w.sentences?.forEach((s) => {
        if (s.sentence_original) texts.add(s.sentence_original);
      });
    });

    Promise.all(
      Array.from(texts).map(async (text) => ({
        text,
        furigana: await fetchFurigana(text).catch(() => text),
      }))
    ).then((results) => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      results.forEach((r) => {
        map[r.text] = r.furigana;
      });
      setFuriganaMap(map);
    });

    return () => {
      cancelled = true;
    };
  }, [words]);

  // The learner's state of each headword (signed in): dots, the known
  // caption and "Hide known". One batched read for the whole lesson.
  const headwords = useMemo(() => words.map((w) => w.vocabulary_original), [user, words]);
  const states = useLexemeStates(headwords, "ja", { flags: true });
  const knowledge = states.ready && states.counts.total > 0;
  const shown = useMemo(
    () => knowledge && hideKnown ? words.filter((w) => states.get(w.vocabulary_original)?.tier !== "known") : words,
    [knowledge, hideKnown, words, states]
  );

  const anchors = useMemo(
    () => shown.map((w) => w.vocabulary_original),
    [shown]
  );

  if (loading) {
    return (
      <div className="w-full flex justify-center items-center py-10">
        <div className="text-sm text-gray-500 dark:text-[#81a1c1]">
          Loading vocabulary…
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      {/* Sticky toolbar: toggles + jump index */}
      <div className="sticky top-0 z-20 -mx-4 px-4 sm:-mx-6 sm:px-6 py-3 bg-gray-50/95 dark:bg-[#2e3440]/95 backdrop-blur border-b border-gray-200 dark:border-[#4c566a] space-y-2">
        <div className="flex items-center gap-3">
          <ToggleChip
            active={showFurigana}
            onClick={() => setShowFurigana((v) => !v)}
            glyph="あ"
            label="Furigana"
          />
          <ToggleChip
            active={showRomaji}
            onClick={() => setShowRomaji((v) => !v)}
            glyph="Aa"
            label="Romaji"
          />
          {knowledge ? (
            <KnownWordsCaption
              words={headwords}
              lang="ja"
              hideKnown={hideKnown}
              onToggleHideKnown={toggleHideKnown}
              className="ml-auto"
            />
          ) : (
            <span className="ml-auto text-xs text-gray-400 dark:text-[#81a1c1]">
              {words.length} words
            </span>
          )}
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Jump to word">
          {anchors.map((w) => (
            <a
              key={w}
              href={`#vocab-${encodeURIComponent(w)}`}
              lang="ja"
              className="flex-shrink-0 px-2 py-0.5 rounded-md text-xs bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:border-indigo-300 dark:hover:border-[#5e81ac] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              {w}
            </a>
          ))}
        </div>
      </div>

      {/* Word rows */}
      <div className="mt-4 space-y-2">
        {shown.map((word) => {
          const isOpen = Boolean(openMap[word.vocabulary_original]);
          const vocabFurigana = furiganaMap[word.vocabulary_original];
          return (
            <Fragment key={word.vocabulary_original}>
              <div
                id={`vocab-${encodeURIComponent(word.vocabulary_original)}`}
                className="rounded-lg bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-sm overflow-hidden scroll-mt-28"
              >
                <button
                  onClick={() =>
                    setOpenMap((m) => ({
                      ...m,
                      [word.vocabulary_original]: !m[word.vocabulary_original],
                    }))
                  }
                  aria-expanded={isOpen}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors"
                >
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Play audio for ${word.vocabulary_original}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      playAudio(word.vocabulary_audio);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.stopPropagation();
                        playAudio(word.vocabulary_audio);
                      }
                    }}
                    className="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-indigo-50 dark:bg-[#5e81ac]/30 text-indigo-600 dark:text-[#88c0d0] hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/50 transition-colors"
                  >
                    <SpeakerWaveIcon className="w-4 h-4" />
                  </span>
                  <span className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <RowWordDot
                        word={word.vocabulary_original}
                        lang="ja"
                        state={states.get(word.vocabulary_original)}
                      />
                    <span
                      lang="ja"
                      className="text-xl font-medium text-gray-900 dark:text-[#eceff4]"
                    >
                      {showFurigana && vocabFurigana
                        ? parse(vocabFurigana)
                        : word.vocabulary_original}
                    </span>
                    <span className="text-sm text-gray-500 dark:text-[#81a1c1]" lang="ja">
                      {word.vocabulary_simplified}
                    </span>
                    <span className="text-sm text-gray-700 dark:text-[#d8dee9]">
                      {word.vocabulary_english}
                    </span>
                  </span>
                  {word.word_type && (
                    <span className="hidden sm:inline-flex flex-shrink-0 items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]">
                      {word.word_type}
                    </span>
                  )}
                  <span className="flex-shrink-0 flex items-center gap-1 text-xs text-gray-400 dark:text-[#81a1c1]">
                    {word.sentences?.length || 0}
                    <ChevronDownIcon
                      className={`w-4 h-4 transition-transform duration-200 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </span>
                </button>

                {isOpen && (
                  <ul className="border-t border-gray-100 dark:border-[#4c566a] divide-y divide-gray-100 dark:divide-[#4c566a]">
                    {extractKanji(word.vocabulary_original).length > 0 && (
                      <li className="px-4 py-2.5 bg-gray-50 dark:bg-[#2e3440]">
                        <KanjiStatusRow word={word.vocabulary_original} />
                      </li>
                    )}
                    {word.sentences?.map((sentence, i) => {
                      const sentenceFurigana =
                        furiganaMap[sentence.sentence_original];
                      return (
                        <li key={i} className="px-4 py-3 bg-gray-50 dark:bg-[#2e3440]">
                          <div className="flex items-start gap-2.5">
                            <button
                              onClick={() => playAudio(sentence.sentence_audio)}
                              aria-label="Play sentence audio"
                              className="flex-shrink-0 mt-0.5 flex items-center justify-center w-7 h-7 rounded-full bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] text-gray-400 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                            >
                              <SpeakerWaveIcon className="w-3.5 h-3.5" />
                            </button>
                            <div className="min-w-0">
                              <p
                                lang="ja"
                                className="text-base leading-7 text-gray-900 dark:text-[#eceff4]"
                              >
                                {showFurigana && sentenceFurigana
                                  ? parse(sentenceFurigana)
                                  : sentence.sentence_original}
                              </p>
                              {showRomaji && sentence.sentence_romaji && (
                                <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
                                  {sentence.sentence_romaji}
                                </p>
                              )}
                              <p className="text-sm text-gray-500 dark:text-[#81a1c1]">
                                {sentence.sentence_english}
                              </p>
                              {sentence.sentence_picture && (
                                <ImageLightbox
                                  src={sentence.sentence_picture}
                                  containerClassName="mt-2 rounded-lg overflow-hidden border border-gray-200 dark:border-[#4c566a]"
                                  className="w-full max-h-40 object-contain bg-black/5 dark:bg-black/20 rounded-lg"
                                />
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

function ToggleChip({
  active,
  onClick,
  glyph,
  label,
}: {
  active: boolean;
  onClick: () => void;
  glyph: string;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
        active
          ? "bg-indigo-50 dark:bg-[#5e81ac]/20 text-indigo-700 dark:text-[#88c0d0] border-indigo-300 dark:border-[#5e81ac]/50"
          : "bg-white dark:bg-[#3b4252] text-gray-500 dark:text-[#81a1c1] border-gray-300 dark:border-[#4c566a]"
      }`}
    >
      <span className="text-base leading-none">{glyph}</span>
      {label}
    </button>
  );
}
