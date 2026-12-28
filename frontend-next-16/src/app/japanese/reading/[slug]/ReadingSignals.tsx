"use client";

// §2.13 readings coverage signals (audit TOOL_INTEGRATION_AUDIT.md).
//
// Consume: tokenizes the story text with the shared d-api MeCab helper and
// renders the coverage door ("NN% known · M new words", CoverageChipWithGap:
// records the measurement under reading:<slug>, shows the quiet up-delta
// since the last visit and opens the close-the-gap plan) plus leech / due
// chips (logged-in only, hidden at zero). Knowledge is the live shared union
// (useWordKnowledge), so a word marked known in the story moves the chip
// without a reload; anonymous users get their locally persisted statuses.
//
// The reading encounter batch is produced by the story's tap-reader
// (ReadingComponent, useTapReader with contentId reading:<slug>), from the
// words actually displayed - one producer, so counts are never doubled.
//
// The tokenized word list is cached per slug in sessionStorage so revisits
// render the chips without re-parsing.

import { useEffect, useMemo, useState } from "react";
import { extractKanji } from "@/features/coverage/knownKanji";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import {
  tokenizeSubtitleText,
  summarizeVideoCoverage,
  type VideoWordFreq,
} from "@/features/coverage/videoCoverage";
import { fetchLexemeFlags, type LexemeFlags } from "@/features/knowledge/encounterSync";
import { LEECH_CHIP } from "@/features/knowledge/stateStyles";
import LearnKanjiHere from "@/features/coverage/LearnKanjiHere";
import CoverageChipWithGap from "@/components/coverage/CoverageChipWithGap";
// §5a: two-axis difficulty - vocab % blended with detected grammar gaps
import {
  fetchGrammarStatus,
  studyingGrammarTitles,
} from "@/features/knowledge/grammarStatus";
import { blendComprehensibility } from "@/features/knowledge/comprehensibility";

const wordsCacheKey = (slug: string) => `readCov:words:${slug}`;

/** Word-frequency list for this story: sessionStorage cache per slug, else
 *  the shared d-api MeCab tokenizer. Null when the tokenizer is unreachable. */
async function getStoryWordFreq(
  slug: string,
  text: string
): Promise<VideoWordFreq | null> {
  try {
    const cached = sessionStorage.getItem(wordsCacheKey(slug));
    if (cached) return JSON.parse(cached) as VideoWordFreq;
  } catch {
    /* unreadable cache - recompute */
  }
  try {
    const freq = await tokenizeSubtitleText(text);
    try {
      sessionStorage.setItem(wordsCacheKey(slug), JSON.stringify(freq));
    } catch {
      /* storage full/blocked - chips still render this visit */
    }
    return freq;
  } catch {
    return null;
  }
}

interface ReadingSignalsProps {
  slug: string;
  title: string;
  japaneseText: string[];
}

