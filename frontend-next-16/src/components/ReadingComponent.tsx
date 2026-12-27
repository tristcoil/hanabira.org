"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import axios from "axios";
import parse from "html-react-parser";
import Link from "next/link";
import ComprehensionCheck from "@/components/ComprehensionCheck";
import { useRouter } from "next/navigation";

import TextWithTranslation from "@/components/TextWithTranslation";
import AudioPlayer from "@/components/AudioPlayer";
import IchiranModal from "@/components/IchiranModal";
import ReadingParagraph from "@/components/reading/ReadingParagraph";
import WordLookupPopover from "@/components/reading/WordLookupPopover";
import { useReadingProgress } from "@/hooks/useReadingProgress";
import { kanjiJlptLevel } from "@/data/kanjiJlptLevels";
import { jlptBadgeTintClass, jlptBadgeSolidClass, jlptLevelLabel } from "@/utils/jlptLevelStyles";
import {
  filterRubyHtml,
  type FuriganaMode,
  type SegToken,
} from "@/utils/readingSegmentation";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { getKnownKanji } from "@/features/coverage/knownKanji";
import { useTapReader, LOGIN_REQUIRED } from "@/features/reading/useTapReader";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { useGrammarStatus } from "@/features/knowledge/useGrammarStatus";
import WordStateDot from "@/components/knowledge/WordStateDot";
import KnownWordsCaption from "@/components/knowledge/KnownWordsCaption";
import { LEX_STATE_META, TIER_META } from "@/features/knowledge/stateStyles";
import type { LexState } from "@/features/knowledge/lexemeStates";
import { useStoryFit, bestFitStory } from "@/components/ReadingCards";
import { getStoryMeta } from "@/data/readingStories";
import {
  isJpContentToken,
  HIGHLIGHT_TINTS,
  DEFAULT_HIGHLIGHT_COLOR,
  type HighlightColor,
} from "@/features/coverage/tokenKnowledge";
import { useToast } from "@/components/ui/ToastProvider";

import {
  SpeakerWaveIcon,
  BookOpenIcon,
  LanguageIcon,
  AcademicCapIcon,
  Cog6ToothIcon,
  XMarkIcon,
  ArrowsPointingOutIcon,
  Bars3BottomLeftIcon,
  GlobeAltIcon,
  ArrowsPointingInIcon,
  ArrowTopRightOnSquareIcon,
  ArrowRightIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  CheckIcon,
} from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";

// Define the structure of the JSON data as TypeScript types
interface SentenceData {
  japanese: string;
  romanization: string;
  translation: string;
  audioPath: string;
  audioPathEn: string;
}

interface ReadingData {
  key: string;
  title: string;
  titleRomaji: string;
  titleJp: string;
  p_tag: string;
  s_tag: string;
  textAudio: string;
  textAudio_1: string;
  textAudioEn: string;
  textAudioEn_1: string;
  japaneseText: string[];
  romanizedText: string[];
  englishTranslation: string[];
  readingVocabulary: string[];
  readingVocabularyEn: string[];
  readingGrammar: string[];
  readingGrammarEn: string[];
  sentencePayload: SentenceData[];
}

export interface NextStoryInfo {
  key: string;
  title: string;
  titleJp: string;
  p_tag: string;
}

type ReadingComponentProps = {
  data: ReadingData;
  storyKey?: string;
  // Furigana ruby HTML keyed by paragraph index, precomputed server-side. When
  // present, the component renders it immediately and skips the runtime fetch.
  precomputedFurigana?: Record<number, string>;
  // Slimmed ichiran segmentation keyed by paragraph index (tap-to-lookup).
  precomputedSegmentation?: Record<number, SegToken[]>;
  // Grammar-point page links aligned with readingGrammar entries.
  grammarLinks?: (string | null)[];
  // The grammar-point titles those links resolve to (status words).
  grammarTitles?: (string | null)[];
  // Recommended follow-up story shown in the end-of-story card.
  nextStory?: NextStoryInfo | null;
};

type Tab = {
  name: string;
  key: string;
  icon: React.ReactNode;
};

// Reader preferences persisted across stories.
interface ReadingPrefs {
  furiganaMode: FuriganaMode;
  userLevel: number; // JLPT level the reader knows kanji up to (5…1)
  tapWords: boolean;
  // Soft tint on words the reader has never met (from their word knowledge).
  highlightNew: boolean;
  highlightColor: HighlightColor;
  // Traditional vertical Japanese (縦書き): columns flow right → left.
  vertical: boolean;
  fontSize: number;
  lineHeight: number;
}

const PREFS_KEY = "readingPrefs";

const DEFAULT_PREFS: ReadingPrefs = {
  furiganaMode: "all",
  userLevel: 5,
  tapWords: true,
  highlightNew: true,
  highlightColor: DEFAULT_HIGHLIGHT_COLOR,
  vertical: false,
  fontSize: 18,
  lineHeight: 2,
};

// Tabs on which scrolling means "reading the story" - progress is only
// measured here so that e.g. skimming the short vocabulary list can never
// mark a story as read.
const PROGRESS_TABS = new Set(["japaneseText", "combined", "sentencePayload"]);

// Furigana cache to avoid repeated API calls
const furiganaCache: Record<string, string> = {};

// "学生 (がくせい) - Gakusei - Student" → parts; null if the entry doesn't
// follow the standard format (rendered with the legacy fallback then).
const parseVocabEntry = (
  entry: string
): { word: string; reading: string; rest: string } | null => {
  const m = entry.match(/^(\S+)\s*[（(]([^)）]+)[)）]\s*-\s*(.+)$/);
  return m ? { word: m[1], reading: m[2], rest: m[3] } : null;
};

