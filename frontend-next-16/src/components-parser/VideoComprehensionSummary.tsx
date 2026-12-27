"use client";

import React, { useMemo, useState, useEffect } from "react";
import { FiAward } from "react-icons/fi";
import { useParserStore } from "@/features/parser/store";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { getKnownKanji, extractKanji } from "@/features/coverage/knownKanji";
import { computeCoverage, type Coverage } from "@/features/coverage/coverage";
import { summarizeVideoCoverage, type VideoWordFreq } from "@/features/coverage/videoCoverage";
import type { KnownWords } from "@/features/coverage/knownWords";
import { blendComprehensibility } from "@/features/knowledge/comprehensibility";
import { resolveLineStatus, useWordKnowledge } from "@/features/parser/wordKnowledge";
import { isStudyWorthy } from "@/features/parser/studyWorthy";
import type { LineStatus } from "@/features/parser/jp-color-schemes";
import { TIER_META } from "@/features/knowledge/stateStyles";

// ---------- One knowledge read for every video insight panel ----------------
//
// The header coverage chip (text-parser VideoCoverageChip) tokenizes the
// subtitles once and leaves the word list in the parser store (videoWordFreq),
// together with its raw vocab % (videoCoverage) and the studied-grammar count
// (videoGrammar). Every insight panel reads the same three, so they all show
// the header's number for the same video - never the learner's whole word
// history, which is what the old panels graded.

export type VideoWordState = Exclude<LineStatus, "">;

export interface VideoWordRow {
  /** Dictionary form, as the header tokenized it. */
  word: string;
  /** Occurrences in the video. */
  count: number;
  status: VideoWordState;
}

export interface VideoKnowledge {
  url: string;
  freq: VideoWordFreq;
  /** The header chip's headline: vocab % blended with studied grammar. */
  pct: number;
  /** Raw token-weighted vocab % (the header's tooltip number). */
  vocabPct: number;
  /** Grammar points the learner is studying that appear in the video. */
  grammarCount: number;
  /** The header's "N new": unique words neither known nor learning. */
  newWords: number;
  /** Token-weighted shares (known / with learning / warming up). */
  coverage: Coverage;
  /** Content words (particles and endings left out), most frequent first. */
  rows: VideoWordRow[];
  counts: Record<VideoWordState, number>;
}

/**
 * The insight panels' view of one video: the header chip's headline (its
 * reported raw vocab % when there is one, blended with the studied-grammar
 * count exactly as the header blends it) plus each content word's state.
 */
export function buildVideoKnowledge(
  url: string,
  freq: VideoWordFreq,
  kw: KnownWords,
  reportedPct: number | null,
  grammarCount: number
): VideoKnowledge | null {
  if (!url || freq.totalTokens === 0) return null;
  const summary = summarizeVideoCoverage(freq, kw);
  const vocabPct = reportedPct ?? summary.pct;
  const counts: Record<VideoWordState, number> = { known: 0, learning: 0, seen: 0, new: 0 };
  const rows: VideoWordRow[] = [];
  for (const [word, count] of freq.words) {
    if (!isStudyWorthy(word, "ja")) continue; // particles, endings, です...
    const status = resolveLineStatus({ surface: word, dictionary: word, knowledge: kw, lang: "ja" });
    if (!status) continue;
    counts[status] += 1;
    rows.push({ word, count, status });
  }
  rows.sort((a, b) => b.count - a.count);
  return {
    url,
    freq,
    pct: Math.round(blendComprehensibility(vocabPct, grammarCount, "video")),
    vocabPct,
    grammarCount,
    newWords: summary.newWords,
    coverage: computeCoverage(freq.words, freq.totalTokens, kw),
    rows,
    counts,
  };
}

/** Everything the insight panels know about the open video, or null until
 *  the header has tokenized it and knowledge has loaded. */
export function useVideoKnowledge(): VideoKnowledge | null {
  const url = useParserStore((s) => s.finalInputUrl);
  const wordFreq = useParserStore((s) => s.videoWordFreq);
  const videoCoverage = useParserStore((s) => s.videoCoverage);
  const videoGrammar = useParserStore((s) => s.videoGrammar);
  const kw = useWordKnowledge("ja");

  return useMemo(() => {
    // Japanese words only: the panels grade with Japanese knowledge.
    if (!url || !wordFreq || wordFreq.url !== url || wordFreq.lang !== "ja" || !kw) return null;
    return buildVideoKnowledge(
      url,
      wordFreq.freq,
      kw,
      // The header's own measurement when it has reported one for this video.
      videoCoverage?.url === url ? videoCoverage.pct : null,
      videoGrammar?.url === url ? videoGrammar.count : 0
    );
  }, [url, wordFreq, videoCoverage, videoGrammar, kw]);
}

