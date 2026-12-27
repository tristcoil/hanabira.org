"use client";

import React, { useEffect, useState } from "react";
import { useParserStore } from "@/features/parser/store";
import type { InputMode, JpColorScheme } from "@/features/parser/types";
import { useReadingStatistics } from "@/components-parser/ReadingStatistics";
import { addToWordHistory } from "@/components-parser/RecentWords";
import { WordStatusIndicator } from "@/components-parser/WordStatusIndicator";
import { getLineHighlight, jpColorSchemeLabels, jpColorSchemeOptions } from "@/features/parser/jp-color-schemes";
import { resolveLineStatus, useWordKnowledge } from "@/features/parser/wordKnowledge";
import { HEAT_STRENGTH_ORDER, tintFromBucket } from "@/features/familiarity/heat";
import { useTokenHeat, getHeatPref, setHeatPref } from "@/features/familiarity/useTokenHeat";
import { withKinsoku } from "@/features/parser/kinsoku";
import { parseMecabLine, enhanceMecabLine, peekMecabLine, peekEnhancedMecabLine } from "@/features/parser/lineParseCache";
import JapaneseWordPopup from "@/components-parser/JapaneseWordPopup";
import { SubtitleWord, SubtitleLineFrame, useFirstTapHint, useWordStatusMenu, WordStatusMenu } from "@/components-parser/SubtitleWord";
import { useLineTap } from "@/features/parser/subtitleLine";

interface Word {
  original: string;
  dictionary: string;
  furigana: string;
  status: string;
}

interface WordDetails {
  original: string;
  dictionary: string;
  furigana: string;
  status: string;
}

interface JapaneseTextParserProps {
  // Optional: when omitted, falls back to global store values
  inputText?: string | null;
  inputMode?: string;
  hideColorPicker?: boolean;
  // Tight spacing for compact contexts (e.g. phone subtitle line): drops the
  // large bottom margin and shrinks per-word vertical padding, while keeping
  // natural height (no fixed height / inner scroll).
  compact?: boolean;
  // Parse into local component state instead of the global store, so several
  // parser instances can coexist on one page (e.g. EPUB text interleaved with
  // images). Word selection/hover/status still go through the shared store.
  standalone?: boolean;
  // Subtitle font scale (0.6–1.6) - youtube mode only; same size mapping as
  // SubtitleDisplay so Read ↔ Words mode switches don't change text size.
  fontScale?: number;
  // Show furigana above every word (youtube mode); default keeps the
  // hover-to-reveal behavior.
  alwaysFurigana?: boolean;
  // Optional legacy callbacks (no-ops if omitted); selection/hover now store-driven
  setClickedWord?: React.Dispatch<React.SetStateAction<string | null>>;
  setClickedWordDictForm?: React.Dispatch<React.SetStateAction<string | null>>;
  setHoveredWord?: React.Dispatch<React.SetStateAction<string | null>>;
  setHoveredSentence?: React.Dispatch<React.SetStateAction<Word[] | null>>;
  setClickedWordSentence?: React.Dispatch<React.SetStateAction<Word[] | null>>;
  setClickedWordDetails?: React.Dispatch<React.SetStateAction<WordDetails | null>>;
}

