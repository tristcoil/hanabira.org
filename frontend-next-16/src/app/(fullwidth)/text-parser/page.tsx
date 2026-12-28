"use client";

// call like:
// https://localhost/text-parser?type=youtube&url=https://www.youtube.com/watch?v=-cbuS40rNSw
// https://localhost/text-parser?type=custom_text
// text for parser testing:
// https://www.dreamslandlyrics.com/2020/04/yorushika-hana-ni-bourei-lyrics.html

import React, { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";

// Suspense is required to wrap components using useSearchParams to prevent hydration mismatch

// Hero Icons
import {
  LanguageIcon,
  ChartBarIcon,
  FaceSmileIcon,
  DocumentTextIcon,
  DocumentDuplicateIcon,
  BookOpenIcon,
  InformationCircleIcon,
  PlayCircleIcon,
  QuestionMarkCircleIcon,
  Bars3BottomLeftIcon,
  SparklesIcon,
  XMarkIcon,
  ChatBubbleBottomCenterTextIcon,
  SignalIcon,
  ListBulletIcon,
  GlobeAltIcon,
  MicrophoneIcon,
  ChevronDownIcon,
  ArrowUpTrayIcon,
} from '@heroicons/react/24/outline';

// Removed unused imports (axios, ReactMarkdown, legacy components)
import KanjiDisplay from "@/components-parser/KanjiDisplay";
import CreateReadingFlashcard from "@/components-parser/CreateReadingFlashcard";
import RadicalInfo from "@/components-parser/RadicalInfo";
import UnifiedGptComponent from "@/components-parser/UnifiedGptComponent";
import KuroShiroPropsConverter from "@/components-parser/KuroShiroPropsConverter";
import WordDetailsSidebar from "@/components-parser/WordDetailsSidebar";
import JapaneseTextParser from "@/components-parser/JapaneseTextParser";
import { API_LANG, LANG_NAME, type StudyLang } from "@/lib/studyLang";
import GrammarExplanation from "@/components-parser/GrammarExplanation";

import ExampleVideos from "@/components-parser/ExampleVideos";
import SubtitleInfo from "@/components-parser/SubtitleInfo";
import Disclaimer from "@/components-parser/Disclaimer";

import YouTubeUrlInputForm from "@/components-parser/YouTubeUrlInputForm";
import YouTubeComponent from "@/components-parser/YouTubeComponent";
import NextAtYourLevel from "@/components-parser/NextAtYourLevel";
import FuriganaConverterV2 from "@/components-parser/FuriganaConverterV2";
import Tabs from "@/components-parser/Tabs";
import Tab from "@/components-parser/Tab";

import SubtitleUploader from "@/components-parser/SubtitleUploader";


// New UI components
import AppHeader from "@/components-parser/AppHeader";
import ToolBar from "@/components-parser/ToolBar";
import WordAnalysisModal from "@/components-parser/WordAnalysisModal";
import WordAnalysisSidebar from "@/components-parser/WordAnalysisSidebar";
import WordBottomSheet from "@/components-parser/WordBottomSheet";

import ShortcutsHelpModal from "@/components-parser/ShortcutsHelpModal";
import InfoModal from "@/components-parser/InfoModal";
import ErrorBar from "@/components-parser/ErrorBar";

import GettingStartedCard from "@/components-parser/GettingStartedCard";
import { useReadingStatistics } from "@/components-parser/ReadingStatistics";


import { useUser } from "@/lib/localUser";

// Hooks
import { useKeyboardShortcuts, KeyboardShortcut } from "@/hooks/useKeyboardShortcuts";
import { useVideoVocabAnalysis } from "@/hooks/useVideoVocabAnalysis";

// Import design system CSS
import "@/styles/text-parser.css";
// Parser feature store
import { useParserStore } from "@/features/parser/store";
import { useParserUrlParams } from "@/features/parser/useParserUrlParams";
import * as parserCfg from "@/features/parser/config";
import { usePhoneLayout } from "@/features/parser/usePhoneLayout";
import { SUBTITLE_TOOLS_ID, OPEN_SUBTITLE_TOOLS_EVENT } from "@/features/parser/subtitleTools";
import PlayerSkeleton from "@/components-parser/PlayerSkeleton";
import { isVideoDeepLink } from "@/features/parser/phoneStage";
// Coverage engine (W1c video coverage chip)
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { getKnownWords, type KnownWords } from "@/features/coverage/knownWords";
import { localKnownWords } from "@/features/familiarity/localFamiliarity";
import {
  tokenizeSubtitleText,
  summarizeVideoCoverage,
  videoCoverageCacheKey,
  type VideoWordFreq,
  type VideoCoverageSummary,
} from "@/features/coverage/videoCoverage";
// Knowledge chips + §5.2 encounter producer (P2.1/P2.2)
import {
  fetchLexemeFlags,
  sendLexemeEncounters,
  videoContentId,
  type LexemeFlags,
} from "@/features/knowledge/encounterSync";
import GrammarStateDot from "@/components/knowledge/GrammarStateDot";
// §2: coverage chip that opens the "close the gap" pre-study plan
import GapClosedBanner from "@/components/coverage/GapClosedBanner";
import CoverageChipWithGap from "@/components/coverage/CoverageChipWithGap";
// Grammar ULP chip (§3.A): grammar points the user studies, seen in this video
import { fetchGrammarStatus, studyingGrammarTitles } from "@/features/knowledge/grammarStatus";
// §5a: two-axis difficulty - vocab % blended with detected grammar gaps
import { blendComprehensibility } from "@/features/knowledge/comprehensibility";
// §2.5 follow-up: custom-text → text-parser content attribution shares the
// Articles Library digest so both surfaces agree on "custom:<digest>" ids.
import { textDigest } from "@/app/custom-text/textInsights";

/** Map fontSize store value → CSS class */
const FONT_SIZE_CLASS: Record<string, string> = { small: 'fs-small', medium: 'fs-medium', large: 'fs-large', xlarge: 'fs-xlarge' };

/** Compact A−/A/A+ segmented control for the reader font-size presets
    (persisted in the parser store; middle A resets to medium). */
function FontSizeControl({
  fontSize,
  onDecrease,
  onIncrease,
  onReset,
}: {
  fontSize: string;
  onDecrease: () => void;
  onIncrease: () => void;
  onReset: () => void;
}) {
  const btn =
    'px-2 py-1 leading-none text-gray-600 dark:text-nord4 hover:bg-gray-100 dark:hover:bg-nord3 disabled:opacity-40 disabled:cursor-not-allowed transition-colors';
  return (
    <div
      role="group"
      aria-label="Reader font size"
      className="flex items-center rounded-md border border-gray-200 dark:border-nord3 bg-white/80 dark:bg-nord2/80 overflow-hidden"
    >
      <button type="button" onClick={onDecrease} disabled={fontSize === 'small'} title="Smaller text" aria-label="Smaller text" className={`${btn} text-[11px]`}>
        A−
      </button>
      <button type="button" onClick={onReset} title="Reset text size" aria-label="Reset text size" className={`${btn} text-[13px] border-x border-gray-200 dark:border-nord3`}>
        A
      </button>
      <button type="button" onClick={onIncrease} disabled={fontSize === 'xlarge'} title="Larger text" aria-label="Larger text" className={`${btn} text-[15px]`}>
        A+
      </button>
    </div>
  );
}

/** The .srt import/export tools. On the phone watch view they sit
    behind one calm row at the end of the page (bonsai: defer, never delete);
    openSubtitleTools() opens and scrolls to them from the player's menus. */
function SubtitleToolsSection({ collapsible, children }: { collapsible: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_SUBTITLE_TOOLS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SUBTITLE_TOOLS_EVENT, onOpen);
  }, []);
  if (!collapsible) {
    return <div id={SUBTITLE_TOOLS_ID} className="mt-6 mb-4">{children}</div>;
  }
  return (
    <div id={SUBTITLE_TOOLS_ID} className="mx-3 mt-6 mb-4 scroll-mt-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full min-h-[44px] flex items-center gap-2 px-1 text-left text-sm text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9] transition-colors"
      >
        <ArrowUpTrayIcon className="w-4 h-4 flex-shrink-0" />
        <span className="flex-1">Subtitle files</span>
        <ChevronDownIcon className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}

/** Default example text for the text input area */
const INPUT_TEXT_EXAMPLE = `
    Example Japanese text (Iroha poem):
    
    いろは歌

    色は匂えど
    散りぬるを
    我が世誰ぞ
    常ならん
    有為の奥山
    今日越えて
    浅き夢見じ
    酔いもせず
  `;