// ---------- JLPT levels, one lookup per video for every panel ---------------

/** /e-api/v1/jlpt-lookup takes at most this many words per request. */
export const JLPT_LOOKUP_MAX = 1000;
const JLPT_CACHE_MAX = 20;
const jlptCache = new Map<string, Promise<Map<string, string>>>();

/** The words a JLPT panel looks up: the video's content words, most frequent
 *  first, capped at the endpoint's limit. */
export function jlptLookupWords(vk: VideoKnowledge): string[] {
  return vk.rows.slice(0, JLPT_LOOKUP_MAX).map((r) => r.word);
}

function lookupJlpt(url: string, words: string[]): Promise<Map<string, string>> {
  const hit = jlptCache.get(url);
  if (hit) return hit;
  const pending = (async () => {
    const res = await fetch("/e-api/v1/jlpt-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ words }),
    });
    if (!res.ok) throw new Error(`JLPT lookup failed: ${res.status}`);
    const data = await res.json();
    const levels = new Map<string, string>();
    for (const r of data?.results ?? []) {
      // "JLPT_N3" -> "N3"
      if (r?.found && typeof r.jlpt_level === "string") levels.set(r.word, r.jlpt_level.replace(/^JLPT_/, ""));
    }
    return levels;
  })();
  if (jlptCache.size >= JLPT_CACHE_MAX) jlptCache.clear();
  jlptCache.set(url, pending);
  pending.catch(() => jlptCache.delete(url));
  return pending;
}

/** JLPT level ("N5".."N1") per content word of the open video. Every panel
 *  shares one request per video. */
export function useVideoJlptLevels(vk: VideoKnowledge | null): {
  levels: Map<string, string> | null;
  loading: boolean;
} {
  const url = vk?.url ?? "";
  const freq = vk?.freq;
  // The word list depends on the video, not on the learner's statuses.
  const words = useMemo(() => (vk ? jlptLookupWords(vk) : []), [url, freq]); // eslint-disable-line react-hooks/exhaustive-deps
  const [state, setState] = useState<{ url: string; levels: Map<string, string> | null } | null>(null);
  useEffect(() => {
    if (!url || words.length === 0) return;
    let cancelled = false;
    lookupJlpt(url, words)
      .then((levels) => !cancelled && setState({ url, levels }))
      .catch((error) => {
        console.error("[VideoInsights] JLPT lookup failed:", error);
        if (!cancelled) setState({ url, levels: null });
      });
    return () => {
      cancelled = true;
    };
  }, [url, words]);
  const settled = state?.url === url;
  return { levels: settled ? state.levels : null, loading: Boolean(url) && words.length > 0 && !settled };
}

// ---------- The summary panel ------------------------------------------------

interface VideoComprehensionSummaryProps {
  darkMode?: boolean;
  compact?: boolean;
}

