"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useIchiranCache } from "@/hooks/useIchiranCache";
import { useParserStore } from "@/features/parser/store";
import { withKinsoku } from "@/features/parser/kinsoku";
import { getLineHighlight } from "@/features/parser/jp-color-schemes";
import { resolveLineStatus, useWordKnowledge } from "@/features/parser/wordKnowledge";
import { extractIchiranLemma } from "@/features/parser/ichiranLemma";
import { useLineTap, useWordLookupRecorder } from "@/features/parser/subtitleLine";
import {
  SubtitleWord,
  SubtitleLineFrame,
  useFirstTapHint,
  useWordStatusMenu,
  WordStatusMenu,
} from "@/components-parser/SubtitleWord";

interface IchiranCurrentSubtitleProps {
  subtitle: string;
  fontScale?: number;
}

interface WordSegment {
  text: string;
  reading?: string; // kana reading (furigana)
  lemma?: string;   // dictionary form (e.g. 行く for 行きました) for status lookups
  punct?: boolean;  // plain string between words (punctuation, spaces)
}

interface SegmentedData {
  words: WordSegment[];
  loading: boolean;
  error: boolean;
}

/**
 * Precise engine: ichiran segmentation of the current line, rendered through
 * the shared SubtitleWord. A tap opens the same word card as every other
 * engine - the conjugation / compound analysis this panel used to show
 * inline now lives in the card's Dict tab for all Japanese engines, and its
 * translate / save / analysis buttons are the shared line actions.
 */