const JapaneseTextParser: React.FC<JapaneseTextParserProps> = ({
  inputText,
  inputMode,
  hideColorPicker = false,
  compact = false,
  standalone = false,
  fontScale = 1.2,
  alwaysFurigana = false,
  setClickedWord,
  setClickedWordDictForm,
  setHoveredWord,
  setHoveredSentence,
  setClickedWordSentence,
  setClickedWordDetails,
}) => {
  const { trackWordLookup } = useReadingStatistics();
  // Store actions and state for selection, hover, and parsed/enhanced data
  const selectWord = useParserStore((s) => s.selectWord);
  const addRecentWord = useParserStore((s) => s.addRecentWord);
  const hoverWordStore = useParserStore((s) => s.hoverWord);
  const hoverSentenceStore = useParserStore((s) => s.hoverSentence);
  const parseAndEnhance = useParserStore((s) => s.parseAndEnhance);
  const storeParsed = useParserStore((s) => s.parsedData);
  const storeEnhanced = useParserStore((s) => s.enhancedData);
  const storeRevisionCount = useParserStore((s) => s.revisionCount);
  const storeInputText = useParserStore((s) => s.inputText);
  const storeInputMode = useParserStore((s) => s.inputMode);
  const storeCurrentJa = useParserStore((s) => s.currentJapaneseSubtitle);
  const wordStatuses = useParserStore((s) => s.wordStatuses);
  const jpColorScheme = useParserStore((s) => s.jpColorScheme);
  const furiganaNewOnly = useParserStore((s) => s.furiganaNewOnly);
  // Same status source as every other engine (known / learning / seen / new)
  const knowledge = useWordKnowledge('ja');
  const lineStatusOf = (word: any, localStatus: string | undefined) =>
    resolveLineStatus({ surface: word.original, dictionary: word.dictionary, userStatus: localStatus, backendStatus: word.status, knowledge, lang: 'ja' });
  const setJpColorScheme = useParserStore((s) => s.setJpColorScheme);
  const setWordStatus = useParserStore((s) => s.setWordStatus);
  const openWordPanel = useParserStore((s) => s.openWordPanel);
  const userId = useParserStore((s) => s.userId);

  // Standalone mode: parsed/enhanced sentences live here, not in the store.
  const [localData, setLocalData] = useState<any[] | null>(null);
  const [localParsing, setLocalParsing] = useState(false);
  // Which text the current localData belongs to - stale data is replaced by a
  // plain-text placeholder of the NEW text, not a loading message.
  const [parsedFor, setParsedFor] = useState<string | null>(null);

  // Quick-look popup (text mode) - shown
  // only while the word panel is closed; taps with the panel open route there.
  const [quickLook, setQuickLook] = useState<{ word: Word; x: number; y: number } | null>(null);

  // Always-show-furigana. In youtube mode the player toolbar owns this via
  // the alwaysFurigana prop; in text mode the ふり chip below toggles it.
  const [furiOn, setFuriOn] = useState(alwaysFurigana);
  useEffect(() => setFuriOn(alwaysFurigana), [alwaysFurigana]);

  // Familiarity heat: faint warm tint on flip-exposed but undeclared words
  // (quick_vocab's heat ramp). Pref read post-mount to avoid hydration drift.
  const [heatPref, setHeatPrefState] = useState("off");
  useEffect(() => setHeatPrefState(getHeatPref()), []);
  const tokenHeat = useTokenHeat(heatPref);

  // Right-click status menu (shared with every subtitle engine)
  const statusMenu = useWordStatusMenu();

  // Compute effective inputs: prefer explicit props, else fall back to global store
  const effectiveText = (inputText ?? storeCurrentJa ?? storeInputText) || "";
  const effectiveMode = (inputMode ?? storeInputMode) as InputMode;
  const backendMode = effectiveMode === "youtube" ? "lyrics" : effectiveMode;

  // Trigger store-based parsing/enhancement when inputs change
  useEffect(() => {
    if (standalone || !effectiveText) return;
    // Trigger parsing/enhancement with computed inputs
    parseAndEnhance(effectiveText, effectiveMode);
  }, [standalone, effectiveText, effectiveMode, storeRevisionCount, parseAndEnhance]);

  // Standalone parsing: same pipeline as the store thunk, but results stay
  // local so several instances can render different texts side by side.
  // Parse works logged-out; the vocabulary-status enhancement needs a user.
  // While the parse is in flight the PLAIN new text renders (see below) - the
  // old data is kept but flagged stale via parsedFor, never nulled, so cue
  // changes don't flash a "Parsing…" message every few seconds.
  useEffect(() => {
    if (!standalone || !effectiveText) return;
    let cancelled = false;
    setLocalParsing(true);
    (async () => {
      try {
        // Shared per-line cache: the player prefetches upcoming cues, so
        // this usually resolves from memory (see lineParseCache).
        const parsed = await parseMecabLine(effectiveText, backendMode);
        if (cancelled) return;
        setLocalData(parsed);
        setParsedFor(effectiveText);
        if (userId && parsed) {
          const enhanced = await enhanceMecabLine(effectiveText, backendMode, userId);
          if (!cancelled && Array.isArray(enhanced)) setLocalData(enhanced);
        }
      } catch {
        /* leave whatever parse produced; text simply stays unenhanced */
      } finally {
        if (!cancelled) setLocalParsing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [standalone, effectiveText, effectiveMode, userId, storeRevisionCount]);

  // A prefetched line renders on its first frame - no plain-text flash.
  const cachedLine = standalone && parsedFor !== effectiveText && effectiveText
    ? (userId ? peekEnhancedMecabLine(effectiveText, backendMode, userId) : undefined) ?? peekMecabLine(effectiveText, backendMode)
    : undefined;
  const standaloneData = parsedFor === effectiveText ? localData : cachedLine ?? null;
  const standaloneReady = parsedFor === effectiveText || !!cachedLine;
  const displayData = standalone ? standaloneData : storeEnhanced;

  // Function to handle clicking on a word
  const handleClickWord = (word: string, e?: React.MouseEvent) => {
    let clickedWordData = null;
    const sources = standalone ? [standaloneData] : [storeParsed, storeEnhanced];

    for (const source of sources) {
      if (!Array.isArray(source)) continue;
      const sentence = source.find((sentence: any) =>
        sentence.find((w: any) => w.original === word)
      );
      if (sentence) {
        clickedWordData = sentence.find((w: any) => w.original === word);
      }
    }

    // Update store selection for unified state
    if (clickedWordData) {
      try {
        let sentence = null;
        for (const source of sources) {
          if (!Array.isArray(source)) continue;
          sentence = source.find((s: any) => s.find((w: any) => w.original === word));
          if (sentence) break;
        }
        // Text mode with the word panel closed → quick-look popup only
        // (youtube subtitle mode keeps its panel flow; a tap while the
        // panel is open - possibly pinned - routes there instead).
        const panelOpen = useParserStore.getState().showWordModal;
        const useQuickLook = effectiveMode !== 'youtube' && !panelOpen && !!e;
        selectWord(clickedWordData as any, sentence as any, { openPanel: !useQuickLook });
        if (useQuickLook && e) {
          const rect = (e.target as HTMLElement).getBoundingClientRect();
          setQuickLook({
            word: clickedWordData,
            x: rect.left + rect.width / 2,
            y: rect.bottom + 8,
          });
        } else {
          setQuickLook(null);
        }

        // Track in stats, history, and recent words store
        try {
          trackWordLookup(clickedWordData.original);
          addToWordHistory(
            clickedWordData.original,
            clickedWordData.dictionary,
            clickedWordData.furigana
          );
          addRecentWord(
            clickedWordData.original,
            clickedWordData.dictionary,
            clickedWordData.furigana
          );
        } catch {}
      } catch {}
    }
  };

  // Youtube mode renders through the shared SubtitleWord / SubtitleLineFrame
  // (same look and tap contract as the Precise and AI engines).
  const { markTap, selectedIndex } = useLineTap(effectiveText);
  const { showHint, markTapped } = useFirstTapHint();

  // Punctuation gets no status highlight
  const PUNCT_RE = /^[a-zA-Z0-9'"=?!,.。、「」『』〜・（）［］〈〉《》―‥…;&:%@$#()\[\]{}\\-_/\\]+$/;

  // Shared word token for both subtitle and text modes: real <ruby> so the
  // reading sits directly on the glyphs (reserved band - the ふり toggle and
  // hover reveal never shift layout), tight spacing so the sentence reads as
  // a sentence, and an instant background hover (transforms shimmer on text).
  // Flip-heat tint - only on tokens that would otherwise be unstyled
  // (seen tier); scheme colors and heat never stack on one token.
  const heatTintFor = (word: any, isPunct: boolean, localStatus: string | undefined): string | null => {
    if (!tokenHeat || isPunct || localStatus || word.status === 'known' || word.status === 'seen') return null;
    const heatKey = tokenHeat.seen.has(word.original)
      ? word.original
      : word.dictionary && tokenHeat.seen.has(word.dictionary)
        ? word.dictionary
        : null;
    return heatKey ? tintFromBucket(tokenHeat.heat[heatKey] ?? 1, tokenHeat.palette, tokenHeat.strength) : null;
  };

  // Subtitle (youtube) token - the shared SubtitleWord, so the Quick engine
  // looks and taps exactly like Precise and AI.
  const renderSubtitleWord = (word: any, index: number, hintIndex: number, leading = '', trailing = '') => {
    const isPunct = PUNCT_RE.test(word.original);
    const furi = word.furigana && word.furigana !== '*' && word.furigana !== word.original ? word.furigana : '';
    const localStatus =
      wordStatuses[word.original] ??
      (word.dictionary ? wordStatuses[word.dictionary] : undefined);
    const lineStatus = isPunct ? '' : lineStatusOf(word, localStatus);
    const heatTint = heatTintFor(word, isPunct, localStatus);
    return (
      <SubtitleWord
        key={index}
        surface={word.original}
        reading={furi}
        showReading={furiOn && !(furiganaNewOnly && lineStatus === 'known')}
        colorClass={isPunct ? '' : getLineHighlight(lineStatus, jpColorScheme)}
        status={localStatus || null}
        selected={index === selectedIndex}
        hint={showHint && index === hintIndex}
        leading={leading}
        trailing={trailing}
        className={heatTint ? '[background-color:var(--heat)]' : ''}
        style={heatTint ? ({ '--heat': heatTint } as React.CSSProperties) : undefined}
        onTap={(e) => {
          markTap(index);
          markTapped();
          handleClickWord(word.original, e);
        }}
        onStatusMenu={(e) => statusMenu.open(word.original, e)}
      />
    );
  };

  const renderWord = (word: any, key: number) => {
    const isPunct = PUNCT_RE.test(word.original);
    const furi = word.furigana && word.furigana !== '*' && word.furigana !== word.original ? word.furigana : '';
    // Local status: surface form first, MeCab dictionary form as fallback so
    // a base-form declaration (行く) colors conjugated tokens (行き).
    const localStatus =
      wordStatuses[word.original] ??
      (word.dictionary ? wordStatuses[word.dictionary] : undefined);
    const heatTint = heatTintFor(word, isPunct, localStatus);
    return (
      <span
        key={key}
        // CSS var + class (not inline background) so the :hover variant's
        // higher specificity still paints hover feedback over the tint.
        style={heatTint ? ({ '--heat': heatTint } as React.CSSProperties) : undefined}
        className={`group inline-block rounded px-[0.08em] cursor-pointer transition-colors duration-100 hover:bg-sky-100 dark:hover:bg-[#88c0d0]/25 ${
          heatTint ? '[background-color:var(--heat)]' : ''
        } ${
          isPunct ? '' : getLineHighlight(lineStatusOf(word, localStatus), jpColorScheme)
        } ${quickLook?.word.original === word.original ? 'ring-1 ring-[#5e81ac]/40 bg-[#5e81ac]/10 dark:bg-[#5e81ac]/15' : ''}`}
        onClick={(e) => {
          handleClickWord(word.original, e);
        }}
        onContextMenu={(e) => statusMenu.open(word.original, e)}
        onMouseEnter={() => { hoverWordStore(word.original); setHoveredWord?.(word.original); }}
        onMouseLeave={() => { hoverWordStore(null); setHoveredWord?.(null); }}
      >
        <ruby className="ruby-fixed">
          {word.original}
          <rt className={`ruby-rt text-gray-500 dark:text-[#81a1c1] transition-opacity duration-100 ${
            furi && furiOn ? 'opacity-100' : furi ? 'opacity-0 group-hover:opacity-100' : 'opacity-0'
          }`}>
            {furi || ' '}
          </rt>
        </ruby>
        <WordStatusIndicator status={localStatus || null} className="ml-0.5" />
      </span>
    );
  };

  return (
    <div className={`w-full ${
      effectiveMode === 'youtube'
        ? 'px-1'
        : compact
        // No font-size here: text mode always renders inside a
        // .text-parser-container whose fs-* preset sets the reading size.
        ? 'bg-gray-50 dark:bg-nord1 subtitle-cjk rounded-lg shadow-lg p-1 sm:p-1.5'
        : 'bg-gray-50 dark:bg-nord1 subtitle-cjk rounded-lg shadow-lg h-full p-3 sm:p-6 mb-6'
    }`}>
      {/* Color scheme selector */}
      {!hideColorPicker && (
        <div className="flex justify-end items-center gap-1.5 -mb-1">
          {effectiveMode !== 'youtube' && (
            <button
              onClick={() => setFuriOn((v) => !v)}
              className={`text-[9px] sm:text-[11px] px-1.5 py-px rounded border transition-colors font-sans ${
                furiOn
                  ? 'bg-[#88c0d0] text-white border-[#88c0d0]'
                  : 'bg-white/80 dark:bg-nord2/80 text-gray-500 dark:text-nord4 border-gray-200 dark:border-nord3 hover:bg-[#88c0d0]/20'
              }`}
              title="Toggle furigana on all words"
              aria-label="Toggle furigana on all words"
            >
              ふり
            </button>
          )}
          <select
            value={jpColorScheme}
            onChange={(e) => setJpColorScheme(e.target.value as JpColorScheme)}
            title="Word color scheme"
            aria-label="Word color scheme"
            className="text-[9px] sm:text-[11px] px-1 py-px rounded border border-gray-200 dark:border-nord3 bg-white/80 dark:bg-nord2/80 text-gray-500 dark:text-nord4 focus:outline-none focus:ring-1 focus:ring-indigo-400 dark:focus:ring-nord8 cursor-pointer font-sans"
          >
            {jpColorSchemeOptions.map((s) => (
              <option key={s} value={s}>{jpColorSchemeLabels[s]}</option>
            ))}
          </select>
          <select
            value={heatPref}
            onChange={(e) => { setHeatPref(e.target.value); setHeatPrefState(e.target.value); }}
            title="Flip-familiarity heat tint on words you've studied in Quick Vocab"
            aria-label="Familiarity heat strength"
            className="text-[9px] sm:text-[11px] px-1 py-px rounded border border-gray-200 dark:border-nord3 bg-white/80 dark:bg-nord2/80 text-gray-500 dark:text-nord4 focus:outline-none focus:ring-1 focus:ring-indigo-400 dark:focus:ring-nord8 cursor-pointer font-sans"
          >
            {HEAT_STRENGTH_ORDER.map(([id, label]) => (
              <option key={id} value={id}>Heat: {label}</option>
            ))}
          </select>
        </div>
      )}
      {displayData && (!standalone || standaloneReady) ? (
        effectiveMode === 'youtube' ? (
          /* Subtitle mode: one flowing line using the same ruby system as the
             Precise (ichiran) panel - reading always above at 0.6em (scales
             with the word), reserved band so the ふり toggle never shifts
             layout, tight word spacing so the sentence reads as a sentence,
             and an instant background hover (transforms shimmer on text). */
          (() => {
            const flat = displayData.flat();
            const hintIndex = flat.findIndex((w: any) => !PUNCT_RE.test(w.original));
            return (
              <SubtitleLineFrame fontScale={fontScale} lang="ja">
                {withKinsoku(flat, (w: any) => w.original).map(({ item, index, leading, trailing }) => renderSubtitleWord(item, index, hintIndex, leading, trailing))}
              </SubtitleLineFrame>
            );
          })()
        ) : (
        /* Text mode: one card per sentence, natural left-aligned block flow -
           inline ruby tokens wrap like real text instead of centered flex
           rows, and the ruby band replaces the old absolute-furigana spacer
           margins. */
        displayData.map((words: any, sentenceIndex: number) => (
          <div
            key={sentenceIndex}
            className={`bg-gray-100 dark:bg-nord2 rounded-lg text-left ${
              compact ? 'px-2 py-1 mb-1' : 'px-3 py-2 sm:px-4 sm:py-2.5 mb-2 sm:mb-3'
            }`}
            onMouseEnter={() => { hoverSentenceStore(words as any); setHoveredSentence?.(words); }}
            onMouseLeave={() => { hoverSentenceStore(null); setHoveredSentence?.(null as any); }}
          >
            {words.map((word: any, wordIndex: number) => renderWord(word, wordIndex))}
          </div>
        ))
        )
      ) : standalone && effectiveText ? (
        /* Parse in flight (or failed): show the new text plainly right away -
           tokens/colors swap in when ready. The invisible rt band reserves the
           furigana height so the swap causes zero layout shift. */
        effectiveMode === 'youtube' ? (
          <SubtitleLineFrame fontScale={fontScale} lang="ja">
            <span className="inline-block px-[0.08em]">
              <ruby className="ruby-fixed">
                {effectiveText}
                <rt className="ruby-rt opacity-0">{' '}</rt>
              </ruby>
            </span>
          </SubtitleLineFrame>
        ) : (
          <div className="bg-gray-100 dark:bg-nord2 rounded-lg text-left px-3 py-2 sm:px-4 sm:py-2.5 mb-2 sm:mb-3">
            {effectiveText}
          </div>
        )
      ) : standalone ? (
        <p className="text-sm font-sans opacity-60">{localParsing ? "Parsing…" : ""}</p>
      ) : (
        <p className="text-red-500 dark:text-red-400">
          Waiting for subtitles to load. / Input text to the text input field.
        </p>
      )}
      {/* Quick-look word popup (text mode, panel closed) */}
      {quickLook && (
        <JapaneseWordPopup
          word={quickLook.word}
          position={{ x: quickLook.x, y: quickLook.y }}
          onClose={() => setQuickLook(null)}
          onFullDetails={() => {
            setQuickLook(null);
            openWordPanel();
          }}
        />
      )}

      <WordStatusMenu
        menu={statusMenu.menu}
        menuRef={statusMenu.ref}
        onPick={(w, st) => setWordStatus(w, st)}
        onClose={statusMenu.close}
      />
    </div>
  );
};

export default JapaneseTextParser;