const VideoComprehensionSummary: React.FC<VideoComprehensionSummaryProps> = ({
  darkMode = false,
  compact = false,
}) => {
  const subtitlesTimedByLang = useParserStore((s) => s.subtitlesTimedByLang);
  const vk = useVideoKnowledge();
  const totalSubtitles = subtitlesTimedByLang?.ja?.length ?? 0;

  // Kanji-plane coverage of this video's subtitles (flashcards +
  // drawing). Logged-in only; hidden when no kanji or anonymous.
  const [kanjiCov, setKanjiCov] = useState<{ known: number; total: number } | null>(null);
  useEffect(() => {
    const text = (subtitlesTimedByLang?.ja || []).map((s: { text: string }) => s.text).join(" ");
    const chars = extractKanji(text);
    if (chars.length === 0) {
      setKanjiCov(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        const kk = await getKnownKanji(token);
        if (!cancelled) {
          setKanjiCov({
            known: chars.filter((c) => kk.known.has(c)).length,
            total: chars.length,
          });
        }
      } catch {
        /* tile stays hidden */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subtitlesTimedByLang]);

  // Don't show if no data
  if (totalSubtitles === 0 || !vk) {
    return null;
  }

  const headline = `${vk.pct}% known · ${vk.newWords} new`;
  const muted = darkMode ? "text-nord4" : "text-gray-500";
  const known = vk.coverage.tokenPct;
  const learning = Math.max(0, vk.coverage.tokenPctWithLearning - known);
  const warming = vk.coverage.seenPct;

  if (compact) {
    return (
      <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm tabular-nums ${
        darkMode
          ? 'bg-nord1 border-nord3 text-nord6'
          : 'bg-white border-gray-200 text-gray-900'
      }`}>
        <FiAward className="w-4 h-4" />
        {headline}
      </div>
    );
  }

  const tiles: { label: string; value: string | number; tone: string; title?: string }[] = [
    // The word-state palette (TIER_META), as on the subtitle line's words.
    { label: "Known", value: vk.counts.known, tone: TIER_META.known.text },
    { label: "Learning", value: vk.counts.learning, tone: TIER_META.learning.text },
    { label: "Warming up", value: vk.counts.seen, tone: TIER_META.seen.text, title: "Met before, not yet studied" },
    { label: "New", value: vk.counts.new, tone: darkMode ? "text-nord6" : "text-gray-900" },
  ];
  if (kanjiCov) {
    tiles.push({
      label: "Kanji known",
      value: `${kanjiCov.known}/${kanjiCov.total}`,
      tone: "text-purple-600 dark:text-[#b48ead]",
      title: "Kanji in these subtitles you can read - from flashcards and drawing practice",
    });
  }

  return (
    <div className={`rounded-lg border ${
      darkMode
        ? 'bg-nord1 border-nord3'
        : 'bg-white border-gray-200'
    }`}>
      {/* Header */}
      <div className={`px-4 py-3 border-b ${
        darkMode ? 'border-nord3 bg-nord0' : 'border-gray-200 bg-gray-50'
      }`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FiAward className={`w-5 h-5 ${
              darkMode ? 'text-nord8' : 'text-indigo-600'
            }`} />
            <h3 className={`font-semibold text-lg ${
              darkMode ? 'text-nord6' : 'text-gray-900'
            }`}>
              Video Comprehension Summary
            </h3>
          </div>

          <div className={`text-xs ${muted}`}>
            {totalSubtitles} subtitles · {vk.rows.length} words
          </div>
        </div>
      </div>

      {/* The header chip's number */}
      <div className="px-4 py-5">
        <div className="flex items-baseline gap-2 tabular-nums">
          <span className={`text-3xl font-bold ${darkMode ? 'text-nord6' : 'text-gray-900'}`}>
            {vk.pct}%
          </span>
          <span className={`text-sm ${muted}`}>
            known · {vk.newWords} new
          </span>
        </div>
        {vk.grammarCount > 0 && (
          <p className={`mt-1 text-xs ${muted}`}>
            {vk.vocabPct}% of the words · {vk.grammarCount} grammar point{vk.grammarCount !== 1 ? 's' : ''} above you
          </p>
        )}

        {/* What you hear, weighted by how often each word is said */}
        <div className={`mt-4 h-2 rounded-full overflow-hidden flex ${darkMode ? 'bg-nord2' : 'bg-gray-200'}`}>
          <div className="h-full bg-green-500 dark:bg-[#a3be8c] transition-all duration-500" style={{ width: `${known}%` }} />
          <div className={`h-full ${TIER_META.learning.dot} transition-all duration-500`} style={{ width: `${learning}%` }} />
          <div className={`h-full ${TIER_META.seen.dot} transition-all duration-500`} style={{ width: `${warming}%` }} />
        </div>
        <div className={`mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums ${muted}`}>
          <span>{Math.round(known)}% known</span>
          {learning >= 0.5 && <span>+{Math.round(learning)}% learning</span>}
          {warming >= 0.5 && <span>+{Math.round(warming)}% warming up</span>}
          <span>of what you hear</span>
        </div>
      </div>

      {/* Unique words by state */}
      <div className={`grid grid-cols-2 ${kanjiCov ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-2 px-4 py-4 border-t ${
        darkMode ? 'border-nord3' : 'border-gray-200'
      }`}>
        {tiles.map((t) => (
          <div
            key={t.label}
            title={t.title}
            className={`p-2 rounded-lg text-center ${darkMode ? 'bg-nord0' : 'bg-gray-50'}`}
          >
            <div className={`text-xl font-semibold tabular-nums ${t.tone}`}>{t.value}</div>
            <div className={`text-xs ${muted}`}>{t.label}</div>
          </div>
        ))}
      </div>
      <p className={`px-4 pb-3 text-xs italic ${muted}`}>
        Unique words by dictionary form, particles and endings left out.
      </p>
    </div>
  );
};

export default VideoComprehensionSummary;