const IchiranCurrentSubtitle: React.FC<IchiranCurrentSubtitleProps> = ({ subtitle, fontScale = 1 }) => {
  const [segmented, setSegmented] = useState<SegmentedData | null>(null);
  const showFurigana = useParserStore(s => s.showFurigana);
  const wordStatuses = useParserStore(s => s.wordStatuses);
  const setWordStatus = useParserStore(s => s.setWordStatus);
  const jpColorScheme = useParserStore(s => s.jpColorScheme);
  const furiganaNewOnly = useParserStore(s => s.furiganaNewOnly);
  const knowledge = useWordKnowledge('ja');
  const selectWord = useParserStore(s => s.selectWord);
  const subtitlesTimed = useParserStore(s => s.subtitlesTimedByLang.ja);

  const { segment, getCached, prefetchAhead } = useIchiranCache();
  const statusMenu = useWordStatusMenu();
  const { markTap, selectedIndex } = useLineTap(subtitle);
  const { showHint, markTapped } = useFirstTapHint();
  const recordLookup = useWordLookupRecorder();

  const extractWords = (data: any): WordSegment[] => {
    const words: WordSegment[] = [];

    if (!data.data || !Array.isArray(data.data)) return words;

    data.data.forEach((item: any) => {
      if (typeof item === "string") {
        words.push({ text: item, punct: true });
        return;
      }

      if (Array.isArray(item) && item.length > 0) {
        const wordData = item[0];
        if (Array.isArray(wordData) && wordData.length > 0) {
          const segments = wordData[0];
          if (Array.isArray(segments)) {
            segments.forEach((segment: any) => {
              if (Array.isArray(segment) && segment.length >= 2) {
                const wordInfo = segment[1];
                if (wordInfo && typeof wordInfo === "object") {
                  // Handle both standard format (wordInfo.text) and alternative format (wordInfo.alternative)
                  let text = wordInfo.text;
                  let kana = "";
                  let readingRaw = wordInfo.reading || wordInfo.kana || "";

                  // If no direct text, check alternative array
                  if (!text && wordInfo.alternative && Array.isArray(wordInfo.alternative) && wordInfo.alternative.length > 0) {
                    const firstAlt = wordInfo.alternative[0];
                    text = firstAlt?.text;
                    readingRaw = firstAlt?.reading || firstAlt?.kana || readingRaw;
                  }

                  // Romanization only (no text) can't be turned back into Japanese - skip it.
                  if (!text) return;

                  // Extract kana inside 【 】 if present
                  if (readingRaw) {
                    const m = /【(.+?)】/.exec(readingRaw);
                    kana = m ? m[1] : (wordInfo.kana || wordInfo.alternative?.[0]?.kana || "");
                  }
                  words.push({ text, reading: kana || undefined, lemma: extractIchiranLemma(wordInfo) });
                }
              }
            });
          }
        }
      }
    });

    return words;
  };

  // Segment the line through the batched cache (high priority: it's on screen)
  // The line on screen now - a slow ichiran answer for an earlier line must
  // not land on this one (it showed, and mined, the previous line's words).
  const latestSubtitleRef = useRef(subtitle);
  latestSubtitleRef.current = subtitle;

  const segmentSubtitle = useCallback(() => {
    if (!subtitle) return;
    const cached = getCached(subtitle);
    if (cached) {
      setSegmented({ words: extractWords({ data: cached }), loading: false, error: false });
      return;
    }
    setSegmented({ words: [], loading: true, error: false });
    const forText = subtitle;
    segment(subtitle, (data) => {
      if (latestSubtitleRef.current !== forText) return;
      setSegmented(data
        ? { words: extractWords({ data }), loading: false, error: false }
        : { words: [], loading: false, error: true });
    }, 'high');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtitle, segment, getCached]);

  useEffect(() => {
    setSegmented(null);
    if (subtitle) segmentSubtitle();
  }, [subtitle, segmentSubtitle]);

  // Prefetch the next lines so Precise keeps pace with playback
  useEffect(() => {
    if (!subtitle || !subtitlesTimed || subtitlesTimed.length === 0) return;
    const currentIndex = subtitlesTimed.findIndex(s => s.text === subtitle);
    if (currentIndex >= 0) prefetchAhead(currentIndex, subtitlesTimed.map(s => s.text));
  }, [subtitle, subtitlesTimed, prefetchAhead]);

  if (!subtitle) return null;

  const words = segmented && !segmented.loading && !segmented.error ? segmented.words : null;
  const hintIndex = words ? words.findIndex(w => !w.punct) : -1;

  const handleTap = (i: number, e: React.MouseEvent) => {
    if (!words) return;
    const w = words[i];
    const dict = w.lemma || w.text;
    markTap(i);
    markTapped();
    selectWord(
      { original: w.text, dictionary: dict, furigana: w.reading || '', status: wordStatuses[w.text] || wordStatuses[dict] || '' } as any,
      words.map(x => ({ original: x.text, dictionary: x.lemma || x.text, furigana: x.reading || '' })) as any,
    );
    recordLookup(w.text, dict, w.reading || '');
    e.stopPropagation();
  };

  return (
    <>
      <SubtitleLineFrame fontScale={fontScale} lang="ja">
        {words ? (
          // Punctuation wraps with its word (kinsoku) - only ichiran's own
          // punctuation strings merge, never a real word.
          withKinsoku(words, (w) => (w.punct ? w.text : '')).map(({ item: w, index: i, leading, trailing }) => {
            if (w.punct) return <span key={i} className="inline-block">{leading}{w.text}{trailing}</span>;
            // Surface form first, dictionary form as fallback - 行く marked
            // known also colors 行きました.
            const status = wordStatuses[w.text] || (w.lemma ? wordStatuses[w.lemma] : '') || '';
            const lineStatus = resolveLineStatus({ surface: w.text, dictionary: w.lemma, userStatus: status, knowledge, lang: 'ja' });
            return (
              <SubtitleWord
                key={i}
                surface={w.text}
                reading={w.reading}
                showReading={showFurigana && !(furiganaNewOnly && lineStatus === 'known')}
                colorClass={getLineHighlight(lineStatus, jpColorScheme)}
                status={status || null}
                selected={i === selectedIndex}
                hint={showHint && i === hintIndex}
                leading={leading}
                trailing={trailing}
                onTap={(e) => handleTap(i, e)}
                onStatusMenu={(e) => statusMenu.open(w.text, e)}
              />
            );
          })
        ) : (
          // Segmenting (or failed): the line stays readable in the same band.
          <span className="inline-block px-[0.08em]">
            <ruby className="ruby-fixed">
              {subtitle}
              <rt className="ruby-rt opacity-0">{' '}</rt>
            </ruby>
          </span>
        )}
      </SubtitleLineFrame>
      {segmented?.error && (
        <p className="mt-1 text-center text-xs text-gray-400 dark:text-[#81a1c1]">
          Couldn&apos;t split this line into words.{' '}
          <button type="button" onClick={segmentSubtitle} className="underline hover:text-gray-600 dark:hover:text-[#88c0d0]">
            Retry
          </button>
        </p>
      )}
      <WordStatusMenu
        menu={statusMenu.menu}
        menuRef={statusMenu.ref}
        onPick={(word, s) => setWordStatus(word, s)}
        onClose={statusMenu.close}
      />
    </>
  );
};

export default IchiranCurrentSubtitle;