/** Tokenizer per study language - each yields dictionary-form frequencies. */
const TOKENIZE: Record<StudyLang, (text: string) => Promise<VideoWordFreq>> = {
  ja: tokenizeSubtitleText,
};
/** Where "Review" sends a learner in each language. */
const DECK_HREF: Record<StudyLang, string> = {
  ja: "/japanese/flashcards",
};
/** The lang attribute for a run of words. */
const WORDS_LANG_TAG: Record<StudyLang, string> = { ja: "ja", };

/**
 * W1c: "87% known · 41 new words" chip for the loaded YouTube video, in
 * every study language. Tokenizes the subtitles once per video client-side
 * and recomputes when word statuses change. Authenticated users measure
 * against the known-words service; anonymous users against the parser's
 * local word statuses. Renders nothing until a summary (or
 * sessionStorage-cached one) exists.
 */
function VideoCoverageChip() {
  const finalInputUrl = useParserStore(s => s.finalInputUrl);
  const targetLanguage = useParserStore(s => s.targetLanguage);
  const videoTitle = useParserStore(s => s.videoTitle);
  const jaSubtitleText = useParserStore(s => s.subtitlesPlainTextByLang.ja);
  const wordStatuses = useParserStore(s => s.wordStatuses);
  const lang: StudyLang = targetLanguage;
  const subtitleText = jaSubtitleText;
  // A status set in the player recomputes the chip (it also drops the known-words cache)
  const activeStatuses = wordStatuses;
  const [freq, setFreq] = useState<VideoWordFreq | null>(null);
  const [summary, setSummary] = useState<VideoCoverageSummary | null>(null);
  // Leech/due words in this video (P2.2) - null while anonymous/unfetched.
  const [flags, setFlags] = useState<LexemeFlags | null>(null);
  // Grammar points the user is studying that appear in this video (§3.A) -
  // null while anonymous/unfetched/none detected.
  const [grammarTitles, setGrammarTitles] = useState<string[] | null>(null);
  // Which item's list is open (phones cannot hover a tooltip)
  const [openList, setOpenList] = useState<'leech' | 'due' | 'grammar' | null>(null);

  // Tokenize once per video; show the cached summary (if any) immediately.
  // The word list goes to the store too (videoWordFreq), so later readers
  // never tokenize the transcript a second time.
  useEffect(() => {
    setFreq(null);
    setFlags(null);
    let cached: VideoCoverageSummary | null = null;
    if (finalInputUrl) {
      try {
        const raw = sessionStorage.getItem(videoCoverageCacheKey(finalInputUrl));
        if (raw) cached = JSON.parse(raw);
      } catch { /* unreadable cache - recompute below */ }
    }
    setSummary(cached);
    if (!finalInputUrl || !subtitleText.trim()) return;
    let cancelled = false;
    TOKENIZE[lang](subtitleText)
      .then((f) => {
        if (cancelled) return;
        setFreq(f);
        useParserStore.getState().setVideoWordFreq(finalInputUrl, lang, f);
      })
      .catch(() => { /* tokenizer unreachable - keep the cached value */ });
    return () => { cancelled = true; };
  }, [finalInputUrl, lang, subtitleText]);

  // Recompute coverage when tokens or word statuses change (status updates
  // also invalidate the known-words cache, so this refetches fresh data).
  useEffect(() => {
    if (!freq || freq.totalTokens === 0 || !finalInputUrl) return;
    let cancelled = false;
    (async () => {
      let authToken = '';
      try { authToken = pickBestToken(await fetchTokensCached()); } catch { /* anonymous */ }
      const kwLang = API_LANG[lang];
      let kw: KnownWords | null = null;
      if (authToken) {
        try { kw = await getKnownWords(authToken, kwLang); } catch { return; }
      } else {
        // Anonymous: shared local fallback (parser statuses + quick_vocab flips).
        kw = localKnownWords(kwLang);
        if (!kw) return; // nothing to measure against
      }
      if (cancelled || !kw) return;
      const next = summarizeVideoCoverage(freq, kw);
      setSummary(next);
      // Feeds the end-of-video card (coverage when the video opened vs now)
      useParserStore.getState().reportVideoCoverage(finalInputUrl, next.pct);
      try {
        sessionStorage.setItem(videoCoverageCacheKey(finalInputUrl), JSON.stringify(next));
      } catch { /* storage full/blocked - chip still renders */ }
    })();
    return () => { cancelled = true; };
  }, [freq, lang, activeStatuses, finalInputUrl]);

  // P2.2: leech/due flags over the video's word list (logged-in only,
  // uncached - `due` is time-sensitive). Encounters are NOT sent here:
  // only the lines actually watched count (watchedLineEncounters, fed by
  // the subtitle line as it plays).
  useEffect(() => {
    if (!freq || freq.totalTokens === 0 || !finalInputUrl) return;
    let cancelled = false;
    const byCount = [...freq.words].sort((a, b) => b[1] - a[1]);
    fetchLexemeFlags(byCount.map(([w]) => w), lang).then((f) => {
      if (!cancelled) setFlags(f);
    });
    return () => { cancelled = true; };
  }, [freq, finalInputUrl, lang]);

  // §3.A grammar chip: detect grammar patterns in the subtitle text via the
  // express plaintext-regex service (POST /e-api/v1/grammar-patterns), then
  // intersect with the grammar points the user is studying (learning state or
  // due, from /f-api/v1/grammar-status). Logged-in only; hidden at zero.
  // The count also goes to the store, so the recap blends the same way.
  useEffect(() => {
    setGrammarTitles(null);
    if (!finalInputUrl || lang !== 'ja' || !jaSubtitleText.trim()) return;
    let cancelled = false;
    (async () => {
      const status = await fetchGrammarStatus('ja');
      if (cancelled || !status) return; // anonymous - chip hidden
      const studying = studyingGrammarTitles(status);
      if (studying.size === 0) return;
      try {
        const res = await fetch('/e-api/v1/grammar-patterns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: jaSubtitleText, maxResults: 100 }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const detected: string[] = (data?.patterns ?? []).map((p: { title: string }) => p.title);
        const hits = detected.filter((t) => studying.has(t));
        if (cancelled) return;
        useParserStore.getState().reportVideoGrammar(finalInputUrl, hits.length);
        if (hits.length > 0) setGrammarTitles(hits);
      } catch { /* detection service unreachable - chip stays hidden */ }
    })();
    return () => { cancelled = true; };
  }, [finalInputUrl, lang, jaSubtitleText]);

  if (!summary && !flags && !grammarTitles) return null;
  // §2: the coverage chip is also the door to the "close the gap" plan -
  // keeping the plan behind one click leaves this row calm (bonsai) while
  // putting the action one intentional step away.
  const gapWords: [string, number][] = freq ? freq.words : [];
  const gapTotalTokens = freq?.totalTokens ?? 0;
  // §5a: headline % is the vocab×grammar blend - each studying-grammar point
  // detected in the video shaves 1.5 pts (capped at 12); raw vocab % moves to
  // the tooltip so nothing is lost. (Grammar detection runs on Japanese.)
  const grammarCount = grammarTitles?.length ?? 0;
  const blendedPct = summary ? Math.round(blendComprehensibility(summary.pct, grammarCount, 'video')) : 0;
  // One quiet meta line under the title, not a row of tinted chips: the
  // level shows as a small dot, everything else is muted text that still
  // opens its list or plan on click (the coverage % was one of four colours
  // competing with the video).
  const levelDot = !summary ? ''
    : blendedPct >= 95 ? 'bg-green-500 dark:bg-[#a3be8c]'
    : blendedPct >= 85 ? 'bg-blue-500 dark:bg-[#88c0d0]'
    : blendedPct >= 70 ? 'bg-yellow-400 dark:bg-[#ebcb8b]'
    : 'bg-orange-400 dark:bg-[#d08770]';
  // #6b7280 = gray-500 spelled out: text-parser.css brightens .text-gray-500
  // to nord4 in dark mode, and this line stays muted.
  const quiet = 'text-[#6b7280] dark:text-[#81a1c1] font-normal hover:bg-gray-100 dark:hover:bg-[#434c5e] hover:text-gray-800 dark:hover:text-[#d8dee9]';
  const sep = <span aria-hidden="true" className="text-gray-300 dark:text-[#4c566a]">·</span>;
  const dot = <span aria-hidden="true" className={`mr-1.5 inline-block w-1.5 h-1.5 rounded-full ${levelDot}`} />;
  const warming = summary && (summary.seenPct ?? 0) >= 1 ? ` (+${summary.seenPct}% warming up)` : '';
  const metaBtn = 'flex-shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md text-xs tabular-nums transition-colors text-[#6b7280] dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#434c5e] hover:text-gray-800 dark:hover:text-[#d8dee9]';
  const toggle = (which: 'leech' | 'due' | 'grammar') => setOpenList(openList === which ? null : which);
  return (
    <>
      {summary && (
        <>
          {sep}
          <CoverageChipWithGap
            chipTint={quiet}
            leading={dot}
            title={(grammarCount > 0
              ? `${summary.pct}% vocab · ${grammarCount} grammar point${grammarCount !== 1 ? 's' : ''} above you`
              : `Share of this video's ${LANG_NAME[lang]} words you already know`) + warming}
            label={`${blendedPct}% known · ${summary.newWords} new`}
            words={gapWords}
            totalTokens={gapTotalTokens}
            contentLabel="this video"
            contentId={finalInputUrl ? videoContentId(finalInputUrl) : 'video'}
            contentType="video"
            contentTitle={videoTitle || undefined}
            pct={summary.pct}
            seenPct={summary.seenPct}
            lang={lang}
          />
        </>
      )}
      {flags && flags.due.length > 0 && (
        <>
          {sep}
          <button
            type="button"
            onClick={() => toggle('due')}
            aria-expanded={openList === 'due'}
            className={metaBtn}
            title={`Due for review in this video: ${flags.due.slice(0, 10).join('、')}`}
          >
            {flags.due.length} due
          </button>
        </>
      )}
      {flags && flags.leeches.length > 0 && (
        <>
          {sep}
          <button
            type="button"
            onClick={() => toggle('leech')}
            aria-expanded={openList === 'leech'}
            className={metaBtn}
            title={`Your tricky words in this video: ${flags.leeches.slice(0, 10).join('、')}`}
          >
            {flags.leeches.length} leech{flags.leeches.length !== 1 ? 'es' : ''}
          </button>
        </>
      )}
      {grammarTitles && grammarTitles.length > 0 && (
        <>
          {sep}
          <button
            type="button"
            onClick={() => toggle('grammar')}
            aria-expanded={openList === 'grammar'}
            className={metaBtn}
            title={`Grammar you're studying in this video: ${grammarTitles.slice(0, 10).join('、')}`}
          >
            {grammarTitles.length} grammar point{grammarTitles.length !== 1 ? 's' : ''}
          </button>
        </>
      )}
      {openList && (flags || grammarTitles) && (
        // A popover under the title row (its nearest positioned ancestor):
        // in the row it pushed the player down a line when opened.
        <div className="absolute inset-x-3 top-full z-40 px-3 py-2 rounded-md whitespace-normal text-xs bg-white dark:bg-[#3b4252] shadow-lg ring-1 ring-gray-200 dark:ring-[#4c566a] text-gray-600 dark:text-[#d8dee9]">
          {openList === 'grammar' ? (
            <>
              <span className="text-gray-400 dark:text-[#81a1c1]">Grammar you&apos;re studying in this video: </span>
              <span className="inline-flex flex-wrap gap-x-3 gap-y-1 align-middle">
                {(grammarTitles ?? []).slice(0, 20).map((t) => (
                  <a
                    key={t}
                    href={`/japanese/grammarpoint/${encodeURIComponent(t.replace(/\//g, '-'))}`}
                    className="inline-flex items-center gap-1.5 hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors"
                  >
                    <GrammarStateDot title={t} lang="ja" />
                    <span lang="ja">{t}</span>
                  </a>
                ))}
              </span>
            </>
          ) : flags && (
            <>
              <span className="text-gray-400 dark:text-[#81a1c1]">
                {openList === 'due' ? 'Due for review in this video: ' : 'Words that keep slipping: '}
              </span>
              <span lang={WORDS_LANG_TAG[lang]}>{(openList === 'due' ? flags.due : flags.leeches).slice(0, 20).join('、')}</span>
              {openList === 'due' && (
                <a href={DECK_HREF[lang]} className="ml-2 text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">Review →</a>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

/** custom-text → text-parser handoff payload (sessionStorage.readerText).
 *  contentId is absent in pre-§2.5-follow-up payloads - always optional. */
type ReaderHandoff = { text?: string; title?: string; contentId?: string };

/**
 * §2.5 follow-up: the VideoCoverageChip meta line for text mode, in every
 * study language - blended coverage % (the door to the gap plan), due /
 * leech lists and studied grammar over the committed input text. Attribution: when the current text arrived via the
 * custom-text handoff, its contentId/title win; otherwise (old payload or
 * direct paste) the same textDigest yields the identical "custom:<digest>"
 * id, so the Articles Library's "encSent:custom:<digest>" session guard is
 * shared and whichever surface sends first wins. Anonymous users degrade
 * exactly like video mode: coverage vs. local word statuses, no flags, no
 * grammar chip, encounters skipped inside sendLexemeEncounters.
 */
function CustomTextCoverageChip({ handoff }: { handoff: ReaderHandoff | null }) {
  const inputText = useParserStore(s => s.inputText);
  const targetLanguage = useParserStore(s => s.targetLanguage);
  const wordStatuses = useParserStore(s => s.wordStatuses);
  // The loaded video's transcript also fills the text reader: that text was
  // met through the video (watched lines), never counted again as reading.
  const videoTranscript = useParserStore(s => s.subtitlesPlainTextByLang[s.targetLanguage] ?? '');
  const lang: StudyLang = targetLanguage;
  const activeStatuses = wordStatuses;
  const [freq, setFreq] = useState<VideoWordFreq | null>(null);
  const [summary, setSummary] = useState<VideoCoverageSummary | null>(null);
  const [flags, setFlags] = useState<LexemeFlags | null>(null);
  const [grammarTitles, setGrammarTitles] = useState<string[] | null>(null);
  const [openList, setOpenList] = useState<'leech' | 'due' | 'grammar' | null>(null);

  // Handoff metadata only applies while the loaded text is the handed-off
  // text - a fresh paste must re-derive its own digest, never inherit the
  // previous article's id.
  const fromHandoff = Boolean(handoff && handoff.text === inputText);
  const resolvedContentId = useMemo(() => {
    if (!inputText.trim()) return '';
    return (fromHandoff && handoff?.contentId) || `custom:${textDigest(inputText)}`;
  }, [fromHandoff, handoff?.contentId, inputText]);
  // Same truncation rule as the Articles Library producer.
  const resolvedTitle = ((fromHandoff && handoff?.title) || inputText).slice(0, 40);
  const isTranscript = !!videoTranscript && videoTranscript === inputText;

  // Tokenize once per text; show the cached summary (if any) immediately.
  useEffect(() => {
    setFreq(null);
    setFlags(null);
    setOpenList(null);
    let cached: VideoCoverageSummary | null = null;
    if (resolvedContentId) {
      try {
        const raw = sessionStorage.getItem(`txtCov:${lang}:${resolvedContentId}`);
        if (raw) cached = JSON.parse(raw);
      } catch { /* unreadable cache - recompute below */ }
    }
    setSummary(cached);
    if (!resolvedContentId) return;
    let cancelled = false;
    TOKENIZE[lang](inputText)
      .then((f) => { if (!cancelled) setFreq(f); })
      .catch(() => { /* tokenizer unreachable - keep the cached value */ });
    return () => { cancelled = true; };
  }, [resolvedContentId, lang, inputText]);

  // Recompute coverage when tokens or word statuses change (same auth /
  // anonymous split as VideoCoverageChip).
  useEffect(() => {
    if (!freq || freq.totalTokens === 0 || !resolvedContentId) return;
    let cancelled = false;
    (async () => {
      let authToken = '';
      try { authToken = pickBestToken(await fetchTokensCached()); } catch { /* anonymous */ }
      const kwLang = API_LANG[lang];
      let kw: KnownWords | null = null;
      if (authToken) {
        try { kw = await getKnownWords(authToken, kwLang); } catch { return; }
      } else {
        // Anonymous: shared local fallback (parser statuses + quick_vocab flips).
        kw = localKnownWords(kwLang);
        if (!kw) return; // nothing to measure against
      }
      if (cancelled || !kw) return;
      const next = summarizeVideoCoverage(freq, kw);
      setSummary(next);
      try {
        sessionStorage.setItem(`txtCov:${lang}:${resolvedContentId}`, JSON.stringify(next));
      } catch { /* storage full/blocked - chip still renders */ }
    })();
    return () => { cancelled = true; };
  }, [freq, lang, activeStatuses, resolvedContentId]);

  // Leech/due flags + one "reading" encounter batch per text per session.
  // The guard key is byte-identical to the Articles Library producer's
  // ("encSent:custom:<digest>"), so whichever surface sends first sets it and
  // the other skips - never a double count.
  useEffect(() => {
    if (!freq || freq.totalTokens === 0 || !resolvedContentId) return;
    let cancelled = false;
    const byCount = [...freq.words].sort((a, b) => b[1] - a[1]);
    (async () => {
      const f = await fetchLexemeFlags(byCount.map(([w]) => w), lang);
      if (cancelled) return;
      setFlags(f);
      if (isTranscript) return;
      const guard = `encSent:${resolvedContentId}`;
      // Claimed before the await: the phone and desktop layouts both mount
      // this line, and only one of them may send.
      try {
        if (sessionStorage.getItem(guard)) return;
        sessionStorage.setItem(guard, 'pending');
      } catch { return; }
      const sent = await sendLexemeEncounters({
        source: 'reading',
        contentId: resolvedContentId,
        contentTitle: resolvedTitle,
        words: freq.words,
        lang: API_LANG[lang],
      });
      try {
        if (sent) sessionStorage.setItem(guard, '1');
        else sessionStorage.removeItem(guard);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [freq, lang, resolvedContentId, resolvedTitle, isTranscript]);

  // §3.A grammar over the committed text - mirrors the video effect (Japanese).
  useEffect(() => {
    setGrammarTitles(null);
    if (lang !== 'ja' || !inputText.trim()) return;
    let cancelled = false;
    (async () => {
      const status = await fetchGrammarStatus('ja');
      if (cancelled || !status) return; // anonymous - hidden
      const studying = studyingGrammarTitles(status);
      if (studying.size === 0) return;
      try {
        const res = await fetch('/e-api/v1/grammar-patterns', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: inputText, maxResults: 100 }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const detected: string[] = (data?.patterns ?? []).map((p: { title: string }) => p.title);
        const hits = detected.filter((t) => studying.has(t));
        if (!cancelled && hits.length > 0) setGrammarTitles(hits);
      } catch { /* detection service unreachable - stays hidden */ }
    })();
    return () => { cancelled = true; };
  }, [lang, inputText]);

  if (!summary && !flags && !grammarTitles) return null;
  // §5a blend, 'reading' content type - same math as video mode. One quiet
  // meta line (level dot + muted text), like the player's title row.
  const grammarCount = grammarTitles?.length ?? 0;
  const blendedPct = summary ? Math.round(blendComprehensibility(summary.pct, grammarCount, 'reading')) : 0;
  const levelDot = !summary ? ''
    : blendedPct >= 95 ? 'bg-green-500 dark:bg-[#a3be8c]'
    : blendedPct >= 85 ? 'bg-blue-500 dark:bg-[#88c0d0]'
    : blendedPct >= 70 ? 'bg-yellow-400 dark:bg-[#ebcb8b]'
    : 'bg-orange-400 dark:bg-[#d08770]';
  const quiet = 'text-[#6b7280] dark:text-[#81a1c1] font-normal hover:bg-gray-100 dark:hover:bg-[#434c5e] hover:text-gray-800 dark:hover:text-[#d8dee9]';
  const metaBtn = 'flex-shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md text-xs tabular-nums transition-colors text-[#6b7280] dark:text-[#81a1c1] hover:bg-gray-100 dark:hover:bg-[#434c5e] hover:text-gray-800 dark:hover:text-[#d8dee9]';
  const sep = <span aria-hidden="true" className="text-gray-300 dark:text-[#4c566a]">·</span>;
  const dot = <span aria-hidden="true" className={`mr-1.5 inline-block w-1.5 h-1.5 rounded-full ${levelDot}`} />;
  const warming = summary && (summary.seenPct ?? 0) >= 1 ? ` (+${summary.seenPct}% warming up)` : '';
  const toggle = (which: 'leech' | 'due' | 'grammar') => setOpenList(openList === which ? null : which);
  return (
    <span className="relative inline-flex flex-wrap items-center gap-1">
      {summary && (
        <CoverageChipWithGap
          chipTint={quiet}
          leading={dot}
          title={(grammarCount > 0
            ? `${summary.pct}% vocab · ${grammarCount} grammar point${grammarCount !== 1 ? 's' : ''} above you`
            : `Share of this text's ${LANG_NAME[lang]} words you already know`) + warming}
          label={`${blendedPct}% known · ${summary.newWords} new`}
          words={freq ? freq.words : []}
          totalTokens={freq?.totalTokens ?? 0}
          contentLabel="this text"
          contentId={resolvedContentId}
          contentType="reading"
          contentTitle={resolvedTitle || undefined}
          pct={summary.pct}
          seenPct={summary.seenPct}
          lang={lang}
        />
      )}
      {flags && flags.due.length > 0 && (
        <>
          {sep}
          <button type="button" onClick={() => toggle('due')} aria-expanded={openList === 'due'} className={metaBtn}>
            {flags.due.length} due
          </button>
        </>
      )}
      {flags && flags.leeches.length > 0 && (
        <>
          {sep}
          <button type="button" onClick={() => toggle('leech')} aria-expanded={openList === 'leech'} className={metaBtn}>
            {flags.leeches.length} leech{flags.leeches.length !== 1 ? 'es' : ''}
          </button>
        </>
      )}
      {grammarTitles && grammarTitles.length > 0 && (
        <>
          {sep}
          <button type="button" onClick={() => toggle('grammar')} aria-expanded={openList === 'grammar'} className={metaBtn}>
            {grammarTitles.length} grammar point{grammarTitles.length !== 1 ? 's' : ''}
          </button>
        </>
      )}
      {openList && (
        <span className="absolute right-0 top-full mt-1 z-40 w-72 max-w-[80vw] px-3 py-2 rounded-md whitespace-normal text-left text-xs bg-white dark:bg-[#3b4252] shadow-lg ring-1 ring-gray-200 dark:ring-[#4c566a] text-gray-600 dark:text-[#d8dee9]">
          {openList === 'grammar' ? (
            <span className="flex flex-wrap gap-x-3 gap-y-1">
              {(grammarTitles ?? []).slice(0, 20).map((t) => (
                <a
                  key={t}
                  href={`/japanese/grammarpoint/${encodeURIComponent(t.replace(/\//g, '-'))}`}
                  className="inline-flex items-center gap-1.5 hover:text-indigo-700 dark:hover:text-[#88c0d0] transition-colors"
                >
                  <GrammarStateDot title={t} lang="ja" />
                  <span lang="ja">{t}</span>
                </a>
              ))}
            </span>
          ) : flags && (
            <>
              <span className="text-gray-400 dark:text-[#81a1c1]">
                {openList === 'due' ? 'Due for review in this text: ' : 'Words that keep slipping: '}
              </span>
              <span lang={WORDS_LANG_TAG[lang]}>{(openList === 'due' ? flags.due : flags.leeches).slice(0, 20).join('、')}</span>
              {openList === 'due' && (
                <a href={DECK_HREF[lang]} className="ml-2 text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">Review →</a>
              )}
            </>
          )}
        </span>
      )}
    </span>
  );
}

/**
 * What the page shows before its client code runs - server-rendered, so it is
 * the first paint. A full screen tall in both forms: the "About" section the
 * layout renders after the page starts below the fold instead of at the top
 * of the screen, where every loading stage then pushed it further down.
 *
 * A link straight to a video (`?type=youtube&url=`) gets the player's
 * skeleton; the server cannot see the query string of this static page, so
 * both forms are in the HTML and `html.parser-boot` (set before first paint
 * by the theme script in the root layout) picks one - see globals.css.
 */
function ParserBootFallback() {
  return (
    <div className="text-parser-page min-h-screen bg-gray-50 dark:bg-nord0">
      <div className="parser-boot-text flex items-center justify-center min-h-screen">
        <span className="text-gray-500 dark:text-nord4/70">Loading...</span>
      </div>
      <div className="parser-boot-video">
        <PlayerSkeleton />
      </div>
    </div>
  );
}

const HomePage = () => (
  <Suspense fallback={<ParserBootFallback />}>
    <HomeComponent />
  </Suspense>
);

export default dynamic(() => Promise.resolve(HomePage), { ssr: false, loading: () => <ParserBootFallback /> });

function HomeComponent() {
  const router = useRouter();
  // Local word state removed; rely on store selection instead

  // Initialize reading statistics hook
  const { trackWordLookup } = useReadingStatistics();

  const [activeTabIndex, setActiveTabIndex] = useState(0);

  const { user } = useUser();
  const userId = user?.sub || "";
  // The URL opens straight on a video: every loading stage before the player
  // shows the player's skeleton, not a "Loading…" line.
  const [bootVideo] = useState(() => isVideoDeepLink(window.location.search));

  // URL-param-driven initialization (video setup, subtitle fetch, library text, etc.)
  useParserUrlParams(setActiveTabIndex);

  // §2.5 follow-up: capture the custom-text handoff during the first render -
  // useParserUrlParams consumes and *removes* sessionStorage.readerText in a
  // post-render effect, so a lazy initializer is the one safe read point.
  // Null when the page wasn't reached via the Articles Library (direct paste,
  // reload) and tolerant of old payloads that carry no contentId.
  const [readerHandoff] = useState<ReaderHandoff | null>(() => {
    try {
      const raw = sessionStorage.getItem('readerText');
      if (!raw) return null;
      const p = JSON.parse(raw);
      return {
        text: typeof p?.text === 'string' ? p.text : undefined,
        title: typeof p?.title === 'string' ? p.title : undefined,
        contentId: typeof p?.contentId === 'string' ? p.contentId : undefined,
      };
    } catch {
      return null; // unreadable payload - chips fall back to the local digest
    }
  });

  // Wire to parser store for UI state
  const viewMode = useParserStore(s => s.viewMode);
  const setViewMode = useParserStore(s => s.setViewMode);
  const showWordModal = useParserStore(s => s.showWordModal);
  const closeWordPanel = useParserStore(s => s.closeWordPanel);
  const resetWordPanel = useParserStore(s => s.resetWordPanel);
  // Sidebar/modal only ever shows with an actual selection; keeps the content
  // margin in lockstep with what WordAnalysisSidebar actually renders.
  const hasWordSelection = useParserStore(s => Boolean(s.clickedWordDetails));
  const showShortcutsHelp = useParserStore(s => s.showShortcutsHelp);
  const setShowShortcutsHelp = useParserStore(s => s.setShowShortcutsHelp);
  const setActiveToolId = useParserStore(s => s.setActiveTool);
  const setStoreUserId = useParserStore(s => s.setUserId);
  const selectWord = useParserStore(s => s.selectWord);
  const bumpRevision = useParserStore(s => s.bumpRevision);
  // Media (YouTube) store wiring
  const finalInputUrl = useParserStore(s => s.finalInputUrl);
  const setInputUrl = useParserStore(s => s.setYouTubeUrl);
  const setFinalInputUrl = useParserStore(s => s.setFinalInputUrl);

  // Info modal states
  const showDisclaimer = useParserStore(s => s.showDisclaimer);
  const showSubtitleInfo = useParserStore(s => s.showSubtitleInfo);
  const showExamples = useParserStore(s => s.showExamples);
  const setShowDisclaimer = useParserStore(s => s.setShowDisclaimer);
  const setShowSubtitleInfo = useParserStore(s => s.setShowSubtitleInfo);
  const setShowExamples = useParserStore(s => s.setShowExamples);
  
  // Zen Mode
  const zenMode = useParserStore(s => s.zenMode);
  const setZenMode = useParserStore(s => s.setZenMode);
  
  // Parse and error state
  const isParsing = useParserStore(s => s.isParsing);
  const parseError = useParserStore(s => s.parseError);
  const setParseError = useParserStore(s => s.setParseError);
  
  // Word details display preference: 'modal' or 'sidebar'
  const wordDetailsDisplay = useParserStore(s => s.wordDetailsDisplay);
  const setWordDetailsDisplay = useParserStore(s => s.setWordDetailsDisplay);

  // Sidebar pinned state
  const isSidebarPinned = useParserStore(s => s.isSidebarPinned);
  const wordCardInColumn = useParserStore(s => s.wordCardInColumn);
  const toggleSidebarPin = useParserStore(s => s.toggleSidebarPin);

  // Font size state - small, medium, large, xlarge
  const fontSize = useParserStore(s => s.fontSize);
  const setFontSize = useParserStore(s => s.setFontSize);

  // Dark theme toggle
  const darkMode = useParserStore(s => s.darkMode);

  // Sync user id to store
  useEffect(() => {
    if (userId) setStoreUserId(userId);
  }, [userId, setStoreUserId]);

  // The parser store is a module singleton: a word selected on a previous
  // visit (or on the EPUB reader) keeps showWordModal=true across client-side
  // navigation, so the sidebar/modal would pop open over the video before any
  // click. Always arrive with the word panel closed.
  useEffect(() => {
    resetWordPanel();
  }, [resetWordPanel]);

  // URL params initialization (video time, streak tracking, subtitle fetch, etc.)
  // is now handled by useParserUrlParams hook above.

  // Font size controls
  const increaseFontSize = useCallback(() => {
    const prev = fontSize;
    const next = prev === 'small' ? 'medium' : prev === 'medium' ? 'large' : 'xlarge';
    setFontSize(next);
  }, [fontSize, setFontSize]);

  const decreaseFontSize = useCallback(() => {
    const prev = fontSize;
    const next = prev === 'xlarge' ? 'large' : prev === 'large' ? 'medium' : 'small';
    setFontSize(next);
  }, [fontSize, setFontSize]);

  const resetFontSize = useCallback(() => {
    useParserStore.setState({ fontSize: 'medium' });
  }, []);

  // Handle recent word click - reconstruct word details
  const handleRecentWordClick = useCallback((word: string, dictionary: string, furigana: string) => {
    // Reconstruct the word details and select it in the store (no sentence context)
    const wordDetails = { original: word, dictionary, furigana, status: 'unknown' } as any;
    selectWord(wordDetails, [] as any);
    trackWordLookup(word);
  }, [selectWord, trackWordLookup]);

  const inputText = useParserStore(s => s.inputText);
  const draftInputText = useParserStore(s => s.draftInputText);
  const setDraftInputText = useParserStore(s => s.setDraftInputText);
  const commitDraftInput = useParserStore(s => s.commitDraftInput);
  const toolsUseDraft = useParserStore(s => s.toolsUseDraft);
  const setToolsUseDraft = useParserStore(s => s.setToolsUseDraft);

  // --- functions --- //

  // for input mode button component
  const inputMode = useParserStore(s => s.inputMode);
  const setInputMode = useParserStore(s => s.setInputMode);
  const handleModeChange = (event: any) => setInputMode(event.target.value as 'book' | 'lyrics');

  const handleInputChange = (e: any) => setDraftInputText(e.target.value);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    commitDraftInput();
    bumpRevision();
  };

  // --- form and youtube player logic --- //
  // Local Japanese subtitle sink for YouTubeComponent's onSubtitleUpdate callback;
  // the store drives the primary value, so the local value itself is unused.
  const [, setCurrentJapaneseSubtitle] = useState<string>("");

  // Store subtitles (server-backed)
  const storePlainSubs = useParserStore(s => s.subtitlesPlainTextByLang);
  const targetLanguage = useParserStore(s => s.targetLanguage);

  // Library text loading + lang param handling now in useParserUrlParams hook

  const handleSubtitleUpdate = (
    japaneseSubtitle: string,
    _englishSubtitle: string,
    _customSubtitle: string
  ) => {
    // Only keep a local Japanese fallback; store drives the primary value
    setCurrentJapaneseSubtitle(japaneseSubtitle);
  };

  // Keyboard shortcuts configuration
  const keyboardShortcuts: KeyboardShortcut[] = useMemo(() => [
    {
      key: '1',
      ctrl: true,
  action: () => setActiveToolId('furigana'),
      description: 'Toggle Furigana tool',
    },
    {
      key: '2',
      ctrl: true,
  action: () => setActiveToolId('translate'),
      description: 'Toggle Translation tool',
    },
    {
      key: '3',
      ctrl: true,
  action: () => setActiveToolId('summary'),
      description: 'Toggle Summary tool',
    },
    {
      key: 'b',
      ctrl: true,
  action: () => setWordDetailsDisplay(wordDetailsDisplay === 'modal' ? 'sidebar' : 'modal'),
      description: 'Toggle Modal/Sidebar view',
    },
    {
      key: '?',
      action: () => setShowShortcutsHelp(true),
      description: 'Show keyboard shortcuts',
    },
    {
      key: 'Escape',
      action: () => {
        if (showShortcutsHelp) setShowShortcutsHelp(false);
        if (showWordModal) closeWordPanel();
      },
      description: 'Close modal or help',
    },
  ], [setActiveToolId, wordDetailsDisplay, setWordDetailsDisplay, setShowShortcutsHelp, showShortcutsHelp, showWordModal, closeWordPanel]);

  // Initialize keyboard shortcuts
  useKeyboardShortcuts({
    shortcuts: keyboardShortcuts,
    enabled: true,
  });

  // Subtitle fetch + input text population now in useParserUrlParams hook

  // Compute display values with store-first
  const displayJapaneseSubtitlesPlainText = storePlainSubs.ja || "";

  // Font size CSS class (pre-computed once instead of repeated ternaries in JSX)
  const fsClass = FONT_SIZE_CLASS[fontSize] || 'fs-medium';

  // Video vocabulary analysis hook
  const { data: vocabAnalysisData, isLoading: isAnalyzing, analyze: analyzeVocabulary } = useVideoVocabAnalysis();

  // Manual vocabulary analysis trigger (for dev purposes)
  const handleManualVocabAnalysis = useCallback(() => {
    if (displayJapaneseSubtitlesPlainText) {
      console.log('[VideoVocabAnalysis] Manual analysis triggered, subtitle length:', displayJapaneseSubtitlesPlainText.length);
      analyzeVocabulary(displayJapaneseSubtitlesPlainText);
    } else {
      console.warn('[VideoVocabAnalysis] Cannot analyze:', {
        hasSubtitles: !!displayJapaneseSubtitlesPlainText,
        loggedIn: true
      });
    }
  }, [displayJapaneseSubtitlesPlainText, analyzeVocabulary]);

  // MOBILE DETECTION - portrait phones AND phones held sideways (a landscape
  // phone is wider than md, which used to hand it the desktop layout).
  const { isPhone: isMobile, isTablet } = usePhoneLayout();

  // Phone watch view: once a video is loaded, the tab row, flags, help icons
  // and URL form collapse into the player's title row + video menu. "Change
  // video" reopens the URL form inline; loading a new video closes it again.
  const compactVideo = isMobile && activeTabIndex === 1 && !!finalInputUrl;
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  useEffect(() => { setShowUrlEditor(false); }, [finalInputUrl]);

  // Phone watch view = the video at the very top of the screen, from the
  // first frame: no app bar above it (its links live in the video menu), so
  // nothing has to slide away when playback starts. `html.parser-phone-player`
  // hides the bar (globals.css); the theme script sets it before first paint
  // on a video link, and this keeps it true to what is on screen - the URL's
  // video until the store has it.
  const videoIntent = compactVideo || (isMobile && bootVideo && !finalInputUrl);
  const phonePlayer = videoIntent;
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('parser-boot');
    root.classList.toggle('parser-phone-player', phonePlayer);
    return () => root.classList.remove('parser-phone-player');
  }, [phonePlayer]);
  // ----------------------------------- JSX HTML ------------------------------------ //



  // --------------------- ultra small screens -------------------------- //
  // --------------------- ultra small screens -------------------------- //
  // --------------------- ultra small screens -------------------------- //

  if (isMobile) {
    // Render a simplified mobile version with dummy data
    return (
      <div className={`text-parser-page min-h-screen ${compactVideo ? 'pb-[calc(5rem+env(safe-area-inset-bottom))]' : 'p-2'} ${darkMode ? 'dark dark:bg-nord0' : 'bg-gray-50'}`}>
        {/* <h1 className="text-xl font-bold">Mobile Version</h1>
        <p>This is a simplified mobile layout with limited functionality.</p> */}

        {/* <h1 className="text-3xl font-bold mr-5">Japanese Immersion</h1>
        <br />

        <Disclaimer />

        <TextFormattingOptions
          inputMode={inputMode}
          handleModeChange={handleModeChange}
        /> */}

        <>
        <Tabs activeTabIndex={activeTabIndex} onTabChange={setActiveTabIndex} hideHeader={compactVideo}>
          <Tab label="Text Reader">
            <>
            {/* Text input card for Mobile */}
            <div className="bg-white dark:bg-nord1 rounded-lg shadow-sm border border-gray-200 dark:border-nord3 p-3 mt-2 mb-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-nord4">Text Analysis</h2>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <FontSizeControl fontSize={fontSize} onDecrease={decreaseFontSize} onIncrease={increaseFontSize} onReset={resetFontSize} />
                  {/* §2.5 follow-up: video-mode chip ensemble for the loaded text */}
                  <CustomTextCoverageChip handoff={readerHandoff} />
                </div>
              </div>

              <form onSubmit={handleSubmit}>
                <textarea
                  value={draftInputText}
                  onChange={handleInputChange}
                  className="w-full h-40 p-3 mb-2 rounded-md resize-y text-gray-900 dark:text-nord4 bg-white dark:bg-nord0 placeholder-gray-400 dark:placeholder-nord4/60 border border-gray-200 dark:border-nord2 focus:outline-none focus:ring-2 focus:ring-[#88c0d0] focus:border-[#88c0d0]"
                  placeholder={`Paste ${LANG_NAME[targetLanguage]} text here for analysis...`}
                />
                <button
                  type="submit"
                  disabled={!draftInputText.trim()}
                  className="w-full bg-[#5e81ac] text-white px-4 py-2.5 rounded-md font-medium hover:bg-[#81a1c1] disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                >
                  Analyze Text
                </button>
              </form>
            </div>

            {/* Japanese Text Parser - Japanese only */}
            {targetLanguage === 'ja' && (
              <div className={`text-parser-container ${fsClass}`}>
                <JapaneseTextParser inputText={inputText} inputMode={inputMode} />
              </div>
            )}

            {/* Japanese-specific tabs */}
            {targetLanguage === 'ja' && (
              <div className="lg:fixed lg:top-1/2 lg:-translate-y-1/2 lg:overflow-y-auto">
                <Tabs>
                  <Tab label="Vocabulary">
                    <WordDetailsSidebar />
                  </Tab>

                  <Tab label="Flashcard">
                    <CreateReadingFlashcard />
                  </Tab>

                  <Tab label="Kanji">
                    <KanjiDisplay />
                  </Tab>
                  <Tab label="Radicals">
                    <RadicalInfo />
                  </Tab>
                  <Tab label="Grammar">
                    <GrammarExplanation />
                  </Tab>
                </Tabs>
              </div>
            )}
            </>
          </Tab>

            <Tab label="YouTube Immersion">
            {/* With a video open these sit under the player's title row
                (phoneNotices below): above the video they pushed it down
                whenever one arrived. */}
            {!compactVideo && (
            <div>
            </div>
            )}
            {!compactVideo && (
            <div className="flex items-center justify-end gap-1.5 mb-3">
              {!zenMode && finalInputUrl && <VideoCoverageChip />}
              {!zenMode && finalInputUrl && (
                <>
                  <button
                    onClick={() => setShowSubtitleInfo(true)}
                    className="inline-flex items-center gap-1 p-1.5 rounded-md text-gray-400 dark:text-nord4 hover:text-gray-600 dark:hover:text-nord6 hover:bg-gray-100 dark:hover:bg-nord2 transition-all"
                    title="How to get subtitles"
                  >
                    <QuestionMarkCircleIcon className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setShowExamples(true)}
                    className="inline-flex items-center gap-1 p-1.5 rounded-md text-gray-400 dark:text-nord4 hover:text-gray-600 dark:hover:text-nord6 hover:bg-gray-100 dark:hover:bg-nord2 transition-all"
                    title="Example videos"
                  >
                    <PlayCircleIcon className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
            )}

            {(!compactVideo || showUrlEditor) && (
              <div className={compactVideo ? 'px-3 pt-2 pb-1' : ''}>
                {compactVideo && (
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-medium text-gray-500 dark:text-[#81a1c1]">Change video</span>
                    <button
                      type="button"
                      onClick={() => setShowUrlEditor(false)}
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]"
                      aria-label="Cancel changing video"
                    >
                      <XMarkIcon className="h-4 w-4" />
                    </button>
                  </div>
                )}
                <YouTubeUrlInputForm autoFocus={compactVideo} hideCurrentPreview={compactVideo} />
              </div>
            )}

            {/* Empty player, signed in: resume + three videos at your level */}
            {!finalInputUrl && (
              <NextAtYourLevel lang={targetLanguage} layout="row" />
            )}

            {finalInputUrl && (
              <YouTubeComponent
                videoUrl={finalInputUrl}
                onSubtitleUpdate={handleSubtitleUpdate}
                vocabAnalysisData={vocabAnalysisData}
                isAnalyzing={isAnalyzing}
                onAnalyzeVocabulary={handleManualVocabAnalysis}
                phoneHeaderMeta={<VideoCoverageChip />}
                phoneNotices={zenMode ? null : (
                  <div className="px-3 empty:hidden">
                    <GapClosedBanner contentType="video" contentId={videoContentId(finalInputUrl)} className="mt-1 mb-2" />
                  </div>
                )}
                onChangeVideo={() => setShowUrlEditor(true)}
                onOpenTextReader={() => setActiveTabIndex(0)}
              />
            )}

            {/* Word taps open the bottom sheet (Dict / Mine / Grammar / Adv /
                Recent), the synced transcript lives inside the player, and
                full-video grammar is in Tools > Insights - so the old phone
                stack of duplicate tabs and plain-text dumps is gone. */}
            {!zenMode && (
              <SubtitleToolsSection collapsible={compactVideo}>
                <SubtitleUploader targetLanguage={targetLanguage} />
              </SubtitleToolsSection>
            )}
          </Tab>
        </Tabs>
        </>

        {/* Anonymous save-action nudge (free demo) */}

        {/* Word details bottom sheet - phone equivalent of the desktop modal/sidebar */}
        <WordBottomSheet
          isOpen={showWordModal}
          onClose={() => closeWordPanel()}
          onRecentWordClick={handleRecentWordClick}
          sentenceContext
          alwaysVisible
          answerFirst={activeTabIndex === 1}
        />

        {/* Info Modals for Mobile */}
        <InfoModal
          isOpen={showDisclaimer}
          onClose={() => setShowDisclaimer(false)}
          title="Disclaimer"
          icon={<InformationCircleIcon className="h-6 w-6" />}
        >
          <Disclaimer />
        </InfoModal>

        <InfoModal
          isOpen={showSubtitleInfo}
          onClose={() => setShowSubtitleInfo(false)}
          title="How to Get YouTube Subtitles"
          icon={<InformationCircleIcon className="h-6 w-6" />}
        >
          <SubtitleInfo />
        </InfoModal>

        <InfoModal
          isOpen={showExamples}
          onClose={() => setShowExamples(false)}
          title="Example Videos"
          icon={<PlayCircleIcon className="h-6 w-6" />}
        >
          <ExampleVideos />
        </InfoModal>
      </div>
    );
  }

  // --------------------- standard prod main page ---------------------------------//
  // --------------------- standard prod main page ---------------------------------//
  // --------------------- standard prod main page ---------------------------------//
  return (
    <>
    <div className={`text-parser-page min-h-screen ${darkMode ? 'dark dark:bg-nord0' : 'bg-gray-50'}`}>
      {/* Once a video is open its title row owns navigation (⋮: change
          video, text reader), so the portal header steps aside. */}
      {!(viewMode === 'video' && finalInputUrl) && (
      <AppHeader
        mode={viewMode}
        onModeChange={setViewMode}
        inputMode={inputMode}
        onInputModeChange={handleModeChange}
        wordDetailsDisplay={wordDetailsDisplay}
        onWordDetailsDisplayChange={setWordDetailsDisplay}
        onShowDisclaimer={() => setShowDisclaimer(true)}
        onShowSubtitleInfo={zenMode ? undefined : () => setShowSubtitleInfo(true)}
        onShowExamples={zenMode ? undefined : () => setShowExamples(true)}
        fontSize={fontSize}
        onIncreaseFontSize={increaseFontSize}
        onDecreaseFontSize={decreaseFontSize}
        onResetFontSize={resetFontSize}
        darkMode={darkMode}
        toolsUseDraft={toolsUseDraft}
        onToggleToolsUseDraft={(v: boolean) => setToolsUseDraft(v)}
        isParsing={isParsing}
        parseError={parseError}
        onRetryParse={() => {
          commitDraftInput();
          bumpRevision();
        }}
        onShowShortcuts={() => setShowShortcutsHelp(true)}
      />
      )}

      {/* Main Content Container - Adjusts margin when sidebar is open; wider in video mode for the side-by-side transcript.
          Video mode makes room only for a PINNED panel: an unpinned one sits over a
          backdrop, and squeezing the page behind it shrank the video by ~45% and
          re-wrapped the line under the learner's cursor on every word tap. */}
      <div className={`${viewMode === 'video' ? 'max-w-[96rem]' : 'max-w-7xl'} mx-auto px-4 sm:px-6 lg:px-8 py-6 transition-all duration-300 ${
        !zenMode && wordDetailsDisplay === 'sidebar' && showWordModal && hasWordSelection && (viewMode !== 'video' || (isSidebarPinned && !wordCardInColumn)) ? 'main-content-with-sidebar' : ''
      }`}>

        {/* Error Bar - Show parse errors and allow retry */}
        {parseError && (
          <ErrorBar
            message={parseError}
            type="error"
            onDismiss={() => setParseError(null)}
            onRetry={() => {
              // Re-commit current draft to trigger parse again
              commitDraftInput();
              bumpRevision();
            }}
          />
        )}

        {/* Getting Started Card - Only for logged-in users */}
        <GettingStartedCard
          onLoadExample={() => {
            if (viewMode === 'video') {
              // Load example YouTube video
              const exampleUrl = 'https://www.youtube.com/watch?v=r20IdWOSBFE';
              setInputUrl(exampleUrl);
              setFinalInputUrl(exampleUrl);
              router.push(`/text-parser?type=youtube&url=${encodeURIComponent(exampleUrl)}&lang=ja`, { scroll: false });
            } else {
              // Load example text
              setDraftInputText(INPUT_TEXT_EXAMPLE);
            }
          }}
          onShowHelp={() => setShowShortcutsHelp(true)}
        />

        {/* Conditional Content Based on Mode */}
        {viewMode === 'text' ? (
          // TEXT INPUT MODE - re-gated individually: the free-demo bypass only
          // covers the two demo videos, not the text parser.
          <>
          <div>
            <div className="bg-white dark:bg-nord1 rounded-lg shadow-sm border border-gray-200 dark:border-nord3 p-4 sm:p-6 mb-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-nord4">
                  {`Enter ${LANG_NAME[targetLanguage]} Text`}
                </h2>
              </div>
              <form onSubmit={handleSubmit}>
                <textarea
                  value={draftInputText}
                  onChange={handleInputChange}
                  className="text-input-area"
                  placeholder={`Paste ${LANG_NAME[targetLanguage]} text here for analysis...`}
                />
                <button
                  type="submit"
                  className="mt-3 bg-[#5e81ac] text-white px-6 py-2.5 rounded-lg font-medium hover:bg-[#81a1c1] transition-colors shadow-sm"
                >
                  Analyze Text
                </button>
              </form>
            </div>

            {/* Parsed Text Display */}
            <div className="bg-white dark:bg-nord1 rounded-lg shadow-sm border border-gray-200 dark:border-nord3 p-4 sm:p-6 mb-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-nord4">Analyzed Text</h2>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <FontSizeControl fontSize={fontSize} onDecrease={decreaseFontSize} onIncrease={increaseFontSize} onReset={resetFontSize} />
                  {/* §2.5 follow-up: video-mode chip ensemble for the loaded text */}
                  <CustomTextCoverageChip handoff={readerHandoff} />
                  <span
                    className={`inline-flex items-center px-2 py-1 rounded-md text-xs font-medium ${
                      ('bg-purple-100 dark:bg-[#b48ead]/30 text-purple-800 dark:text-[#eceff4]')
                    }`}
                    title="Powered by the MeCab engine"
                  >
                    Word-by-word analysis
                  </span>
                </div>
              </div>
              <div className={`text-parser-container ${fsClass}`}>
                <JapaneseTextParser inputText={inputText} inputMode={inputMode} />
              </div>
            </div>

            {/* Analysis Tools - Japanese only */}
            {targetLanguage === 'ja' && (
            <ToolBar
              tools={[
                {
                  id: 'furigana',
                  label: 'Furigana',
                  icon: <BookOpenIcon className="h-5 w-5" />,
                  component: <FuriganaConverterV2 japaneseSubtitle={toolsUseDraft ? draftInputText || inputText : inputText} />,
                },
                {
                  id: 'translate',
                  label: 'Translation',
                  icon: <LanguageIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptTranslateUrl}
                      task="translate"
                    />
                  ),
                },
                {
                  id: 'summary',
                  label: 'Summary (JA)',
                  icon: <ChartBarIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptSummaryUrl}
                      task="summarize"
                    />
                  ),
                },
                {
                  id: 'summary-en',
                  label: 'Summary (EN)',
                  icon: <Bars3BottomLeftIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptSummaryInEnglishUrl}
                      task="summarize"
                    />
                  ),
                },
                {
                  id: 'key-phrases',
                  label: 'Key Phrases',
                  icon: <SparklesIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptKeyPhrasesUrl}
                      task="analyzeKeyPhrases"
                    />
                  ),
                },
                {
                  id: 'sentiment',
                  label: 'Sentiment',
                  icon: <FaceSmileIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptSentimentUrl}
                      task="analyzeSentiment"
                    />
                  ),
                },
                {
                  id: 'idioms',
                  label: 'Idioms',
                  icon: <ChatBubbleBottomCenterTextIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptIdiomsUrl}
                      task="analyzeIdioms"
                    />
                  ),
                },
                {
                  id: 'difficulty',
                  label: 'Difficulty',
                  icon: <SignalIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptDifficultyLevelUrl}
                      task="analyzeDifficulty"
                    />
                  ),
                },
                {
                  id: 'vocab-list',
                  label: 'Vocab List',
                  icon: <ListBulletIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptVocabularyListUrl}
                      task="analyzeVocabulary"
                    />
                  ),
                },
                {
                  id: 'comprehension',
                  label: 'Comprehension',
                  icon: <QuestionMarkCircleIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptComprehensionQuestionsUrl}
                      task="analyzeComprehension"
                    />
                  ),
                },
                {
                  id: 'cultural-notes',
                  label: 'Culture',
                  icon: <GlobeAltIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptCulturalNotesUrl}
                      task="analyzeCulturalNotes"
                    />
                  ),
                },
                {
                  id: 'speaking-style',
                  label: 'Style',
                  icon: <MicrophoneIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptSpeakingStyleUrl}
                      task="analyzeSpeakingStyle"
                    />
                  ),
                },
                {
                  id: 'kuroshiro',
                  label: 'Kuroshiro',
                  icon: <DocumentTextIcon className="h-5 w-5" />,
                  component: <KuroShiroPropsConverter text={toolsUseDraft ? draftInputText || inputText : inputText} url={parserCfg.convertAllUrl} />,
                },
                {
                  id: 'sidebyside',
                  label: 'Side by Side',
                  icon: <DocumentDuplicateIcon className="h-5 w-5" />,
                  component: (
                    <UnifiedGptComponent
                      japaneseText={toolsUseDraft ? draftInputText || inputText : inputText}
                      url={parserCfg.gptTranslateSbSUrl}
                      task="translate"
                    />
                  ),
                },
              ]}
            />
            )}

          </div>
          </>
        ) : (
          // VIDEO MODE
          <div>
            {/* Empty state - no video loaded yet */}
            {!finalInputUrl ? (
              <div className="bg-white dark:bg-nord1 rounded-xl shadow-sm border border-gray-200 dark:border-nord3 px-6 py-8 mb-6 flex flex-col items-center gap-4 min-h-[36vh] justify-center">
                {zenMode ? (
                  // Zen mode with no video: show a minimal exit prompt
                  <div className="text-center">
                    <p className="text-sm text-gray-500 dark:text-nord4/60">No video loaded.</p>
                    <button
                      onClick={() => setZenMode(false)}
                      className="mt-2 text-xs text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
                    >
                      Exit Zen mode
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="text-center">
                      <h2 className="text-2xl font-semibold text-gray-800 dark:text-nord4">
                        {`Watch ${LANG_NAME[targetLanguage]}. Learn as you go.`}
                      </h2>
                      <p className="mt-2 text-sm text-gray-500 dark:text-nord4/60">
                        {`Paste any YouTube URL with ${LANG_NAME[targetLanguage]} subtitles`}
                      </p>
                    </div>
                    <div className="w-full max-w-xl">
                      <YouTubeUrlInputForm />
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-400 dark:text-nord4/40 flex-wrap justify-center">
                      <button onClick={() => setShowExamples(true)} className="flex items-center gap-1 hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors">
                        <PlayCircleIcon className="h-3.5 w-3.5" />
                        Example videos
                      </button>
                      <span>·</span>
                      <a href="/my-podcasts" className="flex items-center gap-1 hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors">
                        My Library
                      </a>
                    </div>
                    {/* The form stays the hero; below it one calm row */}
                    <NextAtYourLevel lang={targetLanguage} layout="row" />
                  </>
                )}
              </div>
            ) : (
              // No card around the player: the video, its line and the
              // transcript sit on the page itself - a stage, not a dashboard
              // tile (the card's border, shadow and padding framed a frame).
              <div className="mb-6">
                {/* Title row, coverage chip, Change video / My library / text
                    reader live in the player's title row + ⋮ menu (same as phones) */}
                <YouTubeComponent
                  videoUrl={finalInputUrl}
                  onSubtitleUpdate={handleSubtitleUpdate}
                  vocabAnalysisData={vocabAnalysisData}
                  isAnalyzing={isAnalyzing}
                  onAnalyzeVocabulary={handleManualVocabAnalysis}
                  phoneHeaderMeta={<VideoCoverageChip />}
                  onChangeVideo={() => setFinalInputUrl('')}
                  onOpenTextReader={() => setViewMode('text')}
                />
              </div>
            )}

            {/* The transcript panel is the one transcript: lines open into
                tappable words (same card + mining as the player line), which
                replaced the separate "All Subtitles" dump and the hover-only
                "Sentence Breakdown" list. */}
          </div>
        )}

        {/* Word Analysis - Conditional Modal or Sidebar. Tablets watching a
            video get the phone's bottom sheet: a 480px side panel covered the
            whole video and line on a 768px screen. */}
        {!zenMode && viewMode === 'video' && isTablet ? (
          <WordBottomSheet
            isOpen={showWordModal}
            onClose={() => closeWordPanel()}
            onRecentWordClick={handleRecentWordClick}
            sentenceContext
            alwaysVisible
            answerFirst
          />
        ) : !zenMode && viewMode === 'video' && wordCardInColumn ? (
          // The desktop player hosts the card in its right-hand column
          null
        ) : !zenMode && wordDetailsDisplay === 'modal' ? (
          <WordAnalysisModal
            isOpen={showWordModal}
            onClose={() => closeWordPanel()}
            // Now largely store-driven; keep optional callbacks
            onRecentWordClick={handleRecentWordClick}
          />
        ) : !zenMode ? (
          <WordAnalysisSidebar
            isOpen={showWordModal}
            onClose={() => closeWordPanel()}
            isPinned={isSidebarPinned}
            onTogglePin={toggleSidebarPin}
            onRecentWordClick={handleRecentWordClick}
          />
        ) : null}

        {/* Anonymous save-action nudge (free demo) */}

        {/* Keyboard Shortcuts Help Modal */}
        <ShortcutsHelpModal
          isOpen={showShortcutsHelp}
          onClose={() => setShowShortcutsHelp(false)}
          shortcuts={keyboardShortcuts}
        />

        {/* Subtitle Upload Section - Only show in Video mode for logged-in users.
            While a video plays it folds into one calm row, as on phones
            (the player's "Import .srt" opens it). */}
        {!zenMode && viewMode === 'video' && (
          <div className="max-w-[96rem] mx-auto px-4 sm:px-6 lg:px-8 mb-6">
            <SubtitleToolsSection collapsible={!!finalInputUrl}>
              <SubtitleUploader targetLanguage={targetLanguage} />
            </SubtitleToolsSection>
          </div>
        )}

        {/* Info Modals */}
        <InfoModal
          isOpen={showDisclaimer}
          onClose={() => setShowDisclaimer(false)}
          title="Disclaimer"
          icon={<InformationCircleIcon className="h-6 w-6" />}
        >
          <Disclaimer />
        </InfoModal>

        <InfoModal
          isOpen={showSubtitleInfo}
          onClose={() => setShowSubtitleInfo(false)}
          title="How to Get YouTube Subtitles"
          icon={<InformationCircleIcon className="h-6 w-6" />}
        >
          <SubtitleInfo />
        </InfoModal>

        <InfoModal
          isOpen={showExamples}
          onClose={() => setShowExamples(false)}
          title="Example Videos"
          icon={<PlayCircleIcon className="h-6 w-6" />}
        >
          <ExampleVideos />
        </InfoModal>
      </div>
    </div>
    </>
  );
}