export default function ReadingSignals({
  slug,
  title,
  japaneseText,
}: ReadingSignalsProps) {
  const [freq, setFreq] = useState<VideoWordFreq | null>(null);
  const [flags, setFlags] = useState<LexemeFlags | null>(null);
  // §5a: grammar points the user is studying that appear in this story -
  // 0 while anonymous / undetected, so the blend degrades to vocab-only.
  const [grammarCount, setGrammarCount] = useState(0);
  // Live knowledge: refreshed after any status write, here or in another tab.
  const kw = useWordKnowledge("ja");
  const kk = useKnownKanji();

  useEffect(() => {
    setFreq(null);
    setFlags(null);
    const text = (japaneseText ?? []).join("\n");
    if (!slug || !text.trim()) return;
    let cancelled = false;
    (async () => {
      const f = await getStoryWordFreq(slug, text);
      if (cancelled || !f || f.totalTokens === 0) return;
      setFreq(f);
      const lf = await fetchLexemeFlags(f.words.map(([w]) => w));
      if (!cancelled) setFlags(lf);
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, japaneseText]);

  const coverage = useMemo(() => (freq && kw ? summarizeVideoCoverage(freq, kw) : null), [freq, kw]);

  // Kanji-plane coverage: characters the user can read via the
  // kanji flashcards, or drawing declarations (logged-in only).
  const kanjiCov = useMemo(() => {
    if (!kk) return null;
    const chars = extractKanji((japaneseText ?? []).join("\n"));
    if (chars.length === 0) return null;
    return { known: chars.filter((c) => kk.known.has(c)).length, total: chars.length };
  }, [kk, japaneseText]);

  // §5a mirror of the text-parser grammar effect: one grammar-patterns POST
  // over the story text, intersected with the grammar points the user is
  // studying (learning or due) - feeds the blended chip headline. Logged-in
  // only; anonymous users keep the vocab-only number.
  useEffect(() => {
    setGrammarCount(0);
    const text = (japaneseText ?? []).join("\n");
    if (!text.trim()) return;
    let cancelled = false;
    (async () => {
      const status = await fetchGrammarStatus();
      if (cancelled || !status) return; // anonymous - vocab-only chip
      const studying = studyingGrammarTitles(status);
      if (studying.size === 0) return;
      try {
        const res = await fetch("/e-api/v1/grammar-patterns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, maxResults: 100 }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const detected: string[] = (data?.patterns ?? []).map(
          (p: { title: string }) => p.title
        );
        const hits = detected.filter((t) => studying.has(t));
        if (!cancelled) setGrammarCount(hits.length);
      } catch {
        /* detection service unreachable - vocab-only chip */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [japaneseText]);

  const hasLeeches = (flags?.leeches.length ?? 0) > 0;
  const hasDue = (flags?.due.length ?? 0) > 0;
  // The seeding offer is worth a row on its own: a reader who knows none of
  // this story's kanji has no other signal, and that is exactly who it is for.
  const storyText = (japaneseText ?? []).join("\n");
  if (!coverage && !kanjiCov && !hasLeeches && !hasDue && !storyText.trim()) return null;

  // §5a: headline % is the vocab×grammar blend - each studying-grammar point
  // detected in the story shaves 1.5 pts (capped at 12); raw vocab % moves to
  // the tooltip so nothing is lost.
  const blendedPct = coverage
    ? Math.round(blendComprehensibility(coverage.pct, grammarCount, "reading"))
    : 0;

  // Same thresholds as the video coverage chip (text-parser / local-subtitles).
  const coverageTint = !coverage
    ? ""
    : blendedPct >= 95
      ? "bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]"
      : blendedPct >= 85
        ? "bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]"
        : blendedPct >= 70
          ? "bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]"
          : "bg-orange-50 dark:bg-[#d08770]/30 text-orange-700 dark:text-[#d08770]";

  const headline = coverage
    ? `${blendedPct}% known${(coverage.seenPct ?? 0) >= 1 ? ` · +${coverage.seenPct}% warming up` : ""} · ${coverage.newWords} new word${coverage.newWords !== 1 ? "s" : ""}`
    : "";

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {coverage && freq && (
        <CoverageChipWithGap
          chipTint={coverageTint}
          title={
            grammarCount > 0
              ? `${coverage.pct}% vocab · ${grammarCount} grammar point${grammarCount !== 1 ? "s" : ""} above you`
              : "Share of this story's Japanese words you already know"
          }
          label={headline}
          words={freq.words}
          totalTokens={freq.totalTokens}
          contentLabel="this story"
          contentId={`reading:${slug}`}
          contentType="reading"
          contentTitle={title}
          pct={coverage.pct}
          seenPct={coverage.seenPct}
          lang="ja"
        />
      )}
      {kanjiCov && (
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead]"
          title="Kanji in this story you can already read - from flashcard decks and drawing practice"
        >
          {kanjiCov.known}/{kanjiCov.total} kanji known
        </span>
      )}
      <LearnKanjiHere text={storyText} label="in this story" compact />
      {flags && hasLeeches && (
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums ${LEECH_CHIP}`}
          title={`Your tricky words in this story: ${flags.leeches.slice(0, 10).join("、")}`}
        >
          {flags.leeches.length} leech{flags.leeches.length !== 1 ? "es" : ""}
        </span>
      )}
      {flags && hasDue && (
        <span
          className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums bg-yellow-50 dark:bg-[#ebcb8b]/30 text-yellow-700 dark:text-[#ebcb8b]"
          title={`Due for review in this story: ${flags.due.slice(0, 10).join("、")}`}
        >
          {flags.due.length} due word{flags.due.length !== 1 ? "s" : ""}
        </span>
      )}
    </div>
  );
}