// The Grammar tab's muted status word for a matched point: "learning",
// "known", or "due" (in yellow) - nothing for a point with no card.
const grammarStatusWord = (p: { s: number; due: boolean } | undefined): { text: string; className: string } | null => {
  if (!p || p.s < 1) return null;
  if (p.due) return { text: "due", className: LEX_STATE_META[3].text };
  if (p.s >= 4) return { text: "known", className: "text-gray-500 dark:text-[#81a1c1]" };
  return { text: LEX_STATE_META[Math.min(5, p.s) as LexState].label.toLowerCase(), className: "text-gray-500 dark:text-[#81a1c1]" };
};

// Mounted only on the Grammar tab, so the grammar-status read happens when a
// learner looks (one shared request however many rows; none for guests).
function GrammarStatusWord({ title }: { title: string }) {
  const { get } = useGrammarStatus("ja");
  const word = grammarStatusWord(get(title));
  if (!word) return null;
  return <span className={`text-xs ${word.className}`}>{word.text}</span>;
}

// First sentence of the paragraph containing the word - context for mined cards.
const sentenceAround = (paragraph: string, word: string): string => {
  const sentences: string[] = paragraph.match(/[^。！？]+[。！？]?/g) ?? [];
  return sentences.find((s) => s.includes(word))?.trim() || paragraph;
};

const ReadingComponent: React.FC<ReadingComponentProps> = ({
  data,
  storyKey,
  precomputedFurigana,
  precomputedSegmentation,
  grammarLinks,
  grammarTitles,
  nextStory,
}) => {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("japaneseText");
  const [isEnglishSpeaker, setIsEnglishSpeaker] = useState(true);
  const [furiganaTexts, setFuriganaTexts] = useState<Record<number, string>>(
    precomputedFurigana ?? {}
  );
  const [loadingFurigana, setLoadingFurigana] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [prefs, setPrefs] = useState<ReadingPrefs>(DEFAULT_PREFS);
  const [isZenMode, setIsZenMode] = useState(false);
  const [readingProgress, setReadingProgress] = useState(0);

  const { furiganaMode, userLevel, tapWords, highlightNew, highlightColor, vertical, fontSize, lineHeight } = prefs;
  const showFurigana = furiganaMode !== "none";

  // The tap-reader kit: the user's live word knowledge (known/learning/seen
  // tiers, server when signed in, local marks otherwise, refreshed after any
  // status write in this or another tab) - powers new-word highlighting in
  // the running text and the status chip in the lookup card - plus the
  // lookup log, the Known / Add / Mine doors and the reading encounter batch
  // (words actually on screen, keyed by dictionary form).
  const contentDicts = useMemo(() => {
    const out: string[] = [];
    for (const toks of Object.values(precomputedSegmentation ?? {})) {
      for (const t of toks) if (isJpContentToken(t)) out.push(t.dict || t.text);
    }
    return out;
  }, [precomputedSegmentation]);
  const reader = useTapReader({
    lang: "ja",
    source: "reading",
    sTag: "reading",
    contentId: storyKey ? `reading:${storyKey}` : undefined,
    contentTitle: data.title,
    contentDicts,
  });

  // Personal known-kanji set for the "known" furigana mode (guru+ in
  // flashcard decks, drawing declarations). Empty while anonymous - the mode
  // then behaves like "all", so nothing is hidden by mistake.
  const [knownKanji, setKnownKanji] = useState<Set<string> | undefined>(undefined);
  useEffect(() => {
    if (furiganaMode !== "known" || knownKanji) return;
    let cancelled = false;
    (async () => {
      try {
        const token = pickBestToken(await fetchTokensCached());
        if (!token) return;
        const kk = await getKnownKanji(token);
        if (!cancelled) setKnownKanji(kk.known);
      } catch {
        /* f-api unreachable - readings stay visible */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [furiganaMode, knownKanji]);

  const updatePrefs = useCallback((patch: Partial<ReadingPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Load persisted preferences once.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) setPrefs({ ...DEFAULT_PREFS, ...JSON.parse(raw) });
    } catch {}
  }, []);

  // Scroll-based reading progress, synced to localStorage + the account (for
  // logged-in users) via useReadingProgress. In Zen mode the root element is
  // itself the scroll container (fixed + overflow-auto); otherwise the window
  // scrolls. Progress is always measured against the story text container.
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Scroll container of the vertical (縦書き) layout; progress is measured on
  // its horizontal scroll instead of the page scroll while it's active.
  const verticalScrollRef = useRef<HTMLDivElement>(null);
  const maxProgressRef = useRef(0);
  const tickingRef = useRef(false);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const verticalRef = useRef(vertical);
  verticalRef.current = vertical;

  const { progress: storedProgress, updateProgress } = useReadingProgress();
  const storedPct = storyKey ? storedProgress[storyKey] ?? 0 : 0;
  const isFinished = storedPct >= 100;

  // Up next: the unfinished story that best fits what the learner knows (the
  // shelf's "For me" ranking, signed in), else the catalog's next story.
  const storyFit = useStoryFit();
  const fitNext = useMemo(() => {
    const key = bestFitStory(storyFit, storedProgress, storyKey);
    const meta = key ? getStoryMeta(key) : undefined;
    return meta ? { key: meta.key, title: meta.title, titleJp: meta.titleJp, p_tag: meta.p_tag } : null;
  }, [storyFit, storedProgress, storyKey]);
  const upNext: NextStoryInfo | null = fitNext ?? nextStory ?? null;

  // Inline word lookup (Ichiran) + add-to-vocabulary
  const { showToast } = useToast();
  const [lookupSentence, setLookupSentence] = useState<string | null>(null);
  const [lookupToken, setLookupToken] = useState<SegToken | null>(null);
  // Sentence the tapped word came from - context attached to mined cards.
  const [lookupContext, setLookupContext] = useState<string>("");

  // Every door rejects on failure so the button stays retryable; signed out
  // it rejects with LOGIN_REQUIRED and the learner gets the login hint.
  const failToast = useCallback(
    (e: unknown, loginText: string, failMessage: string) => {
      if (e instanceof Error && e.message === LOGIN_REQUIRED) {
        showToast({ type: "info", message: "Not ready yet", description: loginText });
      } else {
        showToast({ type: "error", message: failMessage, description: "Please try again." });
      }
    },
    [showToast]
  );

  // Track a word as learning, by its dictionary form (the popover, the
  // Ichiran breakdown and the Vocabulary tab all land here).
  const handleAddWord = useCallback(
    async (word: { text: string; reading: string; kana: string }) => {
      try {
        await reader.actions.add({ text: word.text, kana: word.kana });
        showToast({
          type: "success",
          message: "Added to vocabulary",
          description: word.reading ? `${word.text} (${word.reading})` : word.text,
        });
      } catch (e) {
        failToast(e, "Please try again in a moment.", "Could not add word");
        throw e;
      }
    },
    [reader.actions, showToast, failToast]
  );

  const handleKnownWord = useCallback(
    async (token: SegToken) => {
      try {
        await reader.actions.markKnown(token);
      } catch (e) {
        failToast(e, "Please try again in a moment.", "Could not mark the word");
        throw e;
      }
    },
    [reader.actions, failToast]
  );

  // Mine a tapped word into the sentence-mining SRS deck (dictionary form +
  // its dictionary reading), with the sentence it appeared in and that
  // sentence's translation when the story has a matching sentencePayload
  // entry. Rejects on failure so the button retries.
  const handleMineWord = useCallback(
    async (token: SegToken) => {
      const word = token.dict || token.text;
      const sentence = lookupContext;
      const payloadSentence = data.sentencePayload?.find(
        (s) => s.japanese.trim() === sentence
      );
      try {
        await reader.actions.mine(token, sentence, payloadSentence?.translation, undefined, {
          sentenceRomaji: payloadSentence?.romanization,
          sentenceAudio: payloadSentence?.audioPath,
        });
        showToast({
          type: "success",
          message: `「${word}」 mined`,
          description: "Added to your mining flashcards (SRS).",
        });
      } catch (e) {
        failToast(e, "Please try again in a moment.", "Could not mine the word");
        throw e;
      }
    },
    [reader.actions, showToast, failToast, lookupContext, data.sentencePayload]
  );

  // The Vocabulary tab's words (Japanese list) and their live states - one
  // read of the shared knowledge union, no extra request.
  const vocabWords = useMemo(
    () =>
      (data.readingVocabulary ?? [])
        .map((entry) => parseVocabEntry(entry)?.word)
        .filter((w): w is string => !!w),
    [data.readingVocabulary]
  );
  const vocabStates = useLexemeStates(vocabWords, "ja");

  // Send text to immersion reader for sentence mining
  const sendToImmersionReader = useCallback(() => {
    if (!data) return;
    // Combine all Japanese text into one string
    const fullText = data.japaneseText?.join('\n\n') ||
      data.sentencePayload?.map(s => s.japanese).join('\n') || '';

    if (fullText) {
      sessionStorage.setItem('readerText', JSON.stringify({
        text: fullText,
        lang: 'ja',
        title: data.title
      }));
      router.push('/text-parser?type=custom_text&source=library&lang=ja');
    }
  }, [data, router]);

  // Measure how far the reader has scrolled through the story text and persist
  // the furthest point reached, so the reading list can show real progress and
  // mark stories complete. Progress only ever increases.
  const recordProgress = useCallback(() => {
    tickingRef.current = false;
    const el = contentRef.current;
    if (!el || !storyKey) return;
    // Only reading tabs count - the vocabulary/grammar lists are much shorter
    // than the story and would otherwise inflate progress.
    if (!PROGRESS_TABS.has(activeTabRef.current)) return;

    let pct: number;
    const vEl = verticalScrollRef.current;
    if (verticalRef.current && vEl && activeTabRef.current === "japaneseText") {
      // Vertical text scrolls horizontally, right → left. scrollLeft goes
      // negative in that direction (RTL-style), hence the abs().
      const scrollable = vEl.scrollWidth - vEl.clientWidth;
      pct = scrollable <= 0 ? 100 : (Math.abs(vEl.scrollLeft) / scrollable) * 100;
    } else {
      const rect = el.getBoundingClientRect();
      // How much of the content sits above the bottom of the viewport. Works in
      // Zen mode too: the root scroll container covers the whole viewport.
      const scrolled = window.innerHeight - rect.top;
      pct = rect.height <= 0 ? 0 : (scrolled / rect.height) * 100;
    }
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    setReadingProgress(pct);

    if (pct > maxProgressRef.current) {
      maxProgressRef.current = pct;
      updateProgress(storyKey, pct);
    }
  }, [storyKey, updateProgress]);

  // Throttle scroll handling to one update per animation frame.
  const handleScroll = useCallback(() => {
    if (!tickingRef.current) {
      tickingRef.current = true;
      requestAnimationFrame(recordProgress);
    }
  }, [recordProgress]);

  // Never downgrade completion recorded on another device.
  useEffect(() => {
    if (storedPct > maxProgressRef.current) {
      maxProgressRef.current = storedPct;
    }
  }, [storedPct]);

  useEffect(() => {
    if (!storyKey) return;

    // Initial measure covers short stories that fit on screen without scrolling.
    recordProgress();

    const el = rootRef.current;
    const vEl = verticalScrollRef.current;
    window.addEventListener("scroll", handleScroll, { passive: true });
    el?.addEventListener("scroll", handleScroll, { passive: true });
    vEl?.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      el?.removeEventListener("scroll", handleScroll);
      vEl?.removeEventListener("scroll", handleScroll);
    };
  }, [storyKey, isZenMode, activeTab, vertical, handleScroll, recordProgress]);

  // Vertical mode: translate mouse-wheel movement into column scrolling
  // (wheel down = advance leftward), releasing the wheel back to the page once
  // the columns are exhausted. Needs a native non-passive listener because
  // React's synthetic onWheel cannot preventDefault.
  useEffect(() => {
    const el = verticalScrollRef.current;
    if (!el || !vertical || activeTab !== "japaneseText") return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const scrollable = el.scrollWidth - el.clientWidth;
      const scrolledSoFar = Math.abs(el.scrollLeft);
      const forward = e.deltaY > 0;
      if (
        (forward && scrolledSoFar < scrollable - 1) ||
        (!forward && scrolledSoFar > 1)
      ) {
        e.preventDefault();
        el.scrollLeft -= e.deltaY;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [vertical, activeTab]);

  const markFinished = useCallback(() => {
    if (!storyKey) return;
    maxProgressRef.current = 100;
    updateProgress(storyKey, 100);
    // Learning-path visits (?path=<unitId>): the PathRibbon listens and
    // auto-completes the unit - finishing the story IS the completion.
    window.dispatchEvent(new CustomEvent("hanabira:path-step-done"));
  }, [storyKey, updateProgress]);

  // Scroll back to the furthest-read position (resume chip).
  const resumeReading = useCallback(() => {
    const el = contentRef.current;
    if (!el || storedPct <= 0) return;
    const vEl = verticalScrollRef.current;
    if (verticalRef.current && vEl) {
      // Vertical text: columns advance right → left (negative scrollLeft).
      const scrollable = vEl.scrollWidth - vEl.clientWidth;
      vEl.scrollTo({ left: -(storedPct / 100) * scrollable, behavior: "smooth" });
      return;
    }
    const rect = el.getBoundingClientRect();
    const absoluteTop = window.scrollY + rect.top;
    const target = absoluteTop + (storedPct / 100) * rect.height - window.innerHeight;
    window.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [storedPct]);

  // Fetch furigana for all Japanese text paragraphs
  const fetchFurigana = useCallback(async () => {
    if (!showFurigana || !data.japaneseText || data.japaneseText.length === 0) return;

    // Server-precomputed furigana covers every paragraph: nothing to fetch.
    if (
      precomputedFurigana &&
      data.japaneseText.every((_, i) => precomputedFurigana[i] !== undefined)
    ) {
      return;
    }

    setLoadingFurigana(true);
    const newFuriganaTexts: Record<number, string> = { ...precomputedFurigana };

    try {
      for (let i = 0; i < data.japaneseText.length; i++) {
        const text = data.japaneseText[i];

        // Already supplied by the server.
        if (newFuriganaTexts[i] !== undefined) {
          continue;
        }

        // Check cache first
        if (furiganaCache[text]) {
          newFuriganaTexts[i] = furiganaCache[text];
          continue;
        }

        try {
          const response = await axios.post(
            "/d-api/v1/convert/furigana",
            { text },
            { headers: { "Content-Type": "application/json" } }
          );
          const furiganaHtml = response.data?.furigana || text;
          furiganaCache[text] = furiganaHtml;
          newFuriganaTexts[i] = furiganaHtml;
        } catch (error) {
          console.error(`Error fetching furigana for paragraph ${i}:`, error);
          newFuriganaTexts[i] = text;
        }
      }
      setFuriganaTexts(newFuriganaTexts);
    } finally {
      setLoadingFurigana(false);
    }
  }, [showFurigana, data.japaneseText, precomputedFurigana]);

  useEffect(() => {
    if (showFurigana && (activeTab === "japaneseText" || activeTab === "combined")) {
      fetchFurigana();
    }
  }, [showFurigana, activeTab, fetchFurigana]);

  const tabs: Tab[] = [
    { name: "Japanese", key: "japaneseText", icon: <LanguageIcon className="h-4 w-4" /> },
    { name: "Romanized", key: "romanizedText", icon: <Bars3BottomLeftIcon className="h-4 w-4" /> },
    { name: "English", key: "englishTranslation", icon: <GlobeAltIcon className="h-4 w-4" /> },
    { name: "Combined", key: "combined", icon: <ArrowsPointingOutIcon className="h-4 w-4" /> },
    { name: "Vocabulary", key: "readingVocabulary", icon: <BookOpenIcon className="h-4 w-4" /> },
    { name: "Grammar", key: "readingGrammar", icon: <AcademicCapIcon className="h-4 w-4" /> },
    { name: "Sentences", key: "sentencePayload", icon: <SpeakerWaveIcon className="h-4 w-4" /> },
  ];

  const playWordAudio = (word: string) => {
    const audio = new Audio(`/d-api/v1/audio/v_${encodeURIComponent(word)}.mp3`);
    audio.play().catch(() => {
      showToast({
        type: "info",
        message: "No audio available",
        description: `Audio for ${word} is not available yet.`,
      });
    });
  };

  const containerClass = isZenMode
    ? "fixed inset-0 z-50 bg-white dark:bg-[#2e3440] overflow-auto p-6"
    : "bg-white dark:bg-[#3b4252] p-6 rounded-xl shadow-lg border border-gray-200 dark:border-[#4c566a] space-y-6";

  const showEndCard = PROGRESS_TABS.has(activeTab) && storyKey;

  return (
    <div ref={rootRef} className={containerClass}>
      {/* Reading progress bar (sticks to the top of the reading panel) */}
      {storyKey && (
        <div className="sticky top-0 z-20 -mx-6 -mt-6 mb-2 h-1 bg-gray-100 dark:bg-[#2e3440] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#88c0d0] to-[#5e81ac] transition-all duration-150 ease-out"
            style={{ width: `${readingProgress}%` }}
          />
        </div>
      )}

      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            {data.p_tag && (
              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${jlptBadgeTintClass(data.p_tag)}`}>
                <AcademicCapIcon className="h-3.5 w-3.5 mr-1" />
                {jlptLevelLabel(data.p_tag)}
              </span>
            )}
            {isFinished && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-50 dark:bg-[#a3be8c]/30 text-green-700 dark:text-[#a3be8c]">
                <CheckCircleIcon className="h-3.5 w-3.5" />
                Completed
              </span>
            )}
            {!isFinished && storedPct > 5 && storedPct < 95 && (
              <button
                onClick={resumeReading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[#88c0d0]/10 text-[#5e81ac] dark:text-[#88c0d0] hover:bg-[#88c0d0]/20 transition-colors"
                title="Scroll to where you left off"
              >
                <ArrowRightIcon className="h-3 w-3" />
                Resume at {storedPct}%
              </button>
            )}
          </div>
          {/* h2: the story page's hero already carries the title as its h1 */}
          <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-[#eceff4] mb-1">
            {data.title}
          </h2>
          <p className="text-lg text-gray-600 dark:text-[#d8dee9]">{data.titleRomaji}</p>
          <p
            className="text-xl text-[#5e81ac] dark:text-[#88c0d0] font-medium"
            style={{ fontFamily: "Noto Serif JP, serif" }}
          >
            {data.titleJp}
          </p>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Send to Immersion Reader */}
          <button
            onClick={sendToImmersionReader}
            className="inline-flex items-center px-3 py-2 text-sm font-medium rounded-lg bg-[#a3be8c] hover:bg-[#8fbf70] text-white transition-colors"
            title="Open in Immersion Reader for sentence mining"
          >
            <ArrowTopRightOnSquareIcon className="h-4 w-4 mr-1.5" />
            <span className="hidden sm:inline">Immersion Reader</span>
            <span className="sm:hidden">Parse</span>
          </button>

          {/* Vertical text (縦書き) toggle */}
          <button
            onClick={() => updatePrefs({ vertical: !vertical })}
            className={`inline-flex items-center px-3 py-2 text-sm font-medium rounded-lg border transition-colors ${
              vertical
                ? "border-[#88c0d0] bg-[#88c0d0]/10 text-[#5e81ac] dark:text-[#88c0d0]"
                : "border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
            }`}
            title={vertical ? "Switch to horizontal text (横書き)" : "Switch to vertical text (縦書き)"}
            aria-pressed={vertical}
          >
            <span style={{ fontFamily: "Noto Serif JP, serif" }}>
              {vertical ? "横" : "縦"}
            </span>
            <span className="hidden sm:inline ml-1.5">
              {vertical ? "Horizontal" : "Vertical"}
            </span>
          </button>

          {/* Zen Mode Toggle */}
          <button
            onClick={() => setIsZenMode(!isZenMode)}
            className="inline-flex items-center px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
            title={isZenMode ? "Exit Zen Mode" : "Enter Zen Mode"}
          >
            {isZenMode ? (
              <ArrowsPointingInIcon className="h-4 w-4 mr-1.5" />
            ) : (
              <ArrowsPointingOutIcon className="h-4 w-4 mr-1.5" />
            )}
            <span className="hidden sm:inline">{isZenMode ? "Exit" : "Zen"}</span>
          </button>

          {/* Language Toggle */}
          <button
            onClick={() => setIsEnglishSpeaker(!isEnglishSpeaker)}
            className="inline-flex items-center px-3 py-2 text-sm font-medium rounded-lg bg-[#5e81ac] hover:bg-[#81a1c1] text-white transition-colors"
          >
            <LanguageIcon className="h-4 w-4 mr-1.5" />
            {isEnglishSpeaker ? "日本語 UI" : "English UI"}
          </button>

          {/* Settings Button */}
          <button
            onClick={() => setShowSettings(!showSettings)}
            className={`inline-flex items-center px-3 py-2 text-sm font-medium rounded-lg border transition-colors ${
              showSettings
                ? "border-[#88c0d0] bg-[#88c0d0]/10 text-[#5e81ac] dark:text-[#88c0d0]"
                : "border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
            }`}
            aria-label="Reading settings"
          >
            <Cog6ToothIcon className="h-4 w-4" />
          </button>

          {isZenMode && (
            <button
              onClick={() => setIsZenMode(false)}
              className="inline-flex items-center px-3 py-2 text-sm font-medium rounded-lg bg-red-500 hover:bg-red-600 dark:bg-[#bf616a] dark:hover:bg-[#bf616a]/80 text-white transition-colors"
            >
              <XMarkIcon className="h-4 w-4 mr-1.5" />
              Close
            </button>
          )}
        </div>
      </div>

      {/* Settings Panel */}
      {showSettings && (
        <div className="bg-gray-50 dark:bg-[#2e3440] rounded-lg p-4 border border-gray-200 dark:border-[#4c566a] space-y-4">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">Reading Settings</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Furigana Mode */}
            <div className="space-y-1">
              <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Furigana</span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "all", label: "All" },
                    { key: "above-level", label: "Above my level" },
                    { key: "known", label: "Hide my known kanji" },
                    { key: "none", label: "None" },
                  ] as { key: FuriganaMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.key}
                    onClick={() => updatePrefs({ furiganaMode: opt.key })}
                    className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors ${
                      furiganaMode === opt.key
                        ? "bg-[#5e81ac] text-white"
                        : "bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {furiganaMode === "above-level" && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs text-gray-500 dark:text-[#81a1c1]">
                    I know kanji up to
                  </span>
                  <select
                    value={userLevel}
                    onChange={(e) => updatePrefs({ userLevel: Number(e.target.value) })}
                    aria-label="Kanji knowledge level"
                    className="px-2 py-1 rounded-md border text-xs bg-white dark:bg-[#2e3440] border-gray-300 dark:border-[#4c566a] text-gray-900 dark:text-[#eceff4] focus:border-blue-500 dark:focus:border-[#88c0d0]"
                  >
                    {[5, 4, 3, 2, 1].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        JLPT N{lvl}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {furiganaMode === "known" && (
                <p className="text-xs text-gray-500 dark:text-[#81a1c1] pt-1">
                  {knownKanji && knownKanji.size > 0
                    ? `Hiding readings for the ${knownKanji.size} kanji you know (flashcards, drawing).`
                    : "Study kanji to hide readings you already know."}
                </p>
              )}
            </div>

            {/* Tap-to-lookup toggle */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Tap words for definitions</span>
                <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                  Tap any word in the story for its meaning and audio
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={tapWords}
                  onChange={() => updatePrefs({ tapWords: !tapWords })}
                />
                <div className="w-11 h-6 bg-gray-200 dark:bg-[#4c566a] peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#88c0d0]/40 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#5e81ac]"></div>
              </label>
            </div>

            {/* New-word highlight toggle + color */}
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Highlight new words</span>
                  <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                    Words you haven&apos;t studied yet get a soft tint
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={highlightNew}
                    onChange={() => updatePrefs({ highlightNew: !highlightNew })}
                  />
                  <div className="w-11 h-6 bg-gray-200 dark:bg-[#4c566a] peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-[#88c0d0]/40 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#5e81ac]"></div>
                </label>
              </div>
              {highlightNew && (
                <div className="flex items-center gap-1.5">
                  {(Object.keys(HIGHLIGHT_TINTS) as HighlightColor[]).map((color) => (
                    <button
                      key={color}
                      onClick={() => updatePrefs({ highlightColor: color })}
                      aria-label={HIGHLIGHT_TINTS[color].label}
                      title={HIGHLIGHT_TINTS[color].label}
                      aria-pressed={highlightColor === color}
                      className={`w-7 h-7 rounded-md text-sm flex items-center justify-center text-gray-700 dark:text-[#d8dee9] ring-1 transition-all ${HIGHLIGHT_TINTS[color].className} ${
                        highlightColor === color
                          ? "ring-2 ring-[#5e81ac] dark:ring-[#88c0d0]"
                          : "ring-gray-300 dark:ring-[#4c566a] hover:ring-[#88c0d0]"
                      }`}
                    >
                      あ
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Font Size */}
            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-gray-700 dark:text-[#d8dee9]">Font Size</span>
                <span className="text-gray-500 dark:text-[#81a1c1]">{fontSize}px</span>
              </div>
              <input
                type="range"
                min="14"
                max="28"
                value={fontSize}
                onChange={(e) => updatePrefs({ fontSize: parseInt(e.target.value) })}
                className="w-full h-2 bg-gray-200 dark:bg-[#4c566a] rounded-lg appearance-none cursor-pointer accent-[#5e81ac]"
              />
            </div>

            {/* Line Height */}
            <div className="space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-gray-700 dark:text-[#d8dee9]">Line Height</span>
                <span className="text-gray-500 dark:text-[#81a1c1]">{lineHeight.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min="1.5"
                max="3"
                step="0.1"
                value={lineHeight}
                onChange={(e) => updatePrefs({ lineHeight: parseFloat(e.target.value) })}
                className="w-full h-2 bg-gray-200 dark:bg-[#4c566a] rounded-lg appearance-none cursor-pointer accent-[#5e81ac]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Audio Player Section */}
      <div className="bg-gray-50 dark:bg-[#2e3440] p-4 rounded-lg border border-gray-200 dark:border-[#4c566a]">
        <div className="flex items-center gap-2 mb-2">
          <SpeakerWaveIcon className="h-5 w-5 text-[#5e81ac] dark:text-[#88c0d0]" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
            {isEnglishSpeaker ? "Listen to the Full Story (Japanese)" : "Listen to the Full Story (English)"}
          </h2>
          {loadingFurigana && (
            <span className="text-xs text-[#88c0d0] animate-pulse">Loading furigana...</span>
          )}
        </div>
        <AudioPlayer src={isEnglishSpeaker ? data.textAudio : data.textAudioEn} />
      </div>

      {/* Tabs Navigation */}
      <div className="flex flex-wrap gap-2 p-3 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-200 dark:border-[#4c566a]">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg transition-all ${
              activeTab === tab.key
                ? "bg-[#5e81ac] text-white shadow-md"
                : "bg-white dark:bg-[#3b4252] text-gray-700 dark:text-[#d8dee9] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0] hover:text-[#5e81ac] dark:hover:text-[#88c0d0]"
            }`}
            onClick={() => setActiveTab(tab.key)}
            aria-label={tab.name}
            title={tab.name}
          >
            {tab.icon}
            <span className="hidden sm:inline">{tab.name}</span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div
        ref={contentRef}
        className="mt-4 p-4 bg-white dark:bg-[#3b4252] rounded-lg border border-gray-200 dark:border-[#4c566a]"
        style={{ fontSize: `${fontSize}px`, lineHeight: lineHeight }}
      >
        {/* Japanese Text with Furigana + tap-to-lookup. Vertical mode renders
            traditional 縦書き: columns flow top-to-bottom, right-to-left, and
            the container scrolls horizontally (ruby furigana works natively). */}
        {activeTab === "japaneseText" && (
          <div
            ref={verticalScrollRef}
            className={
              vertical
                ? "overflow-x-auto overscroll-x-contain h-[60vh] min-h-[20rem] pb-2"
                : "space-y-6"
            }
            style={vertical ? { writingMode: "vertical-rl" } : undefined}
          >
            {(data.japaneseText ?? []).map((text, index) => (
              <div
                key={index}
                className="group/para"
                style={vertical && index > 0 ? { marginBlockStart: "2.5rem" } : undefined}
              >
                <ReadingParagraph
                  text={text}
                  furiganaHtml={showFurigana ? furiganaTexts[index] : undefined}
                  tokens={precomputedSegmentation?.[index]}
                  furiganaMode={furiganaMode}
                  userLevel={userLevel}
                  knownKanji={knownKanji}
                  tapWords={tapWords}
                  onWordTap={(t) => {
                    setLookupContext(sentenceAround(text, t.text));
                    setLookupToken(t);
                  }}
                  isNewWord={highlightNew && reader.knowledge ? reader.isNewWord : undefined}
                  newWordClass={HIGHLIGHT_TINTS[highlightColor]?.className}
                  className="text-gray-800 dark:text-[#eceff4]"
                  style={{ fontFamily: "Noto Serif JP, serif" }}
                />
                {/* Hidden in vertical mode: rotated Latin UI text reads wrong
                    inside the columns; tap-to-lookup still covers word lookups. */}
                {!vertical && (
                  <button
                    type="button"
                    onClick={() => setLookupSentence(text)}
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors"
                    title="Look up the words in this paragraph"
                  >
                    <MagnifyingGlassIcon className="h-3.5 w-3.5" />
                    Analyze words
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Romanized Text */}
        {activeTab === "romanizedText" && (
          <div className="space-y-6">
            {(data.romanizedText ?? []).map((text, index) => (
              <p key={index} className="text-gray-800 dark:text-[#d8dee9]">
                {text}
              </p>
            ))}
          </div>
        )}

        {/* English Translation */}
        {activeTab === "englishTranslation" && (
          <div className="space-y-6">
            {(data.englishTranslation ?? []).map((text, index) => (
              <p key={index} className="text-gray-800 dark:text-[#d8dee9]">
                {text}
              </p>
            ))}
          </div>
        )}

        {/* Combined View */}
        {activeTab === "combined" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="p-4 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-200 dark:border-[#4c566a]">
              <h3 className="text-lg font-semibold text-[#5e81ac] dark:text-[#88c0d0] mb-4 flex items-center gap-2">
                <LanguageIcon className="h-5 w-5" />
                Japanese
              </h3>
              {data.japaneseText.map((paragraph, index) => (
                <p
                  key={index}
                  className="mb-4 text-gray-800 dark:text-[#eceff4]"
                  style={{ fontFamily: "Noto Serif JP, serif" }}
                >
                  {showFurigana && furiganaTexts[index]
                    ? parse(
                        filterRubyHtml(
                          furiganaTexts[index],
                          furiganaMode,
                          userLevel,
                          kanjiJlptLevel,
                          knownKanji
                        )
                      )
                    : paragraph}
                </p>
              ))}
            </div>
            <div className="p-4 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-200 dark:border-[#4c566a]">
              <h3 className="text-lg font-semibold text-[#5e81ac] dark:text-[#88c0d0] mb-4 flex items-center gap-2">
                <BookOpenIcon className="h-5 w-5" />
                Romanized
              </h3>
              {data.romanizedText.map((paragraph, index) => (
                <p key={index} className="mb-4 text-gray-800 dark:text-[#d8dee9]">
                  {paragraph}
                </p>
              ))}
            </div>
            <div className="p-4 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-200 dark:border-[#4c566a]">
              <h3 className="text-lg font-semibold text-[#5e81ac] dark:text-[#88c0d0] mb-4 flex items-center gap-2">
                <LanguageIcon className="h-5 w-5" />
                English
              </h3>
              {data.englishTranslation.map((paragraph, index) => (
                <p key={index} className="mb-4 text-gray-800 dark:text-[#d8dee9]">
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        )}

        {/* Vocabulary */}
        {activeTab === "readingVocabulary" && (
          <>
          {isEnglishSpeaker && (
            <div className="h-4 mb-2 -mt-1 flex justify-end">
              <KnownWordsCaption words={vocabWords} lang="ja" />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(isEnglishSpeaker ? data.readingVocabulary : data.readingVocabularyEn)?.map(
              (entry, index) => {
                const parsed = parseVocabEntry(entry);
                if (!parsed) {
                  // Legacy fallback for entries not matching the standard format.
                  const [firstWord, ...rest] = entry.split(" ");
                  return (
                    <div
                      key={index}
                      className="p-3 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0] transition-colors"
                    >
                      <span
                        className="text-xl text-[#5e81ac] dark:text-[#88c0d0] block mb-1"
                        style={{ fontFamily: "Noto Serif JP, serif" }}
                      >
                        {firstWord}
                      </span>
                      <span className="text-sm text-gray-600 dark:text-[#d8dee9]">
                        {rest.join(" ")}
                      </span>
                    </div>
                  );
                }
                // The Japanese list ("学生 (がくせい) - …") gets audio and
                // save-to-vocabulary; the English-first list is display-only.
                const japaneseWord = isEnglishSpeaker ? parsed.word : parsed.reading;
                const state = isEnglishSpeaker ? vocabStates.get(parsed.word) : undefined;
                const tracked = state?.tier === "learning" || state?.tier === "known";
                return (
                  <div
                    key={index}
                    className="p-3 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {isEnglishSpeaker && (
                          <WordStateDot word={parsed.word} lang="ja" state={state} dossier className="mr-1.5 align-middle" />
                        )}
                        <span
                          className="text-xl text-[#5e81ac] dark:text-[#88c0d0]"
                          style={{ fontFamily: "Noto Serif JP, serif" }}
                        >
                          {parsed.word}
                        </span>
                        <span className="ml-2 text-sm text-gray-500 dark:text-[#81a1c1]">
                          {parsed.reading}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          onClick={() => playWordAudio(japaneseWord)}
                          aria-label={`Play audio for ${japaneseWord}`}
                          className="p-1.5 rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
                        >
                          <SpeakerWaveIcon className="h-4 w-4" />
                        </button>
                        {isEnglishSpeaker && tracked && state && (
                          <span
                            className={`p-1.5 ${TIER_META[state.tier].text}`}
                            title="Already tracked"
                            aria-label={`${parsed.word}: already tracked`}
                          >
                            <CheckIcon className="h-4 w-4" />
                          </span>
                        )}
                        {isEnglishSpeaker && !tracked && (
                          <button
                            onClick={() =>
                              handleAddWord({
                                text: parsed.word,
                                reading: parsed.reading,
                                kana: parsed.reading,
                              }).catch(() => {})
                            }
                            aria-label={`Add ${parsed.word} to vocabulary`}
                            title="Add to vocabulary"
                            className="p-1.5 rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
                          >
                            <PlusIcon className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <span className="block mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                      {parsed.rest}
                    </span>
                  </div>
                );
              }
            )}
          </div>
          </>
        )}

        {/* Grammar */}
        {activeTab === "readingGrammar" && (
          <div className="space-y-4">
            {(isEnglishSpeaker ? data.readingGrammar : data.readingGrammarEn)?.map(
              (rule, index) => {
                const [firstWord, ...rest] = rule.split(" ");
                // Links are computed against the Japanese grammar list only.
                const href = isEnglishSpeaker ? grammarLinks?.[index] : null;
                const grammarTitle = href ? grammarTitles?.[index] : null;
                return (
                  <div
                    key={index}
                    className="p-4 bg-gray-50 dark:bg-[#2e3440] rounded-lg border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0] transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className="text-xl text-[#5e81ac] dark:text-[#88c0d0] block mb-2"
                        style={{ fontFamily: "Noto Serif JP, serif" }}
                      >
                        {firstWord}
                      </span>
                      {href && (
                        <span className="flex-shrink-0 inline-flex items-center gap-2">
                          {grammarTitle && <GrammarStatusWord title={grammarTitle} />}
                          <Link
                            href={href}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#5e81ac] dark:text-[#88c0d0] hover:underline"
                          >
                            Study this grammar
                            <ArrowRightIcon className="h-3 w-3" />
                          </Link>
                        </span>
                      )}
                    </div>
                    <span className="text-gray-600 dark:text-[#d8dee9]">
                      {rest.join(" ")}
                    </span>
                  </div>
                );
              }
            )}
          </div>
        )}

        {/* Sentences with Audio */}
        {activeTab === "sentencePayload" && (
          <TextWithTranslation
            sentences={data.sentencePayload}
            isEnglishSpeaker={isEnglishSpeaker}
            furiganaMode={furiganaMode}
            userLevel={userLevel}
            knownKanji={knownKanji}
            fontSize={fontSize}
            lineHeight={lineHeight}
            onAnalyze={setLookupSentence}
          />
        )}
      </div>

      {/* Comprehension check: 3 authored questions; a clean pass finishes
          the story. */}
      {showEndCard && (
        <ComprehensionCheck storyKey={data.key} onPassed={markFinished} />
      )}

      {/* End-of-story card: completion + next-story recommendation */}
      {showEndCard && (
        <div className="mt-6 p-5 bg-gray-50 dark:bg-[#2e3440] rounded-xl border border-gray-200 dark:border-[#4c566a]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            {isFinished ? (
              <div className="flex items-center gap-2 text-green-700 dark:text-[#a3be8c]">
                <CheckCircleIcon className="h-6 w-6" />
                <span className="text-sm font-semibold">
                  Story completed - great work!
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-600 dark:text-[#d8dee9]">
                  Finished reading?
                </span>
                <button
                  onClick={markFinished}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg bg-[#5e81ac] hover:bg-[#81a1c1] text-white transition-colors"
                >
                  <CheckIcon className="h-4 w-4" />
                  Mark as finished
                </button>
              </div>
            )}

            {!upNext && (
              <Link
                href="/japanese/reading"
                className="group flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0] transition-colors text-sm text-gray-700 dark:text-[#d8dee9]"
              >
                All stories
                <ArrowRightIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1] group-hover:text-[#5e81ac] dark:group-hover:text-[#88c0d0] group-hover:translate-x-0.5 transition-all" />
              </Link>
            )}
            {upNext && (
              <Link
                href={`/japanese/reading/${upNext.key}`}
                className="group flex items-center gap-3 px-4 py-2.5 rounded-lg bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] hover:border-[#88c0d0] transition-colors"
              >
                <div className="min-w-0">
                  <span className="block text-xs text-gray-500 dark:text-[#81a1c1]">
                    Up next
                  </span>
                  <span className="block text-sm font-medium text-gray-900 dark:text-[#eceff4] truncate">
                    {upNext.title}
                    <span
                      className="ml-2 text-[#5e81ac] dark:text-[#88c0d0]"
                      style={{ fontFamily: "Noto Serif JP, serif" }}
                    >
                      {upNext.titleJp}
                    </span>
                  </span>
                </div>
                <span
                  className={`flex-shrink-0 inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${jlptBadgeSolidClass(upNext.p_tag)}`}
                >
                  {jlptLevelLabel(upNext.p_tag)}
                </span>
                <ArrowRightIcon className="h-4 w-4 flex-shrink-0 text-gray-400 dark:text-[#81a1c1] group-hover:text-[#5e81ac] dark:group-hover:text-[#88c0d0] group-hover:translate-x-0.5 transition-all" />
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Inline word lookup + add-to-vocabulary */}
      <IchiranModal
        isOpen={!!lookupSentence}
        sentence={lookupSentence ?? ""}
        onClose={() => setLookupSentence(null)}
        onAddWord={handleAddWord}
      />

      {/* Tap-to-lookup dictionary card */}
      <WordLookupPopover
        token={lookupToken}
        onClose={() => setLookupToken(null)}
        onAddWord={handleAddWord}
        onMine={handleMineWord}
        onKnown={handleKnownWord}
        onOpen={reader.onWordOpen}
        lang="ja"
        knowledge={reader.chipFor(lookupToken)}
        leech={reader.isLeech(lookupToken)}
        highlightColor={highlightColor}
      />
    </div>
  );
};

export default ReadingComponent;
