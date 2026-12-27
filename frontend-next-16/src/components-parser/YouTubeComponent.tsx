"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReactPlayer, { ReactPlayerProps } from "react-player";
import { FaBackward, FaForward, FaPause, FaPlay, FaStepBackward, FaStepForward, FaRedoAlt } from "react-icons/fa";
import { FiLayout } from "react-icons/fi";
import { ChartBarIcon, PresentationChartLineIcon, XMarkIcon, LanguageIcon, SparklesIcon, EyeSlashIcon, BoltIcon, ArrowUpTrayIcon, AdjustmentsHorizontalIcon, ArrowsPointingInIcon, ArrowsPointingOutIcon, Squares2X2Icon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import IchiranModal from "@/components/IchiranModal";
import { Transition } from "@headlessui/react";
import he from "he";
import { useUser } from "@/lib/localUser";
import { getTokens, makeAuthenticatedRequest } from "@/utils/api";

import { useParserStore, type SubtitleTrackId } from "@/features/parser/store";
import { useToast } from "@/components/ui/ToastProvider";
import { BookmarkIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";
import { useVideoProgress } from "@/features/parser/useVideoProgress";
import { useQuickActions } from "@/features/parser/useQuickActions";
import { useKeyboardShortcuts } from "@/features/parser/useKeyboardShortcuts";
import { extractYouTubeVideoId } from "@/lib/youtube-utils";
import { openSubtitleTools } from "@/features/parser/subtitleTools";
import { usePhoneLayout } from "@/features/parser/usePhoneLayout";
import { withKinsoku } from "@/features/parser/kinsoku";
import LineGrammar from "@/components-parser/LineGrammar";
import { prefetchLineGrammar } from "@/features/parser/lineGrammar";
import { prefetchLines, parseMecabLine } from "@/features/parser/lineParseCache";
import { noteLine } from "@/features/knowledge/watchedLineEncounters";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import type { StudyLang } from "@/lib/studyLang";
import { SubtitleWord, SubtitleLineFrame, useFirstTapHint, useWordStatusMenu, WordStatusMenu } from "@/components-parser/SubtitleWord";
import { SubtitleLineProvider, useLineTap, useWordLookupRecorder, type SubtitleLineInfo } from "@/features/parser/subtitleLine";
import PhoneVideoHeader from "@/components-parser/phone/PhoneVideoHeader";
import PhoneVideoMenu, { VideoMenuPopover } from "@/components-parser/phone/PhoneVideoMenu";
import SessionEndCard from "@/components-parser/SessionEndCard";
import PhoneSettingsSheet, { type PhoneEnMode, type PhoneWordsMode } from "@/components-parser/phone/PhoneSettingsSheet";
import { PlayerSettingsPopover, SettingsBadge, type PlayerSettingsProps } from "@/components-parser/PlayerSettings";
import PhoneTranscript from "@/components-parser/phone/PhoneTranscript";
import PhoneLineTools, { PhoneLineSheet } from "@/components-parser/phone/PhoneLineTools";
import SubtitleLoadingNote from "@/components-parser/SubtitleLoadingNote";
import {
  phoneStageRem as stageRemFor,
  deskCaptionRem as deskCaptionRemFor,
  deskEnPx as deskEnPxFor,
  deskLineRem as deskLineRemFor,
  desktopVideoMaxWidth,
  savedCaptionRows,
} from "@/features/parser/phoneStage";
import { useLineGestures } from "@/components-parser/phone/useLineGestures";
import ToolsDrawer from "@/components-parser/ToolsDrawer";
import PlayerSeekBar from "@/components-parser/PlayerSeekBar";
import GptToolsList from "@/components-parser/GptToolsList";
import FuriganaConverterV2 from "@/components-parser/FuriganaConverterV2";
import SubtitleDisplay from "@/components-parser/SubtitleDisplay";
import TranscriptPanel from "@/components-parser/TranscriptPanel";
import WordAnalysisSidebar from "@/components-parser/WordAnalysisSidebar";
import { createPlayhead, PlayheadView } from "@/features/parser/playhead";
import ComprehensionScore from "@/components-parser/ComprehensionScore";
import VideoComprehensionSummary from "@/components-parser/VideoComprehensionSummary";
// Using relative path instead of alias to fix module resolution warning
import JLPTLevelBreakdown from "./JLPTLevelBreakdown";
import VideoJLPTSummary from "@/components-parser/VideoJLPTSummary";
import FullVideoJLPTAnalysis from "@/components-parser/FullVideoJLPTAnalysis";
import VideoGrammarDetection from "@/components-parser/VideoGrammarDetection";
import WordCloudVisualization from "@/components-parser/WordCloudVisualization";
import WordHeatmapVisualization from "@/components-parser/WordHeatmapVisualization";
import JapaneseTextParser from "@/components-parser/JapaneseTextParser";
import IchiranCurrentSubtitle from "@/components-parser/IchiranCurrentSubtitle";
import type { SubLang } from "@/features/parser/types";
import LearningStatusFlow from "@/components-parser/LearningStatusFlow";
import ProgressDashboard from "@/components-parser/ProgressDashboard";
import KeyboardHelpPanel from "@/components-parser/KeyboardHelpPanel";
import { getLineHighlight } from "@/features/parser/jp-color-schemes";
import { resolveLineStatus, useWordKnowledge } from "@/features/parser/wordKnowledge";
import ReactMarkdown from "react-markdown";

/* Current-line subtitle state. `text` only ever holds real subtitle content
 * ('' between cues / before playback); loading/ready/empty messaging is
 * derived from `status` at render time (SubtitleStatusNote) and never stored
 * as text - storing sentinel strings caused them to be saved as sentences and
 * POSTed to the furigana API. Fetch errors render via the error banner, so no
 * separate 'error' status is needed here (the track stays 'empty'). */
type SubtitleLineStatus = 'loading' | 'ready' | 'playing' | 'empty';
type SubtitleLine = { text: string; status: SubtitleLineStatus };

const JP_WORD_RE = /[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]/;

/** The keys one watched subtitle line contributes to encounters, repeats
 *  included - the same keys the word statuses use (the dictionary form).
 *  Read from the
 *  shared per-line parse caches the tap engines already fill, so whichever
 *  engine draws the line, the words are counted once, here. */
const WATCHED_LINE_KEYS: Record<StudyLang, (text: string) => Promise<string[]>> = {
  ja: async (text) => {
    const parsed = await parseMecabLine(text, 'lyrics');
    const out: string[] = [];
    for (const t of (parsed ?? []).flat() as { original?: string; dictionary?: string }[]) {
      const key = t?.dictionary && t.dictionary !== '*' ? t.dictionary : t?.original;
      if (key && JP_WORD_RE.test(key)) out.push(key);
    }
    return out;
  },
};

const SubtitleStatusNote: React.FC<{ status: SubtitleLineStatus; lang: SubLang }> = ({ status, lang }) => {
  if (status === 'playing') return null;
  if (status === 'loading') return <SubtitleLoadingNote />;
  const msg =
    status === 'ready' ? 'Subtitles ready - press play'
    : lang === 'en'
      ? 'No English track. Use AI Translate or import an .srt file.'
      : 'No subtitles found. Try another source or import an .srt file.';
  return (
    <p className="text-center text-sm italic text-gray-400 dark:text-nord4/60 py-2">{msg}</p>
  );
};

// Listening credit (audit §3.C): minutes of active playback before the daily
// track-activity listening credit fires.
const LISTENING_CREDIT_MIN = 5;

/** Local calendar day (YYYY-MM-DD) - same format as the reading-credit guard
 *  keys (manga-reader localDay / epub statDate); listening uses its own key. */
function localDay(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

type YouTubeComponentProps = {
  videoUrl: string;
  onSubtitleUpdate: (
    japaneseSubtitle: string,
    englishSubtitle: string,
    customSubtitle: string
  ) => void;
  // Vocab analysis props
  vocabAnalysisData?: {
    totalWords: number;
    statusData: {
      unknown: number;
      seen: number;
      known: number;
    };
    jlptData: {
      n5: number;
      n4: number;
      n3: number;
      n2: number;
      n1: number;
      others: number;
    };
    flows: Array<{
      from: 'Unknown' | 'Seen' | 'Known';
      to: 'N5' | 'N4' | 'N3' | 'N2' | 'N1' | 'Others';
      value: number;
    }>;
  } | null;
  isAnalyzing?: boolean;
  onAnalyzeVocabulary?: () => void;
  tabRightControl?: React.ReactNode;
  /** Phone title row: knowledge chips for this video (coverage %, due words). */
  phoneHeaderMeta?: React.ReactNode;
  /** Phone: page-level notices (free demo, gap closed) shown under the title
      row - above the player they pushed the video down when they arrived. */
  phoneNotices?: React.ReactNode;
  /** Phone video menu actions owned by the page (URL form, tab switch). */
  onChangeVideo?: () => void;
  onOpenTextReader?: () => void;
};

const VIDEO_POSITIONS_KEY = 'ytPositions';
function readVideoPositions(): Record<string, { p: number; d: number; at: number }> {
  try {
    const v = JSON.parse(localStorage.getItem(VIDEO_POSITIONS_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

const YouTubeComponent: React.FC<YouTubeComponentProps> = ({ 
  videoUrl, 
  onSubtitleUpdate,
  vocabAnalysisData,
  isAnalyzing = false,
  onAnalyzeVocabulary,
  tabRightControl,
  phoneHeaderMeta,
  phoneNotices,
  onChangeVideo,
  onOpenTextReader,
}) => {
  const playerRef = useRef<ReactPlayer>(null);
  
  const { user } = useUser();
  const [tokens, setTokens] = useState({ idToken: "", accessToken: "" });

  const subtitlesTimedByLang = useParserStore((s) => s.subtitlesTimedByLang);
  const pushCurrentJa = useParserStore((s) => s.setCurrentJapaneseSubtitle);
  const targetLanguage = useParserStore((s) => s.targetLanguage);
  const { showToast } = useToast();
  // What the learner knows - the same source every word engine colors from
  const wordKnowledge = useWordKnowledge(targetLanguage);
  const showFurigana = useParserStore((s) => s.showFurigana);
  const setShowFurigana = useParserStore((s) => s.setShowFurigana);
  const subtitlesPlainTextByLang = useParserStore((s) => s.subtitlesPlainTextByLang);
  const darkMode = useParserStore((s) => s.darkMode);
  const pauseVideoRequested = useParserStore((s) => s.pauseVideoRequested);
  const initialVideoTime = useParserStore((s) => s.initialVideoTime);
  const clearInitialVideoTime = useParserStore((s) => s.clearInitialVideoTime);
  const isLoadingSubtitles = useParserStore((s) => s.isLoadingSubtitles);
  const subtitleFetchError = useParserStore((s) => s.subtitleFetchError);
  const clearSubtitleError = useParserStore((s) => s.clearSubtitleError);

  // AI Subtitle Translation
  const subtitleTranslationStatus = useParserStore((s) => s.subtitleTranslationStatus);
  const subtitleTranslationProgress = useParserStore((s) => s.subtitleTranslationProgress);
  const subtitleTranslationError = useParserStore((s) => s.subtitleTranslationError);
  const subtitleTranslationQueuePosition = useParserStore((s) => s.subtitleTranslationQueuePosition);
  const requestSubtitleTranslation = useParserStore((s) => s.requestSubtitleTranslation);
  const clearSubtitleTranslation = useParserStore((s) => s.clearSubtitleTranslation);
  const englishSubtitleSource = useParserStore((s) => s.englishSubtitleSource);
  const aiTranslationModel = useParserStore((s) => s.aiTranslationModel);
  const whisperSubtitleActive = useParserStore((s) => s.whisperSubtitleActive);
  const whisperActiveTask = useParserStore((s) => s.whisperActiveTask);
  const whisperWordsByLang = useParserStore((s) => s.whisperWordsByLang);
  const subtitleTracksByLang = useParserStore((s) => s.subtitleTracksByLang);
  const activeTrackByLang = useParserStore((s) => s.activeTrackByLang);
  const selectSubtitleTrack = useParserStore((s) => s.selectSubtitleTrack);

  // AI Word Segmentation
  const subtitleSegmentationStatus = useParserStore((s) => s.subtitleSegmentationStatus);
  const subtitleSegmentationProgress = useParserStore((s) => s.subtitleSegmentationProgress);
  const subtitleSegmentationError = useParserStore((s) => s.subtitleSegmentationError);
  const subtitleSegmentationQueuePosition = useParserStore((s) => s.subtitleSegmentationQueuePosition);
  const subtitleSegments = useParserStore((s) => s.subtitleSegments);
  const subtitleSegmentationMissingLines = useParserStore((s) => s.subtitleSegmentationMissingLines);
  const requestSubtitleSegmentation = useParserStore((s) => s.requestSubtitleSegmentation);
  const clearSubtitleSegmentation = useParserStore((s) => s.clearSubtitleSegmentation);
  const selectWord = useParserStore((s) => s.selectWord);
  const wordStatuses = useParserStore((s) => s.wordStatuses);
  const setWordStatus = useParserStore((s) => s.setWordStatus);
  const jpColorScheme = useParserStore((s) => s.jpColorScheme);
  const setJpColorScheme = useParserStore((s) => s.setJpColorScheme);

  const [videoId, setVideoId] = useState<string>("");
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  // Playhead outside state: progress ticks re-render only its subscribers
  const [playhead] = useState(createPlayhead);
  const [loading, setLoading] = useState<boolean>(false);
  const [videoMetadata, setVideoMetadata] = useState<Record<string, any>>({});

  const [jaLine, setJaLine] = useState<SubtitleLine>({ text: "", status: "loading" });
  const [enLine, setEnLine] = useState<SubtitleLine>({ text: "", status: "loading" });
  // Real subtitle text only - safe to pass to children, save handlers, and APIs
  const currentJapaneseSubtitle = jaLine.text;
  const currentEnglishSubtitle = enLine.text;
  // Current-line state for the active target language
  const targetLine = jaLine;
  const [subtitleFontScale, setSubtitleFontScale] = useState<number>(() => {
    try {
      const v = parseFloat(localStorage.getItem('subtitleFontScale') || '');
      return isNaN(v) ? 1.2 : Math.max(0.6, Math.min(1.6, v));
    } catch { return 1.2; }
  }); // Font size control
  const [videoSize, setVideoSize] = useState<'small' | 'medium' | 'large'>(() => {
    try {
      const v = localStorage.getItem('ytVideoSize');
      return v === 'small' || v === 'large' ? v : 'medium';
    } catch { return 'medium'; }
  });
  const setVideoSizePersist = (v: 'small' | 'medium' | 'large') => {
    setVideoSize(v);
    try { localStorage.setItem('ytVideoSize', v); } catch {}
  };
  const [isVideoReady, setIsVideoReady] = useState<boolean>(false); // Video loading state
  const [hasStartedPlaying, setHasStartedPlaying] = useState<boolean>(false); // Track if video has ever played
  // The pre-play hint (Space to start, click a word) teaches a first-time
  // learner once; after their first play anywhere it is just noise.
  const [firstVisit] = useState<boolean>(() => {
    try { return localStorage.getItem('ytHasPlayed') !== 'true'; } catch { return false; }
  });

  // Subtitle history navigation state
  const [currentSubtitleIndex, setCurrentSubtitleIndex] = useState<number>(-1);
  const [watchedSegments, setWatchedSegments] = useState<Set<number>>(new Set());
  
  // Loop/replay functionality state
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [loopSubtitleIndex, setLoopSubtitleIndex] = useState<number>(-1);
  const [loopCount, setLoopCount] = useState<number>(0); // Track number of loops played
  
  // A-B Loop state for shadowing practice
  const [abLoopActive, setAbLoopActive] = useState<boolean>(false);
  const [abLoopStart, setAbLoopStart] = useState<number | null>(null);
  const [abLoopEnd, setAbLoopEnd] = useState<number | null>(null);
  const [abLoopCount, setAbLoopCount] = useState<number>(0);

  // AI engine: shared right-click status menu + first-tap hint (same as the
  // other engines).
  const aiStatusMenu = useWordStatusMenu();
  const aiHint = useFirstTapHint();
  const recordLookup = useWordLookupRecorder();
  const furiganaNewOnly = useParserStore((s) => s.furiganaNewOnly);
  const setFuriganaNewOnly = useParserStore((s) => s.setFuriganaNewOnly);
  const wordDetailsDisplay = useParserStore((s) => s.wordDetailsDisplay);
  const setWordDetailsDisplay = useParserStore((s) => s.setWordDetailsDisplay);
  // Hover translation bubble. Anchored to the viewport rather than to the word: the current-line area is a fixed-height
  // scroll box, and a scroll ancestor clips absolutely positioned descendants
  // no matter their z-index, which sliced the bubble in half.
  const [aiHoverTip, setAiHoverTip] = useState<
    { word: { word: string; reading: string; translation: string; lemma?: string }; x: number; top: number; bottom: number } | null
  >(null);

  // Transcript panel state
  // Large screens show the transcript column from the first frame (unless
  // the learner closed it): opening it only once subtitles arrived slid the
  // video 200px to the left in the middle of loading.
  const [showTranscript, setShowTranscript] = useState<boolean>(() => {
    try {
      return window.innerWidth >= 1024 && localStorage.getItem('ytShowTranscript') !== 'false';
    } catch { return false; }
  });
  const [isTranscriptExpanded, setIsTranscriptExpanded] = useState<boolean>(false);
  
  // Save sentence state
  
  // Keyboard shortcuts help state
  const [showKeyboardHelp, setShowKeyboardHelp] = useState<boolean>(false);

  // Share link copied state
  const [shareCopied, setShareCopied] = useState(false);
  
  // Progress tracking state
  const [showProgressDashboard, setShowProgressDashboard] = useState<boolean>(false);

  // Tools & Insights drawer (replaces the inline analytics panel + sections)
  const [showToolsDrawer, setShowToolsDrawer] = useState<boolean>(false);
  const [showComprehensionScore, setShowComprehensionScore] = useState<boolean>(false);
  const [showDifficultyLevel, setShowDifficultyLevel] = useState<boolean>(false);
  const [showFullAnalysis, setShowFullAnalysis] = useState<boolean>(false);
  const [showGrammarDetection, setShowGrammarDetection] = useState<boolean>(false);
  const [showComprehensionSummary, setShowComprehensionSummary] = useState<boolean>(false);
  const [showSubtitleTimeline, setShowSubtitleTimeline] = useState<boolean>(false);
  const [showVocabFlow, setShowVocabFlow] = useState<boolean>(false);
  const [showWordCloud, setShowWordCloud] = useState<boolean>(false);
  const [showWordHeatmap, setShowWordHeatmap] = useState<boolean>(false);

  // Confirmation modal state for expensive AI operations
  const [showTranslateConfirm, setShowTranslateConfirm] = useState<boolean>(false);
  const [showSegmentConfirm, setShowSegmentConfirm] = useState<boolean>(false);

  // Continue-watching position tracking (throttled to every 5s)
  const lastPositionSaveRef = useRef<number>(0);

  // Auto-pause guard: cue-end boundary we already paused at, so resuming
  // playback doesn't instantly re-pause on the same line. Cleared when the
  // active cue changes or a new video loads.
  const autoPauseBoundaryRef = useRef<number | null>(null);

  // Listening credit (audit §3.C): active playback accumulator + per-day
  // guard (localStorage key actCredit:listening:<YYYY-MM-DD>)
  const listenActiveMsRef = useRef<number>(0);
  const listenLastTickRef = useRef<number>(0);
  const listenCreditDayRef = useRef<string>('');

  // End-of-video recap: active watch time and distinct words looked up for
  // this video (cards saved live in the store as sessionMined).
  const sessionWatchMsRef = useRef<number>(0);
  const sessionLookupsRef = useRef<Set<string>>(new Set());
  const [endCard, setEndCard] = useState<{ minutes: number; lookups: number; ended: boolean } | null>(null);
  useEffect(() => {
    sessionWatchMsRef.current = 0;
    sessionLookupsRef.current = new Set();
    setEndCard(null);
  }, [videoUrl]);

  // Mining onboarding banner
  const [showMiningOnboarding, setShowMiningOnboarding] = useState<boolean>(false);

  // Check if mining onboarding should show (first visit)
  useEffect(() => {
    try {
      const dismissed = localStorage.getItem('miningOnboardingDismissed');
      if (!dismissed) setShowMiningOnboarding(true);
    } catch {}
  }, []);

  const dismissMiningOnboarding = useCallback(() => {
    setShowMiningOnboarding(false);
    try { localStorage.setItem('miningOnboardingDismissed', 'true'); } catch {}
  }, []);

  // Persist subtitle font scale
  useEffect(() => {
    try { localStorage.setItem('subtitleFontScale', String(subtitleFontScale)); } catch {}
  }, [subtitleFontScale]);

  // Zen Mode - hides controls and analytics, keeps video + subtitles
  const zenMode = useParserStore((s) => s.zenMode);
  const setZenMode = useParserStore((s) => s.setZenMode);

  // Save to Library state
  const [isSavingToLibrary, setIsSavingToLibrary] = useState<boolean>(false);
  const [isVideoSavedToLibrary, setIsVideoSavedToLibrary] = useState<boolean>(false);
  const [saveToLibraryMessage, setSaveToLibraryMessage] = useState<string>("");

  // Phone detection - JS-gated (not CSS-hidden) so phone/desktop subtitle
  // views never mount simultaneously and double-fetch segmentation/furigana.
  // Includes phones held sideways (wider than md, but only ~390px tall).
  const { isPhone, isPhoneLandscape, isTablet } = usePhoneLayout();
  // Phone English line under the subtitle: shown, blurred (tap to reveal the
  // current line) or hidden. Seeded from the old on/off key.
  const [phoneEnMode, setPhoneEnMode] = useState<PhoneEnMode>(() => {
    try {
      const v = localStorage.getItem('phoneEnMode');
      if (v === 'shown' || v === 'peek' || v === 'hidden') return v;
      return localStorage.getItem('phoneShowEnglish') === 'false' ? 'hidden' : 'shown';
    } catch { return 'shown'; }
  });
  const setPhoneEnModePersist = (m: PhoneEnMode) => {
    setPhoneEnMode(m);
    try { localStorage.setItem('phoneEnMode', m); } catch {}
  };
  const [enPeekRevealed, setEnPeekRevealed] = useState(false);
  const [showPhoneSettings, setShowPhoneSettings] = useState(false);
  const [showPhoneVideoMenu, setShowPhoneVideoMenu] = useState(false);
  // Full screen with subtitles (settings / F key / desktop button). Landscape
  // phones get the same stage automatically.
  const [immersiveRequested, setImmersiveRequested] = useState(false);
  const immersive = immersiveRequested || (isPhone && isPhoneLandscape);
  // Desktop full screen reads from the sofa: the caption scales up with the
  // screen. Everywhere else the line uses the learner's own size.
  const lineFontScale = immersive && !isPhone ? subtitleFontScale * 1.6 : subtitleFontScale;
  // The keyboard hook is wired before enter/exit are defined.
  const toggleFullscreenRef = useRef<() => void>(() => {});
  // Subtitle mode (shared phone + desktop): 'read' = clean furigana line,
  // 'tap' = segmented words that open the word panel. Persisted across
  // sessions (key kept from the phone-only era for continuity).
  const [subMode, setSubMode] = useState<'read' | 'tap'>(() => {
    try { return localStorage.getItem('phoneSubMode') === 'read' ? 'read' : 'tap'; } catch { return 'tap'; }
  });
  const setSubModePersist = (m: 'read' | 'tap') => {
    setSubMode(m);
    try { localStorage.setItem('phoneSubMode', m); } catch {}
  };

  // Word-mode engine choice (shared phone + desktop). User-facing labels are
  // Quick/Precise/AI; the engines behind them (MeCab/ichiran/LLM) surface in
  // tooltips and Settings only. Persisted across sessions.
  const [segmenter, setSegmenter] = useState<'mecab' | 'ichiran' | 'ai'>(() => {
    try {
      const v = localStorage.getItem('phoneSegmenter');
      return (v === 'ichiran' || v === 'ai') ? v : 'mecab';
    } catch { return 'mecab'; }
  });
  const setSegmenterPersist = (s: 'mecab' | 'ichiran' | 'ai') => {
    setSegmenter(s);
    try { localStorage.setItem('phoneSegmenter', s); } catch {}
  };
  const effectiveSegmenter: 'mecab' | 'ichiran' | 'ai' =
    segmenter;

  // (The desktop current-line reservation is sized per video further down -
  // deskCaptionRem. Every engine renders one plain SubtitleLineFrame, so one
  // formula fits all: switching engines never changes the reserved height.)

  // English line presentation under the main subtitle (desktop stack):
  // shown, peek (blurred until hover - avoids the EN crutch), or hidden.
  const [enMode, setEnMode] = useState<'shown' | 'peek' | 'hidden'>(() => {
    try {
      const v = localStorage.getItem('ytEnMode');
      return v === 'peek' || v === 'hidden' ? v : 'shown';
    } catch { return 'shown'; }
  });
  const setEnModePersist = (m: 'shown' | 'peek' | 'hidden') => {
    setEnMode(m);
    try { localStorage.setItem('ytEnMode', m); } catch {}
  };
  // English-line mode for the line block: the phone's own setting on a phone,
  // the desktop one in desktop full screen (its settings edit that one).
  const lineEnMode: PhoneEnMode = isPhone ? phoneEnMode : enMode;

  // Listening mode for the target line: shown, blurred or hidden until the
  // learner pauses or taps it - listen first, then check. One setting for
  // every screen (it's a way of studying, not a screen preference).
  const [targetMode, setTargetMode] = useState<PhoneEnMode>(() => {
    try {
      const v = localStorage.getItem('ytTargetMode');
      return v === 'peek' || v === 'hidden' ? v : 'shown';
    } catch { return 'shown'; }
  });
  const setTargetModePersist = (m: PhoneEnMode) => {
    setTargetMode(m);
    try { localStorage.setItem('ytTargetMode', m); } catch {}
  };

  // Auto-pause: stop playback at the end of every subtitle line (the
  // study-mode staple). Persisted across sessions.
  const [autoPause, setAutoPause] = useState<boolean>(() => {
    try { return localStorage.getItem('ytAutoPause') === 'true'; } catch { return false; }
  });
  const toggleAutoPause = useCallback(() => {
    setAutoPause(prev => {
      const next = !prev;
      try { localStorage.setItem('ytAutoPause', String(next)); } catch {}
      return next;
    });
  }, []);

  // Transcript follows playback (both transcripts). Off = a still list the
  // learner scrolls by hand. Persisted.
  const [followPlayback, setFollowPlayback] = useState<boolean>(() => {
    try { return localStorage.getItem('ytFollowPlayback') !== 'false'; } catch { return true; }
  });
  const toggleFollowPlayback = useCallback(() => {
    setFollowPlayback((prev) => {
      try { localStorage.setItem('ytFollowPlayback', String(!prev)); } catch {}
      return !prev;
    });
  }, []);

  // Playback speed (0.5–2×), persisted across sessions.
  const [playbackRate, setPlaybackRate] = useState<number>(() => {
    try {
      const v = parseFloat(localStorage.getItem('ytPlaybackRate') || '');
      return [0.5, 0.75, 1, 1.25, 1.5, 2].includes(v) ? v : 1;
    } catch { return 1; }
  });
  const setPlaybackRatePersist = useCallback((r: number) => {
    setPlaybackRate(r);
    try { localStorage.setItem('ytPlaybackRate', String(r)); } catch {}
  }, []);

  // Subtitle timing offset for this video, in seconds (+ = subtitles show
  // later). Uploaded .srt and Whisper tracks can drift from the audio.
  // Cue lookups use (video time - offset); seeks to a cue add it back.
  const [subOffset, setSubOffset] = useState(0);
  useEffect(() => {
    try { setSubOffset(parseFloat(localStorage.getItem(`${videoUrl}_subOffset`) || '0') || 0); } catch { setSubOffset(0); }
  }, [videoUrl]);
  const setSubOffsetPersist = (v: number) => {
    const r = Math.round(v * 100) / 100;
    setSubOffset(r);
    try {
      if (r) localStorage.setItem(`${videoUrl}_subOffset`, String(r));
      else localStorage.removeItem(`${videoUrl}_subOffset`);
    } catch {}
  };

  // Shadowing: repeat every line N times (1 = off), persisted.
  const [repeatLine, setRepeatLine] = useState<number>(() => {
    try { const v = parseInt(localStorage.getItem('ytRepeatLine') || '1', 10); return v === 2 || v === 3 ? v : 1; } catch { return 1; }
  });
  const setRepeatLinePersist = (n: number) => {
    setRepeatLine(n);
    try { localStorage.setItem('ytRepeatLine', String(n)); } catch {}
  };
  const repeatRef = useRef<{ index: number; count: number }>({ index: -1, count: 0 });
  // Shadowing: one slow (0.75×) pass of the current line, then pause.
  const slowReplayRef = useRef<{ start: number; end: number; restoreRate: number } | null>(null);
  // Playhead at the previous progress tick - tells playing into a line's end
  // apart from seeking past it.
  const lastProgressTRef = useRef(0);
  const [slowActive, setSlowActive] = useState(false);

  // Native YouTube control bar - off by default so there is exactly one
  // control surface; a Settings toggle restores it for users who want it.
  const [nativeControls, setNativeControls] = useState<boolean>(() => {
    try { return localStorage.getItem('ytNativeControls') === 'true'; } catch { return false; }
  });
  const toggleNativeControls = () => {
    setNativeControls(prev => {
      const next = !prev;
      try { localStorage.setItem('ytNativeControls', String(next)); } catch {}
      return next;
    });
  };

  // YouTube's built-in captions (CC) - suppressed by default: hanabira renders
  // its own subtitle overlay, and the iframe's captions (often auto-enabled by
  // the viewer's YouTube account preference) would double up on top of it.
  const [ytCaptions, setYtCaptions] = useState<boolean>(() => {
    try { return localStorage.getItem('ytCaptionsEnabled') === 'true'; } catch { return false; }
  });
  const applyYtCaptions = useCallback((on: boolean) => {
    try {
      const p = playerRef.current?.getInternalPlayer() as any;
      if (!p || typeof p.loadModule !== 'function') return;
      // Both module names exist in the wild (AS3 'cc' vs HTML5 'captions').
      if (on) {
        p.loadModule('captions');
        p.loadModule('cc');
      } else {
        p.unloadModule('captions');
        p.unloadModule('cc');
      }
    } catch { /* iframe not ready yet - onReady/onPlay re-apply */ }
  }, []);
  const toggleYtCaptions = useCallback(() => {
    setYtCaptions(prev => {
      const next = !prev;
      try { localStorage.setItem('ytCaptionsEnabled', String(next)); } catch {}
      applyYtCaptions(next);
      return next;
    });
  }, [applyYtCaptions]);

  // Video progress tracking hook
  const {
    formatTime,
    getVideoProgressData,
    hasStartedRef,
    accumulatedTimeRef,
    lastBackendSyncTimeRef,
    lastUpdateTimeRef,
  } = useVideoProgress({
    videoUrl,
    isPlaying,
    user,
    idToken: tokens.idToken,
    videoMetadata,
  });

  // Derive a simple boolean for when subtitles appear in the store
  const hasAnySubtitles = useMemo(() => {
    return (subtitlesTimedByLang?.ja?.length ?? 0) > 0 ||
           (subtitlesTimedByLang?.en?.length ?? 0) > 0;
  }, [subtitlesTimedByLang]);

  // Toggle transcript and remember the choice across videos
  const toggleTranscript = () => {
    setShowTranscript(prev => {
      const next = !prev;
      try { localStorage.setItem('ytShowTranscript', String(next)); } catch {}
      return next;
    });
  };

  // Auto-open transcript on large screens once subtitles are available, unless the
  // user previously closed it. Re-checks on resize so widening from a narrow viewport
  // reveals the side-by-side transcript. Only ever opens - never auto-closes - so it
  // won't fight a user who closed it (their choice is persisted in localStorage).
  useEffect(() => {
    if (!hasAnySubtitles || typeof window === 'undefined') return;
    const maybeOpen = () => {
      if (window.innerWidth < 1024) return;
      try {
        if (localStorage.getItem('ytShowTranscript') === 'false') return;
      } catch {}
      setShowTranscript(true);
    };
    maybeOpen();
    window.addEventListener('resize', maybeOpen);
    return () => window.removeEventListener('resize', maybeOpen);
  }, [hasAnySubtitles]);
  // A video that turns out to have no subtitles gives the column back to the
  // player (not persisted - the next video opens it again).
  useEffect(() => {
    if (targetLine.status === 'empty' && !hasAnySubtitles) setShowTranscript(false);
  }, [targetLine.status, hasAnySubtitles]);

  // Get all Japanese subtitles sorted by offset for navigation
  const allJapaneseSubtitles = useMemo(() => {
    const subs = subtitlesTimedByLang?.ja ?? [];
    return [...subs].sort((a, b) => a.offset - b.offset);
  }, [subtitlesTimedByLang]);

  const allTargetSubtitles = allJapaneseSubtitles;

  // The line on screen: the live cue during playback, or a preview of the
  // first line once subtitles are ready - the reading surface is never an
  // empty box, and word-taps work before the first play.
  const previewLineText = useMemo(() => {
    if (targetLine.status !== 'ready') return '';
    const t = allTargetSubtitles[0]?.text ?? '';
    return t ? he.decode(t) : '';
  }, [targetLine.status, allTargetSubtitles]);
  const displayedLineText = targetLine.status === 'playing'
    ? currentJapaneseSubtitle
    : previewLineText;
  const isPreviewLine = targetLine.status !== 'playing' && !!previewLineText;

  // Encounters for what was actually watched: each line that plays is noted
  // once (any engine, any display mode); the batch goes out per video per
  // session. Signed-out learners trigger nothing.
  const notedLineRef = useRef('');
  useEffect(() => {
    if (targetLine.status !== 'playing' || !displayedLineText.trim()) return;
    const url = useParserStore.getState().finalInputUrl || videoUrl;
    const key = `${url}|${currentSubtitleIndex}|${displayedLineText}`;
    if (!url || notedLineRef.current === key) return;
    notedLineRef.current = key;
    const lang = targetLanguage;
    WATCHED_LINE_KEYS[lang](displayedLineText)
      .then((words) => noteLine(words, { url, lang, title: useParserStore.getState().videoTitle }))
      .catch(() => { /* parser unreachable - this line is simply not counted */ });
  }, [user, targetLine.status, displayedLineText, currentSubtitleIndex, targetLanguage, videoUrl]);

  // ---- Phone ---------------------------------------------------------------
  // The settings sheet speaks one "Tap words" control; it maps onto the
  // existing Read/Tap mode + engine pair so desktop keeps its own toolbar.
  const phoneWordsMode: PhoneWordsMode = subMode === 'read' ? 'off' : effectiveSegmenter;
  const setPhoneWordsMode = (m: PhoneWordsMode) => {
    if (m === 'off') { setSubModePersist('read'); return; }
    setSubModePersist('tap');
    setSegmenterPersist(m);
  };

  // Phone line area: reserve room for the longest cue in this video (1-3
  // lines at the current size) instead of a flat 9rem - a video of short
  // lines no longer pays for space it never uses, and cue changes still
  // never shift the controls below. ~1.25rem glyphs, +10% for word gaps.
  const [phoneLineWidth, setPhoneLineWidth] = useState(360);
  const phoneLineRows = useMemo(() => {
    const glyphPx = 16 * 1.25 * lineFontScale * 1.08;
    const perRow = Math.max(6, Math.floor((phoneLineWidth - 16) / glyphPx));
    // Words wrap whole, so a row holds fewer glyphs than it could (~12%).
    // Four rows in portrait; the caption over a landscape stage keeps three.
    const maxRows = immersive ? 3 : 4;
    let rows = 1;
    for (const sub of allTargetSubtitles) {
      const len = he.decode(sub.text).replace(/<[^>]*>/g, '').replace(/\s+/g, '').length;
      rows = Math.max(rows, Math.ceil((len * 1.12) / perRow));
      if (rows >= maxRows) break;
    }
    return Math.min(maxRows, rows);
  }, [allTargetSubtitles, lineFontScale, phoneLineWidth, immersive]);
  // ~2.35rem per row at scale 1 (glyphs + reading band), little padding -
  // on a phone every row of the pinned block counts.
  const phoneLineAreaRem = 0.75 + 2.35 * lineFontScale * phoneLineRows;
  // Under the video (portrait) the caption is a stage of ONE fixed height:
  // the line and its English sit centred in it, and no cue, short or long,
  // moves anything below. (A caption sized to each line pushed the transcript
  // up and down on every cue; reserving the longest cue left a dead zone.)
  // Two rows of the line fit nine cues in ten at the default size; a video of
  // long cues gets three, and a line longer than the stage is auto-fitted.
  const phoneStageRows = useMemo(() => {
    if (allTargetSubtitles.length === 0) return 2;
    // Row width in glyphs: CJK glyphs and kana are one em, everything else
    // (Latin, digits, spaces) about half.
    const em = 16 * 1.25 * lineFontScale;
    const perRow = Math.max(6, (phoneLineWidth - 16) / em);
    const rows = allTargetSubtitles
      .map((sub) => {
        const text = he.decode(sub.text).replace(/<[^>]*>/g, '').trim();
        let units = 0;
        for (const ch of text) units += /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1 : 0.55;
        // Words wrap whole and readings can widen them: ~10% of a row.
        return Math.ceil((units * 1.1) / perRow);
      })
      .sort((a, b) => a - b);
    return Math.min(3, Math.max(2, rows[Math.floor((rows.length - 1) * 0.9)]));
  }, [allTargetSubtitles, lineFontScale, phoneLineWidth]);
  // English: two rows at its size, whether this cue needs them or not.
  const phoneStageRem = stageRemFor(lineFontScale, phoneStageRows, lineEnMode !== 'hidden');

  // Desktop caption stack, sized the same way: rows for this video's longest
  // cue at the desktop line's width (1-2 rows of the line, 1-3 of English),
  // plus the line-tools row. A video of one-row lines no longer pays for
  // two-row lines it never shows - the video gets that room instead.
  const [deskLineWidth, setDeskLineWidth] = useState(880);
  // Until this video's cues arrive nothing can be measured, so the reserve
  // starts from the last video's rows instead of the minimum - the video and
  // the controls then keep their size when the subtitles land (they used to
  // resize: the reserve grew and the video shrank to make room).
  const [priorCaptionRows] = useState(savedCaptionRows);
  const subtitlesPending = targetLine.status === 'loading';
  const deskJpRows = useMemo(() => {
    if (subtitlesPending) return priorCaptionRows.jp;
    const glyphPx = 16 * 1.25 * subtitleFontScale * (1.04);
    const perRow = Math.max(8, Math.floor((deskLineWidth - 16) / glyphPx));
    let rows = 1;
    for (const sub of allTargetSubtitles) {
      const len = he.decode(sub.text).replace(/<[^>]*>/g, '').replace(/\s+/g, '').length;
      rows = Math.max(rows, Math.ceil((len * 1.12) / perRow));
      if (rows >= 2) break;
    }
    return Math.min(2, rows);
  }, [allTargetSubtitles, subtitleFontScale, deskLineWidth, targetLanguage, subtitlesPending, priorCaptionRows]);
  const deskEnPx = deskEnPxFor(subtitleFontScale);
  const deskEnRows = useMemo(() => {
    if (subtitlesPending) return priorCaptionRows.en;
    const perRow = Math.max(20, Math.floor((deskLineWidth - 16) / (deskEnPx * 0.5)));
    let rows = 1;
    for (const sub of subtitlesTimedByLang?.en ?? []) {
      const len = he.decode(sub.text).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().length;
      rows = Math.max(rows, Math.ceil((len * 1.05) / perRow));
      if (rows >= 3) break;
    }
    return Math.min(3, rows);
  }, [subtitlesTimedByLang?.en, deskEnPx, deskLineWidth, subtitlesPending, priorCaptionRows]);
  useEffect(() => {
    if (subtitlesPending || isPhone || allTargetSubtitles.length === 0) return;
    try { localStorage.setItem('ytCaptionRows', `${deskJpRows},${deskEnRows}`); } catch {}
  }, [subtitlesPending, isPhone, allTargetSubtitles.length, deskJpRows, deskEnRows]);
  const deskLineRem = deskLineRemFor(subtitleFontScale, deskJpRows);
  const deskCaptionRem = deskCaptionRemFor(subtitleFontScale, deskJpRows, deskEnRows, enMode !== 'hidden');

  // Matching preview for the English track (first cue by start time).
  const previewEnText = useMemo(() => {
    if (enLine.status !== 'ready') return '';
    const subs = subtitlesTimedByLang?.en ?? [];
    if (!subs.length) return '';
    const first = [...subs].sort((a, b) => a.offset - b.offset)[0];
    return first?.text ? he.decode(first.text) : '';
  }, [enLine.status, subtitlesTimedByLang?.en]);
  const displayedEnText = enLine.status === 'playing' ? currentEnglishSubtitle : previewEnText;
  // A new line re-blurs a peeked English line (phone).
  useEffect(() => { setEnPeekRevealed(false); }, [displayedEnText]);

  // The line on screen as a tap context: a word tapped in ANY engine records
  // this cue's timing + aligned English, which mining uses directly.
  const displayedCue = targetLine.status === 'playing'
    ? (currentSubtitleIndex >= 0 ? allTargetSubtitles[currentSubtitleIndex] : undefined)
    : (isPreviewLine ? allTargetSubtitles[0] : undefined);
  const currentLineInfo = useMemo<SubtitleLineInfo>(() => ({
    source: 'video',
    offset: displayedCue ? displayedCue.offset + subOffset : undefined,
    duration: displayedCue?.duration,
    en: displayedEnText || undefined,
  }), [displayedCue, subOffset, displayedEnText]);
  const aiLineTap = useLineTap(displayedLineText, currentLineInfo);

  // Listening mode mask. A pause after playback started is the natural
  // "check" moment, so it reveals the line (and a line seen while paused
  // stays shown when playback resumes). Keyed by cue, so a line that
  // repeats later in the video is heard fresh.
  const lineKey = `${displayedCue?.offset ?? ''}|${displayedLineText}`;
  const [lineRevealedFor, setLineRevealedFor] = useState('');
  const pausedAfterStart = hasStartedPlaying && !isPlaying;
  useEffect(() => {
    if (pausedAfterStart && displayedLineText) setLineRevealedFor(lineKey);
  }, [pausedAfterStart, lineKey, displayedLineText]);
  const lineMasked = targetMode !== 'shown'
    && (targetLine.status === 'playing' || isPreviewLine)
    && !!displayedLineText.trim()
    && !pausedAfterStart
    && lineRevealedFor !== lineKey;
  const revealLine = () => setLineRevealedFor(lineKey);
  // Transcript rows from here on are not heard yet - blurred in listening mode
  const displayedLineIndex = currentSubtitleIndex >= 0 ? currentSubtitleIndex : isPreviewLine ? 0 : -1;
  const transcriptSpoilerFrom = targetMode === 'shown'
    ? null
    : lineMasked ? Math.max(0, displayedLineIndex) : displayedLineIndex + 1;
  // The masked line: blurred text that clears on a tap, or a "listen first"
  // button in place of hidden text. A tap on a blurred word reveals the line
  // instead of opening the word.
  const lineMaskClass = !lineMasked ? '' : targetMode === 'hidden' ? 'invisible' : 'blur-[8px] select-none cursor-pointer';
  const lineMaskCapture = lineMasked
    ? (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); revealLine(); }
    : undefined;
  const renderLineVeil = (onDark: boolean) => lineMasked && targetMode === 'hidden' && (
    <button
      type="button"
      onClick={revealLine}
      className={`absolute inset-0 flex items-center justify-center gap-1.5 text-sm transition-colors ${
        onDark ? 'text-white/70 hover:text-white' : 'text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0]'
      }`}
    >
      <SpeakerWaveIcon className="w-4 h-4" aria-hidden="true" />
      Listen first - tap to show the line
    </button>
  );

  // Find current AI-segmented words for the displayed subtitle line.
  // Matching is by NORMALIZED text (entities decoded, tags stripped, ALL
  // whitespace removed - CJK needs none): the displayed line is he.decode'd
  // while segment texts carry raw SRT, and newline/spacing drift between the
  // segmented track and the displayed track silently killed every match,
  // degrading the whole video to static lines.
  const currentSegmentWords = useMemo(() => {
    if (!subtitleSegments || subtitleSegments.length === 0) return null;
    const currentSub = displayedLineText;
    if (!currentSub || !currentSub.trim()) return null;
    const normalize = (s: string) => he.decode(s).replace(/<[^>]*>/g, '').replace(/\s+/g, '');
    const norm = normalize(currentSub);
    if (!norm) return null;
    const match = subtitleSegments.find(seg => {
      const segText = normalize(seg.text);
      return segText.length > 0 && (segText === norm || norm.includes(segText) || segText.includes(norm));
    });
    return match?.words ?? null;
  }, [subtitleSegments, displayedLineText]);

  // The hovered word unmounts when the cue advances, so no pointerleave ever
  // fires for it - drop the bubble instead of leaving a stale one on screen.
  useEffect(() => { setAiHoverTip(null); }, [currentSegmentWords]);

  // True when segmentation completed but some lines failed (partial run)
  const segmentationHasGaps = subtitleSegmentationStatus === 'completed' && subtitleSegmentationMissingLines > 0;

  // Hoisted so both desktop tab-bar and phone ••• menu can use them
  const showTranslate = (subtitlesTimedByLang?.en?.length ?? 0) === 0;
  const showSegment = ((subtitlesTimedByLang?.ja?.length ?? 0) > 0) && (subtitleSegmentationStatus !== 'completed' || segmentationHasGaps);
  const translationBusy = subtitleTranslationStatus === 'queued' || subtitleTranslationStatus === 'processing';
  const segmentBusy = subtitleSegmentationStatus === 'queued' || subtitleSegmentationStatus === 'processing';

  // Find current subtitle index based on currentTime (uses target language)
  const findCurrentSubtitleIndex = (time: number): number => {
    return allTargetSubtitles.findIndex(
      (sub) => time >= sub.offset && time < sub.offset + sub.duration
    );
  };

  // Video duration as state - reading playerRef during render left it 0 until
  // an unrelated re-render happened (timeline showed 00:00:00 while paused).
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const refreshVideoDuration = useCallback(() => {
    const d = playerRef.current?.getDuration?.() || 0;
    if (d > 0) setVideoDuration((prev) => prev === d ? prev : d);
  }, []);
  useEffect(() => { setVideoDuration(0); }, [videoUrl]);

  // Load saved metadata on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('youtubeMetadata');
      if (stored) {
        setVideoMetadata(JSON.parse(stored));
      }
    } catch (e) {
      console.error('Error loading metadata:', e);
    }
  }, []);

  useEffect(() => {
    if (!videoUrl) return;
    // Use shared utility that handles all YouTube URL formats:
    // youtu.be/ID?si=xxx, shorts/ID, live/ID, music.youtube.com, m.youtube.com, etc.
    const extractedId = extractYouTubeVideoId(videoUrl);
    if (extractedId) {
      setVideoId(extractedId);
    } else {
      // Fallback: try URL-based ?v= extraction for any edge cases
      let valid = videoUrl;
      if (!/^https?:\/\//i.test(valid)) valid = `https://${valid}`;
      try {
        const urlObj = new URL(valid);
        const v = new URLSearchParams(urlObj.search).get("v");
        if (v) setVideoId(v);
        else setVideoId("");
      } catch (e) {
        setVideoId("");
      }
    }
    // Reset all state when video URL changes to prevent showing stale data
    playhead.set(0);
    setIsPlaying(false);
    setLoading(true);
    // CRITICAL: Reset local subtitle state to prevent showing old video's subtitles
    setJaLine({ text: "", status: "loading" });
    setEnLine({ text: "", status: "loading" });
    setCurrentSubtitleIndex(-1);
    setWatchedSegments(new Set());
    autoPauseBoundaryRef.current = null;
    // Loops belong to the video they were set on: a line loop or A-B points
    // carried into the next video (recap "next" links, Back/Forward keep this
    // component mounted) and fired at the old timestamps.
    setIsLooping(false);
    setLoopSubtitleIndex(-1);
    setLoopCount(0);
    setAbLoopActive(false);
    setAbLoopStart(null);
    setAbLoopEnd(null);
    setAbLoopCount(0);
    if (slowReplayRef.current) {
      setPlaybackRate(slowReplayRef.current.restoreRate);
      slowReplayRef.current = null;
    }
    setSlowActive(false);
    // Reset quick action state from previous video
    resetQuickActions();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoUrl]);

  // Use the store's isLoadingSubtitles to drive loading state reliably.
  // This covers both success (subtitles found) AND failure (fetch completed with no subs).
  useEffect(() => {
    if (hasAnySubtitles) setLoading(false);
    if (!isLoadingSubtitles) setLoading(false);
  }, [hasAnySubtitles, isLoadingSubtitles]);

  // Pause video when pauseVideoRequested counter changes (triggered from subtitle components)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pauseVideoRequested > 0 && isPlaying) {
      setIsPlaying(false);
    }
  }, [pauseVideoRequested]);

  // Reset video ready state when URL changes
  useEffect(() => {
    setIsVideoReady(false);
    setHasStartedPlaying(false);
  }, [videoUrl]);

  // Count the video toward the daily streak when playback actually starts
  // (once per video per session - page loads/reloads alone don't count)
  useEffect(() => {
    if (!hasStartedPlaying || !videoUrl) return;
    try {
      const countedKey = `videoCounted_${videoUrl}`;
      if (sessionStorage.getItem(countedKey)) return;
      sessionStorage.setItem(countedKey, "1");
      // Local calendar day - same boundary as the listening credit, so late
      // evening sessions don't land on "tomorrow's" streak.
      const today = localDay();
      const key = `videosWatched_${today}`;
      const current = parseInt(localStorage.getItem(key) || "0", 10);
      localStorage.setItem(key, (current + 1).toString());
    } catch {}
  }, [hasStartedPlaying, videoUrl]);

  // Subtitle indices are positions in the *target-language* track - switching
  // JA↔KO mid-video would leave them pointing into the wrong array (phantom
  // "watched" timeline segments, loop on the wrong line), so reset them.
  useEffect(() => {
    setCurrentSubtitleIndex(-1);
    setWatchedSegments(new Set());
    setIsLooping(false);
    setLoopSubtitleIndex(-1);
    setLoopCount(0);
  }, [targetLanguage]);

  // Get authentication tokens
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  // Auto-trigger vocabulary analysis when Vocab Flow is toggled on
  useEffect(() => {
    if (showVocabFlow && !vocabAnalysisData && !isAnalyzing && onAnalyzeVocabulary && subtitlesPlainTextByLang?.ja) {
      onAnalyzeVocabulary();
    }
  }, [showVocabFlow, vocabAnalysisData, isAnalyzing, onAnalyzeVocabulary, subtitlesPlainTextByLang?.ja]);

  // Check if video is already saved to library
  useEffect(() => {
    if (!tokens.idToken || !videoUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const langCode = 'jp';
        const videos = await makeAuthenticatedRequest(
          'GET',
          `/f-api/v1/custom-videos?lang=${langCode}`,
          tokens.idToken
        );
        if (cancelled) return;
        const saved = Array.isArray(videos) && videos.some((v: any) => v.url === videoUrl);
        setIsVideoSavedToLibrary(saved);
      } catch {
        // Silently fail - non-critical check
      }
    })();
    return () => { cancelled = true; };
  }, [user, tokens.idToken, videoUrl, targetLanguage]);

  // Save video to library handler
  const handleSaveToLibrary = useCallback(async () => {
    if (!tokens.idToken) return;
    setIsSavingToLibrary(true);
    setSaveToLibraryMessage('');
    try {
      const meta = videoMetadata[videoUrl];
      const langCode = 'jp';
      const payload = {
        url: videoUrl,
        customTitle: meta?.title || 'Untitled Video',
        customDescription: meta?.author || '',
        userId: user.sub,
        p_tag: 'youtube',
        s_tag: 'video',
        lang: langCode,
        categoryTags: [],
        progressTag: 'unknown',
      };
      await makeAuthenticatedRequest(
        'POST',
        '/f-api/v1/custom-videos',
        tokens.idToken,
        payload
      );
      setIsVideoSavedToLibrary(true);
      setSaveToLibraryMessage('Saved!');
      setTimeout(() => setSaveToLibraryMessage(''), 3000);
    } catch (err: any) {
      console.error('[SaveToLibrary] Failed:', err);
      const msg = err?.response?.status === 409 ? 'Already in library' : 'Save failed';
      setSaveToLibraryMessage(msg);
      if (err?.response?.status === 409) setIsVideoSavedToLibrary(true);
      setTimeout(() => setSaveToLibraryMessage(''), 3000);
    } finally {
      setIsSavingToLibrary(false);
    }
  }, [user, tokens.idToken, videoUrl, videoMetadata, targetLanguage]);

  // Copy a shareable link to this video (with current timestamp)
  const handleShareLink = useCallback(() => {
    const { finalInputUrl, targetLanguage: lang } = useParserStore.getState();
    const time = playerRef.current?.getCurrentTime?.();
    const params = new URLSearchParams({ type: 'youtube' });
    if (finalInputUrl) params.set('url', finalInputUrl);
    params.set('lang', lang);
    if (time && time > 0) params.set('t', String(Math.floor(time)));
    const link = `${window.location.origin}/text-parser?${params.toString()}`;
    navigator.clipboard.writeText(link).then(() => {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    });
  }, []);

  // YouTube's mobile player ignores a seek issued before the first
  // user-started play, so a ?t= moment link opened on a phone started at 0.
  // The start time is re-applied on the first play if it did not stick.
  const pendingStartRef = useRef<number | null>(null);
  const startReseekAtRef = useRef(0);
  // Reopening a half-watched video (library, history, a pasted link - not a
  // ?t= moment link) offers to resume; "Continue watching" on the dashboard
  // only ever knew the last video.
  const resumeOfferedRef = useRef('');
  const offerResume = () => {
    if (!videoUrl || resumeOfferedRef.current === videoUrl) return;
    resumeOfferedRef.current = videoUrl;
    const saved = readVideoPositions()[videoUrl];
    if (!saved || saved.p < 30 || (saved.d > 0 && saved.p >= saved.d - 60)) return;
    showToast({
      type: 'info',
      message: 'Continue where you left off?',
      description: `You stopped at ${formatTime(saved.p)}.`,
      actionLabel: 'Resume',
      onAction: () => {
        // First-play re-seek covers phones that ignore a seek before playback
        pendingStartRef.current = saved.p;
        playerRef.current?.seekTo(saved.p, 'seconds');
        playhead.set(saved.p);
      },
      duration: 12000,
    });
  };
  const handleOnReady = () => {
    if (playerRef.current) {
      // Seek to initial timestamp if provided, otherwise seek to beginning
      if (initialVideoTime !== null && initialVideoTime > 0) {
        pendingStartRef.current = initialVideoTime;
        playerRef.current.seekTo(initialVideoTime, 'seconds');
        // Clear the initial time so it doesn't re-seek on subsequent ready events
        clearInitialVideoTime();
      } else {
        playerRef.current.seekTo(0);
        offerResume();
      }
      
      // Apply the CC preference (YouTube may enable captions from the
      // viewer's account preference otherwise)
      applyYtCaptions(ytCaptions);

      // Fetch video metadata
      const internalPlayer = playerRef.current.getInternalPlayer();
      if (internalPlayer && typeof internalPlayer.getVideoData === 'function') {
        try {
          const videoData = internalPlayer.getVideoData();
          const videoId = videoData.video_id;
          const metadata = {
            title: videoData.title || 'Unknown Title',
            author: videoData.author || 'Unknown Channel',
            thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
            videoId: videoId
          };
          setVideoMetadata(prev => ({ ...prev, [videoUrl]: metadata }));
          
          // Save metadata to localStorage
          try {
            const stored = localStorage.getItem('youtubeMetadata');
            const metadataStore = stored ? JSON.parse(stored) : {};
            metadataStore[videoUrl] = metadata;
            localStorage.setItem('youtubeMetadata', JSON.stringify(metadataStore));
          } catch (e) {
            console.error('Error saving metadata:', e);
          }
        } catch (error) {
          console.error('Error fetching video metadata:', error);
        }
      }
    }
    
    // Mark as not playing
    setIsPlaying(false);
    // Mark video as ready (hide our loading overlay)
    setIsVideoReady(true);
    refreshVideoDuration();
  };

  const findActiveText = (lang: SubLang, t: number): string => {
    const arr = subtitlesTimedByLang?.[lang] ?? [];
    if (!arr.length) return "";
    const s = arr.find((it) => t >= it.offset && t < it.offset + it.duration);
    return s?.text ?? "";
  };

  // Once ≥5 minutes of active playback accumulate today, credit the daily
  // learning activity via track-activity - at most once per local day
  // (localStorage guard, same shape as the epub/manga reading credit).
  // Anonymous users are skipped entirely; failures never disturb playback.
  const maybeCreditListening = () => {
    if (listenActiveMsRef.current < LISTENING_CREDIT_MIN * 60_000) return;
    if (!tokens.idToken) return;
    try {
      const day = localDay();
      if (listenCreditDayRef.current === day) return;
      const guard = `actCredit:listening:${day}`;
      if (localStorage.getItem(guard)) {
        listenCreditDayRef.current = day;
        return;
      }
      localStorage.setItem(guard, '1');
      listenCreditDayRef.current = day;
      makeAuthenticatedRequest('POST', '/f-api/v1/track-activity', tokens.idToken, {
        activityType: 'listening',
        duration: Math.floor(listenActiveMsRef.current / 60000),
      }).catch(() => {});
    } catch {
      // storage blocked - don't risk duplicate credits
    }
  };

  const handleEnded = () => {
    setIsPlaying(false);
    const lookups = sessionLookupsRef.current.size;
    const minutes = sessionWatchMsRef.current / 60000;
    // A scrub to the end is not a session - only recap real watching.
    if (minutes < 1 && lookups === 0 && useParserStore.getState().sessionMined === 0) return;
    setEndCard({ minutes, lookups, ended: true });
  };
  // The same recap mid-video, from the menu - most sessions end before the
  // last second of a 25-minute video, so the end alone showed it to few.
  const openRecap = () => setEndCard({
    minutes: sessionWatchMsRef.current / 60000,
    lookups: sessionLookupsRef.current.size,
    ended: false,
  });
  const closeEndCard = useCallback(() => setEndCard(null), []);
  const watchAgain = () => {
    setEndCard(null);
    playerRef.current?.seekTo(0, 'seconds');
    setIsPlaying(true);
  };

  const handleOnProgress: ReactPlayerProps["onProgress"] = ({ playedSeconds }) => {
    // Ignore progress updates when not actively playing
    if (!isPlaying) return;
    const t = playedSeconds;
    playhead.set(t);
    refreshVideoDuration();

    // Listening credit (audit §3.C): onProgress fires ~1/s during playback
    // only (paused updates bail above), so wall-clock deltas between ticks
    // are active watch time. Clamp the gap so seeks, pauses, and background
    // tabs never inflate the accumulator.
    const nowMs = Date.now();
    const tickGap = nowMs - listenLastTickRef.current;
    listenLastTickRef.current = nowMs;
    if (tickGap > 0 && tickGap <= 2000) {
      listenActiveMsRef.current += tickGap;
      sessionWatchMsRef.current += tickGap;
      maybeCreditListening();
    }

    // Save watch position for "Continue Watching" (throttled every 5s)
    if (videoUrl && t - lastPositionSaveRef.current >= 5) {
      lastPositionSaveRef.current = t;
      try {
        const duration = playerRef.current?.getDuration?.() || 0;
        const meta = videoMetadata[videoUrl];
        const entry = {
          url: videoUrl,
          position: t,
          duration,
          title: meta?.title || '',
          thumbnail: meta?.thumbnail || '',
          lang: targetLanguage || 'ja',
          updatedAt: Date.now(),
        };
        // Mark finished if within 60s of end
        if (duration > 0 && t >= duration - 60) {
          entry.position = duration; // treat as finished
        }
        localStorage.setItem('continueWatching', JSON.stringify(entry));
        // Per-video position (last 50 videos) - reopening one offers to resume
        const positions = readVideoPositions();
        positions[videoUrl] = { p: Math.floor(entry.position), d: Math.floor(duration), at: Date.now() };
        const urls = Object.keys(positions);
        if (urls.length > 50) {
          urls.sort((a, b) => positions[a].at - positions[b].at).slice(0, urls.length - 50).forEach((u) => delete positions[u]);
        }
        localStorage.setItem(VIDEO_POSITIONS_KEY, JSON.stringify(positions));
      } catch {}
    }
    
    // Slow replay (shadowing): after one 0.75× pass of the line, restore the
    // speed and pause - the learner's turn to repeat it. Seeking away
    // cancels it.
    const prevT = lastProgressTRef.current;
    lastProgressTRef.current = t;
    const slow = slowReplayRef.current;
    if (slow && isPlaying && (t >= slow.end - 0.1 || t < slow.start - 1)) {
      slowReplayRef.current = null;
      setSlowActive(false);
      setPlaybackRate(slow.restoreRate);
      // Pause only when the slow pass PLAYED into the line's end (small step
      // from inside the line) - a skip past it (next line, +5 s) just cancels.
      if (t >= slow.end - 0.1 && prevT >= slow.start - 0.5 && prevT < slow.end && t - prevT < 1) {
        setIsPlaying(false);
        return;
      }
    }

    // Repeat each line N times (shadowing). Runs before auto-pause, so with
    // both on, the pause comes after the last repetition.
    if (repeatLine > 1 && isPlaying && currentSubtitleIndex >= 0 && !isLooping && !abLoopActive && !slowReplayRef.current) {
      const cue = allTargetSubtitles[currentSubtitleIndex];
      if (cue) {
        const cueEnd = cue.offset + cue.duration + subOffset;
        if (t >= cueEnd - 0.15) {
          const r = repeatRef.current;
          const done = r.index === currentSubtitleIndex ? r.count : 0;
          if (done < repeatLine - 1) {
            repeatRef.current = { index: currentSubtitleIndex, count: done + 1 };
            playerRef.current?.seekTo(cue.offset + subOffset, "seconds");
            return;
          }
        }
      }
    }

    // Auto-pause: halt at the end of the active line, staying just inside the
    // cue so the text remains on screen while paused. The boundary ref stops
    // an immediate re-pause when the user resumes on the same line.
    if (autoPause && isPlaying && currentSubtitleIndex >= 0) {
      const cue = allTargetSubtitles[currentSubtitleIndex];
      if (cue) {
        const cueEnd = cue.offset + cue.duration + subOffset;
        if (t >= cueEnd - 0.15 && autoPauseBoundaryRef.current !== cueEnd) {
          autoPauseBoundaryRef.current = cueEnd;
          playerRef.current?.seekTo(Math.max(cue.offset + subOffset, cueEnd - 0.1), "seconds");
          setIsPlaying(false);
          return;
        }
      }
    }

    // Check A-B loop first (higher priority than single subtitle loop)
    // Only loop if the video is actually playing
    if (abLoopActive && abLoopStart !== null && abLoopEnd !== null && isPlaying) {
      if (t >= abLoopEnd) {
        playerRef.current?.seekTo(abLoopStart, "seconds");
        setAbLoopCount(prev => prev + 1);
        return; // Skip the rest of the update to avoid flicker
      }
    }
    
    // Check if we're in loop mode and need to loop back
    if (isLooping && loopSubtitleIndex >= 0 && isPlaying) {
      const loopSub = allTargetSubtitles[loopSubtitleIndex];
      if (loopSub) {
        const loopEnd = loopSub.offset + loopSub.duration + subOffset;
        // If we've reached the end of the looped subtitle, jump back to start
        if (t >= loopEnd) {
          playerRef.current?.seekTo(loopSub.offset + subOffset, "seconds");
          setLoopCount(prev => prev + 1);
          return; // Skip the rest of the update to avoid flicker
        }
      }
    }
    
    // Cue lookups run on subtitle time (video time minus the user's offset)
    const tc = t - subOffset;
    const rawJa = findActiveText("ja", tc) || "";
    const rawEn = findActiveText("en", tc) || "";

    const hasJapaneseSubs = (subtitlesTimedByLang?.ja?.length ?? 0) > 0;
    const hasEnglishSubs = (subtitlesTimedByLang?.en?.length ?? 0) > 0;

    const decodedJa = hasJapaneseSubs && rawJa ? he.decode(rawJa) : "";
    const decodedEn = hasEnglishSubs && rawEn ? he.decode(rawEn) : "";

    // Tracks without data keep their loading/empty status (the promotion
    // effect owns those); tracks with data enter 'playing' during playback.
    const play = (text: string) => (prev: SubtitleLine): SubtitleLine =>
      prev.status === 'playing' && prev.text === text ? prev : { text, status: 'playing' };
    if (hasJapaneseSubs) setJaLine(play(decodedJa));
    if (hasEnglishSubs) setEnLine(play(decodedEn));

    // Update current subtitle index
    const idx = findCurrentSubtitleIndex(tc);
    if (idx !== -1 && idx !== currentSubtitleIndex) {
      autoPauseBoundaryRef.current = null; // new line - arm auto-pause again
      repeatRef.current = { index: idx, count: 0 }; // new line - repeat it afresh
      setCurrentSubtitleIndex(idx);
      // Mark this subtitle as watched
      setWatchedSegments(prev => new Set(prev).add(idx));
    }
    
    // push current line into the store for tokenization flow
    if (decodedJa && hasJapaneseSubs) pushCurrentJa(decodedJa);
    // propagate to parent callback (pass target language subtitle as third arg)
    onSubtitleUpdate(decodedJa, decodedEn, decodedJa);
  };

  // Promote each track's status as subtitles load (possibly from cache):
  // track has data → 'ready' (unless already playing); no data → 'loading'
  // while the fetch runs, 'empty' once it completes. Messages themselves are
  // rendered by SubtitleStatusNote - never stored as subtitle text.
  useEffect(() => {
    const promote = (hasData: boolean) => (prev: SubtitleLine): SubtitleLine => {
      if (hasData) {
        return prev.status === 'playing' || prev.status === 'ready' ? prev : { text: '', status: 'ready' };
      }
      const next: SubtitleLineStatus = isLoadingSubtitles ? 'loading' : 'empty';
      return prev.status === next ? prev : { text: '', status: next };
    };
    setJaLine(promote((subtitlesTimedByLang?.ja?.length ?? 0) > 0));
    setEnLine(promote((subtitlesTimedByLang?.en?.length ?? 0) > 0));
  }, [isLoadingSubtitles, subtitlesTimedByLang?.en, subtitlesTimedByLang?.ja]);

  const handlePlayPause = () => setIsPlaying((p) => !p);
  // Ensure we mark start and reset timing baseline on manual toggle
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (isPlaying) {
      hasStartedRef.current = true;
      lastUpdateTimeRef.current = Date.now();
    }
  }, [isPlaying]);
  const handleSkip = (deltaSeconds: number) => {
    const next = Math.max(0, (playerRef.current?.getCurrentTime?.() || 0) + deltaSeconds);
    playerRef.current?.seekTo(next, "seconds");
  };

  const handleSkipBackward = React.useCallback(() => handleSkip(-5), []);
  const handleSkipForward = React.useCallback(() => handleSkip(5), []);

  // Subtitle navigation handlers
  const goToPreviousSubtitle = useCallback(() => {
    if (currentSubtitleIndex > 0) {
      const prevSub = allTargetSubtitles[currentSubtitleIndex - 1];
      if (prevSub) {
        playerRef.current?.seekTo(prevSub.offset + subOffset, "seconds");
        setIsPlaying(true);
      }
    }
  }, [currentSubtitleIndex, allTargetSubtitles, subOffset]);

  const goToNextSubtitle = useCallback(() => {
    if (currentSubtitleIndex < allTargetSubtitles.length - 1) {
      const nextSub = allTargetSubtitles[currentSubtitleIndex + 1];
      if (nextSub) {
        playerRef.current?.seekTo(nextSub.offset + subOffset, "seconds");
        setIsPlaying(true);
      }
    }
  }, [currentSubtitleIndex, allTargetSubtitles, subOffset]);

  const jumpToSubtitle = (index: number) => {
    if (index >= 0 && index < allTargetSubtitles.length) {
      const sub = allTargetSubtitles[index];
      if (sub) {
        playerRef.current?.seekTo(sub.offset + subOffset, "seconds");
        setIsPlaying(true);
      }
    }
  };

  // Loop control handlers
  const toggleLoopCurrentSubtitle = () => {
    if (isLooping) {
      // Stop looping
      setIsLooping(false);
      setLoopSubtitleIndex(-1);
      setLoopCount(0);
    } else {
      // Start looping current subtitle
      if (currentSubtitleIndex >= 0) {
        setIsLooping(true);
        setLoopSubtitleIndex(currentSubtitleIndex);
        setLoopCount(0);
        // Jump to start of current subtitle
        const currentSub = allTargetSubtitles[currentSubtitleIndex];
        if (currentSub) {
          playerRef.current?.seekTo(currentSub.offset + subOffset, "seconds");
          setIsPlaying(true);
        }
      }
    }
  };

  const replayCurrentSubtitle = useCallback(() => {
    if (currentSubtitleIndex >= 0) {
      const currentSub = allTargetSubtitles[currentSubtitleIndex];
      if (currentSub) {
        playerRef.current?.seekTo(currentSub.offset + subOffset, "seconds");
        setIsPlaying(true);
      }
    }
  }, [currentSubtitleIndex, allTargetSubtitles, subOffset]);

  // Shadowing: replay the current line once at 0.75×, then pause.
  const slowReplay = useCallback(() => {
    // Between lines, the line just heard - not the first line of the video.
    let idx = currentSubtitleIndex;
    if (idx < 0) {
      const now = (playerRef.current?.getCurrentTime?.() || 0) - subOffset;
      idx = 0;
      allTargetSubtitles.forEach((c, i) => { if (c.offset <= now && c.offset >= allTargetSubtitles[idx].offset) idx = i; });
    }
    const cue = allTargetSubtitles[idx];
    if (!cue) return;
    const start = cue.offset + subOffset;
    slowReplayRef.current = { start, end: start + cue.duration, restoreRate: slowReplayRef.current?.restoreRate ?? playbackRate };
    setSlowActive(true);
    setPlaybackRate(0.75);
    autoPauseBoundaryRef.current = null;
    playerRef.current?.seekTo(start, "seconds");
    setIsPlaying(true);
  }, [currentSubtitleIndex, allTargetSubtitles, subOffset, playbackRate]);

  // Save line: the line on screen as a card in the YouTube deck (a sentence
  // card - the word slot holds the line) with Undo, behind the line actions
  // button and both S keys. It replaced a local-only "save sentence" and a Shift+S that did nothing for
  // signed-out users and said "Saved to backend" when it worked.
  const [savedLineText, setSavedLineText] = useState<string | null>(null);
  const [savingLine, setSavingLine] = useState(false);
  const saveLine = useCallback(async () => {
    const line = targetLine;
    const originalSentence = line.text.trim();
    if (line.status !== 'playing' || !originalSentence) {
      showToast({ type: 'info', message: 'No line on screen yet', description: 'Play the video, then save the line you hear.', duration: 5000 });
      return;
    }
    if (!tokens.idToken || savingLine) return;
    // Japanese lines still feed Sentence analysis's "My sentences" (local list)
    try {
        const list = JSON.parse(localStorage.getItem('mySentences') || '[]');
        if (Array.isArray(list) && !list.includes(originalSentence)) {
          list.push(originalSentence);
          localStorage.setItem('mySentences', JSON.stringify(list));
        }
      } catch { /* storage blocked - the card still saves */ }
    // Prefer finalized URL from store, fallback to prop
    const { finalInputUrl, inputUrl } = useParserStore.getState();
    const resolvedVideoUrl = finalInputUrl || inputUrl || videoUrl || '';
    const langCode = 'jp';
    // Same card shape as the word card's Mine form: YouTube deck, thumbnail,
    // a link back to this moment, and the cue's own timing.
    const cue = currentSubtitleIndex >= 0 ? allTargetSubtitles[currentSubtitleIndex] : undefined;
    const vid = extractYouTubeVideoId(resolvedVideoUrl);
    // Video time, not subtitle time: the cue plus the learner's timing offset
    const startAt = cue ? cue.offset + subOffset : (playerRef.current?.getCurrentTime?.() || 0);
    const payload = {
      userId: user.sub, // required by backend; actual userId resolved from token
      difficulty: 'unknown',
      p_tag: 'sentence_mining',
      s_tag: 'youtube',
      lang: langCode,
      card_kind: 'sentence', // a whole line: never counted as a mined word
      sentences: [
        {
          sentence_original: originalSentence,
          sentence_simplified: '',
          sentence_romaji: '',
          sentence_english: currentEnglishSubtitle || '',
          sentence_audio: vid ? `https://www.youtube.com/watch?v=${vid}&t=${Math.floor(startAt)}s` : '',
          sentence_picture: vid ? `https://img.youtube.com/vi/${vid}/hqdefault.jpg` : '',
          videoUrl: resolvedVideoUrl,
          startTime: startAt,
          ...(cue ? { endTime: parseFloat((cue.offset + cue.duration + subOffset).toFixed(2)) } : {}),
        }
      ],
      vocabulary_audio: '',
      vocabulary_english: '',
      vocabulary_original: originalSentence, // a sentence card: the line is the "word"
      vocabulary_simplified: '',
      word_type: '',
      notes: '',
    };
    setSavingLine(true);
    try {
      const res = await makeAuthenticatedRequest('POST', '/f-api/v1/store-vocabulary-data', tokens.idToken, payload) as { id?: string; updated?: boolean } | undefined;
      setSavedLineText(originalSentence);
      if (res?.updated) {
        showToast({ type: 'success', message: 'This line is already in your deck', duration: 6000 });
        return;
      }
      useParserStore.getState().bumpSessionMined(1);
      notifyWordStatusWritten();
      const createdId = res?.id;
      showToast({
        type: 'success',
        message: 'Saved this line',
        description: 'Added to your YouTube deck in Flashcards.',
        duration: 7000,
        ...(createdId
          ? {
              actionLabel: 'Undo',
              onAction: () => {
                makeAuthenticatedRequest('DELETE', '/f-api/v1/text-parser-words', tokens.idToken, {
                  id: createdId, userId: user.sub, collectionName: 'vocabulary', p_tag: 'sentence_mining', s_tag: 'youtube',
                })
                  .then(() => {
                    useParserStore.getState().bumpSessionMined(-1);
                    setSavedLineText((t) => t === originalSentence ? null : t);
                    showToast({ type: 'info', message: 'Removed the line card', duration: 4000 });
                  })
                  .catch(() => showToast({ type: 'error', message: "Couldn't undo", description: 'Remove it from My Vocabulary instead.', duration: 8000 }));
              },
            }
          : {}),
      });
    } catch (err) {
      console.error('[SaveLine] failed:', err);
      showToast({ type: 'error', message: "Couldn't save this line", description: 'Please try again in a moment.', duration: 10000 });
    } finally {
      setSavingLine(false);
    }
  }, [user, tokens.idToken, targetLanguage, targetLine, currentEnglishSubtitle, videoUrl, currentSubtitleIndex, allTargetSubtitles, subOffset, savingLine, showToast]);

  // Current subtitle text for quick actions; real content only during playback
  const currentSubtitleText = targetLine.text;
  const isRealSubtitleText = targetLine.status === 'playing' && !!targetLine.text.trim();

  // Actionable empty-state for a missing English track - shown wherever the
  // English line would otherwise render an empty box. Offers the two real ways
  // to get English: AI translation and importing an .srt file.
  const renderEnglishEmpty = () => (
    <div className="flex flex-col items-center gap-2.5 py-4 text-center">
      <p className="text-sm text-gray-400 dark:text-nord4/60">No English subtitles for this video.</p>
      <div className="flex items-center gap-2 flex-wrap justify-center">
        <button
            type="button"
            onClick={() => subtitleTranslationStatus === 'failed' ? requestSubtitleTranslation(videoUrl) : setShowTranslateConfirm(true)}
            disabled={translationBusy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors disabled:opacity-60 disabled:cursor-wait bg-white dark:bg-nord1 border-gray-200 dark:border-nord3 text-gray-600 dark:text-nord4 hover:bg-violet-50 dark:hover:bg-[#b48ead]/10 hover:border-violet-200 dark:hover:border-[#b48ead]/30 hover:text-violet-700 dark:hover:text-[#b48ead]"
          >
            {translationBusy ? (
              <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>
            ) : (
              <SparklesIcon className="w-3.5 h-3.5" />
            )}
            <span>{translationBusy ? 'Translating…' : 'AI Translate'}</span>
          </button>
        <button
          type="button"
          onClick={() => openSubtitleTools()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors bg-white dark:bg-nord1 border-gray-200 dark:border-nord3 text-gray-600 dark:text-nord4 hover:bg-gray-50 dark:hover:bg-nord2 hover:text-gray-800 dark:hover:text-nord6"
        >
          <ArrowUpTrayIcon className="w-3.5 h-3.5" />
          <span>Import .srt</span>
        </button>
      </div>
    </div>
  );

  // AI-engine line: LLM-segmented words with hover glosses, click-to-open
  // word panel, and right-click status menu. Falls back to a clean line plus
  // job progress / guidance when this line has no segments yet.
  // Katakana → hiragana, so furigana that merely restates a kana word
  // (テレビ vs てれび) is treated as redundant and hidden.
  const kataToHira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

  // Always-visible status for long-running AI subtitle jobs. The Subtitles
  // chip only shows a tiny spinner (and is absent on phones), so without this
  // a user who starts Translate All / Segment All sees nothing happening.
  const activeJobCount =
    (subtitleTranslationStatus === 'queued' || subtitleTranslationStatus === 'processing' ? 1 : 0) +
    (subtitleSegmentationStatus === 'queued' || subtitleSegmentationStatus === 'processing' ? 1 : 0);
  const renderJobStrip = () => {
    const jobs: Array<{
      label: string;
      status: 'queued' | 'processing';
      queuePos: number | null;
      progress: { completed: number; total: number };
    }> = [];
    if (subtitleTranslationStatus === 'queued' || subtitleTranslationStatus === 'processing') {
      jobs.push({
        label: 'AI translation',
        status: subtitleTranslationStatus,
        queuePos: subtitleTranslationQueuePosition,
        progress: subtitleTranslationProgress,
      });
    }
    if (subtitleSegmentationStatus === 'queued' || subtitleSegmentationStatus === 'processing') {
      jobs.push({
        label: 'AI word segmentation',
        status: subtitleSegmentationStatus,
        queuePos: subtitleSegmentationQueuePosition,
        progress: subtitleSegmentationProgress,
      });
    }
    if (jobs.length === 0) return null;
    return (
      <div className="mb-1.5 space-y-1" role="status" aria-live="polite">
        {jobs.map((j) => {
          const pct = j.progress.total > 0 ? Math.round((j.progress.completed / j.progress.total) * 100) : 0;
          return (
            <div
              key={j.label}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-sky-50/80 dark:bg-[#88c0d0]/10 border border-sky-200/70 dark:border-[#88c0d0]/25 text-[11px] text-sky-800 dark:text-[#88c0d0]"
            >
              <svg className="animate-spin h-3 w-3 flex-shrink-0" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" /></svg>
              <span className="font-medium whitespace-nowrap">{j.label}</span>
              <span className="whitespace-nowrap opacity-80" suppressHydrationWarning>
                {j.status === 'queued'
                  ? j.queuePos ? `queued #${j.queuePos}` : 'queued…'
                  : j.progress.total > 0 ? `${j.progress.completed}/${j.progress.total} lines` : 'starting…'}
              </span>
              {j.status === 'processing' && j.progress.total > 0 ? (
                <span className="flex-1 min-w-[40px] h-1 rounded-full bg-sky-100 dark:bg-[#88c0d0]/20 overflow-hidden">
                  <span
                    className="block h-full bg-sky-500 dark:bg-[#88c0d0] rounded-full transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </span>
              ) : (
                <span className="flex-1" />
              )}
              <span className="whitespace-nowrap opacity-60 hidden sm:inline">runs in background - keep watching</span>
            </div>
          );
        })}
      </div>
    );
  };
  const renderAiLine = () => {
    if (currentSegmentWords && currentSegmentWords.length > 0) {
      return (
        <div className="py-1">
          <SubtitleLineFrame fontScale={engineScale} lang="ja">
            {withKinsoku(currentSegmentWords, (sw) => sw.word).map(({ item: w, index: i, leading, trailing }) => {
              // Surface form first, dictionary form fallback (行く colors 行った)
              const status = wordStatuses[w.word] || (w.lemma ? wordStatuses[w.lemma] : '') || '';
              const lineStatus = resolveLineStatus({ surface: w.word, dictionary: w.lemma, userStatus: status, knowledge: wordKnowledge, lang: 'ja' });
              const dictForm = w.lemma || w.word;
              // Furigana that merely restates a kana word (テレビ/てれび) is hidden.
              const reading = w.reading && (kataToHira(w.reading) !== kataToHira(w.word)) ? w.reading : '';
              return (
                <SubtitleWord
                  key={i}
                  surface={w.word}
                  reading={reading}
                  showReading={(showFurigana) && !(furiganaNewOnly && lineStatus === 'known')}
                  colorClass={getLineHighlight(lineStatus, jpColorScheme)}
                  status={status || null}
                  selected={i === aiLineTap.selectedIndex}
                  hint={aiHint.showHint && i === 0}
                  leading={leading}
                  trailing={trailing}
                  onPointerEnter={(e) => {
                    // Touch taps already open the word card; a bubble there
                    // would stick around with no pointerleave to clear it.
                    if (e.pointerType === 'touch') return;
                    const r = e.currentTarget.getBoundingClientRect();
                    setAiHoverTip({ word: w, x: r.left + r.width / 2, top: r.top, bottom: r.bottom });
                  }}
                  onPointerLeave={() => setAiHoverTip(null)}
                  onTap={() => {
                    aiLineTap.markTap(i);
                    aiHint.markTapped();
                    {
                      const segSentence = (currentSegmentWords ?? []).map(sw => ({ original: sw.word, dictionary: sw.lemma || sw.word, furigana: sw.reading, status: wordStatuses[sw.word] || '' }));
                      // gloss: the AI's in-context meaning, shown in the card's Dict tab
                      selectWord({ original: w.word, dictionary: dictForm, furigana: w.reading, status, gloss: w.translation } as any, segSentence);
                      recordLookup(w.word, dictForm, w.reading || '');
                    }
                  }}
                  onStatusMenu={(e) => aiStatusMenu.open(w.word, e)}
                />
              );
            })}
          </SubtitleLineFrame>
          {/* Hover translation - fixed to the viewport so the fixed-height line
              box can't clip it; flips under the word when there's no room above */}
          {aiHoverTip && (() => {
            const above = aiHoverTip.top >= 110;
            const half = Math.min(128, window.innerWidth / 2 - 8);
            const left = Math.min(Math.max(aiHoverTip.x, half + 8), window.innerWidth - half - 8);
            const tipDict = aiHoverTip.word.lemma || aiHoverTip.word.word;
            return (
              <div
                className={`fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg shadow-lg text-xs max-w-[16rem] animate-in fade-in-0 duration-150 ${
                  darkMode ? 'bg-[#3b4252] border border-[#4c566a] text-[#eceff4]' : 'bg-white border border-gray-200 text-gray-800'
                }`}
                style={{
                  left,
                  top: above ? aiHoverTip.top - 6 : aiHoverTip.bottom + 6,
                  transform: above ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
                }}
              >
                {aiHoverTip.word.reading && <span className={`block text-[10px] ${darkMode ? 'text-[#88c0d0]' : 'text-sky-600'}`}>{aiHoverTip.word.reading}</span>}
                {tipDict !== aiHoverTip.word.word && <span className={`block text-[10px] italic ${darkMode ? 'text-[#81a1c1]' : 'text-gray-400'}`}>{tipDict}</span>}
                <span className={`block font-medium ${darkMode ? 'text-[#d8dee9]' : 'text-gray-700'}`}>{aiHoverTip.word.translation}</span>
              </div>
            );
          })()}
          <WordStatusMenu
            menu={aiStatusMenu.menu}
            menuRef={aiStatusMenu.ref}
            onPick={(word, st) => {
              setWordStatus(word, st);
            }}
            onClose={aiStatusMenu.close}
          />
        </div>
      );
    }
    // No segments for this line - clean line + job status / guidance
    return (
      <div>
        {/* Queued/processing state lives in the shared job strip above the
            line area (renderJobStrip) - only failures render inline here. */}
        {subtitleSegmentationStatus === 'failed' && subtitleSegmentationError && (
          <div className="mb-2 p-2 rounded-lg border backdrop-blur-sm bg-red-50/80 dark:bg-[#bf616a]/10 border-red-200 dark:border-[#bf616a]/25">
            <div className="flex items-start gap-2">
              <XMarkIcon className="h-3.5 w-3.5 flex-shrink-0 mt-0.5 text-red-500 dark:text-[#bf616a]" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-red-700 dark:text-[#bf616a]">
                  {subtitleSegmentationError}
                </p>
                                  <button
                    onClick={() => { clearSubtitleSegmentation(); requestSubtitleSegmentation(videoUrl); }}
                    className="flex-shrink-0 mt-1 text-xs font-medium text-red-600 dark:text-[#bf616a] hover:text-red-800 dark:hover:text-[#d08770] underline"
                  >
                    Retry
                  </button>

              </div>
            </div>
          </div>
        )}
        {(
          showFurigana ? (
            <FuriganaConverterV2 japaneseSubtitle={displayedLineText} fontScale={engineScale} />
          ) : (
            <SubtitleDisplay variant="japanese" fontScale={engineScale}>
              {displayedLineText}
            </SubtitleDisplay>
          )
        )}
        {/* Why the AI line is plain, with the fix one tap away (the old copy
            pointed at a "Subtitles menu" that no longer exists). */}
        {(() => {
          const note = (text: React.ReactNode, action?: React.ReactNode) => (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-[#81a1c1]">
              <span>{text}</span>
              {action}
              <button type="button" onClick={() => setPhoneWordsMode('mecab')} className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                Use Quick instead
              </button>
            </div>
          );
          const linkCls = 'font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]';
          if (segmentBusy || subtitleSegmentationStatus === 'failed') return null;
          if (subtitleSegments && subtitleSegments.length > 0) {
            if (segmentationHasGaps) {
              return note(
                "AI missed this line.",
                <button type="button" onClick={() => requestSubtitleSegmentation(videoUrl)} className={linkCls}>Finish {subtitleSegmentationMissingLines} line{subtitleSegmentationMissingLines === 1 ? '' : 's'}</button>,
              );
            }
            // Segments exist but none match: the track changed since it was segmented.
            if (!isRealSubtitleText) return null;
            return note(
              "This line is not in the AI segmentation (the subtitles changed).",
              <button type="button" onClick={() => setShowSegmentConfirm(true)} className={linkCls}>Segment again</button>,
            );
          }
          return note(
            "AI word analysis has not run for this video yet.",
            <button type="button" onClick={() => setShowSegmentConfirm(true)} className={linkCls}>Run it now</button>,
          );
        })()}
      </div>
    );
  };

  // Quick actions hook (translate, grammar, LLM grammar)
  const {
    quickTranslation,
    isQuickTranslating,
    quickLlmGrammar,
    setQuickLlmGrammar,
    isLoadingQuickLlmGrammar,
    handleQuickTranslate,
    handleQuickLlmGrammar,
    resetQuickActions,
  } = useQuickActions({ currentSubtitleText, setIsPlaying });

  // Step through the speed presets with [ / ]
  const stepPlaybackRate = useCallback((direction: -1 | 1) => {
    const rates = [0.5, 0.75, 1, 1.25, 1.5, 2];
    setPlaybackRate(prev => {
      const idx = rates.indexOf(prev);
      const next = rates[Math.min(rates.length - 1, Math.max(0, (idx === -1 ? 2 : idx) + direction))];
      try { localStorage.setItem('ytPlaybackRate', String(next)); } catch {}
      return next;
    });
  }, []);

  // Keyboard shortcuts (extracted hook - also fixes duplicate ArrowLeft/Right bug)
  useKeyboardShortcuts({
    playerRef,
    setIsPlaying,
    goToPreviousSubtitle,
    goToNextSubtitle,
    replayCurrentSubtitle,
    saveCurrentSentence: saveLine,
    saveSentenceToBackend: saveLine,
    handleSkipBackward,
    handleSkipForward,
    showKeyboardHelp,
    setShowKeyboardHelp,
    stepPlaybackRate,
    toggleAutoPause,
    slowReplay,
    toggleFullscreen: () => toggleFullscreenRef.current(),
  });

  // A-B Loop handlers for shadowing practice
  const setPointA = () => {
    const currentTimeValue = playerRef.current?.getCurrentTime?.() || 0;
    setAbLoopStart(currentTimeValue);
    // If point B is already set and is before point A, clear it
    if (abLoopEnd !== null && abLoopEnd < currentTimeValue) {
      setAbLoopEnd(null);
    }
    setAbLoopCount(0);
  };

  const setPointB = () => {
    const currentTimeValue = playerRef.current?.getCurrentTime?.() || 0;
    // Only set point B if point A is set and B is after A
    if (abLoopStart !== null && currentTimeValue > abLoopStart) {
      setAbLoopEnd(currentTimeValue);
      setAbLoopCount(0);
    }
  };

  const clearAbLoop = () => {
    setAbLoopActive(false);
    setAbLoopStart(null);
    setAbLoopEnd(null);
    setAbLoopCount(0);
  };

  const toggleAbLoop = () => {
    if (abLoopStart !== null && abLoopEnd !== null) {
      if (abLoopActive) {
        // Deactivate loop but keep points and maintain current play state
        setAbLoopActive(false);
        // Don't change isPlaying state - let user control play/pause independently
      } else {
        // Activate loop and jump to start
        setAbLoopActive(true);
        setAbLoopCount(0);
        playerRef.current?.seekTo(abLoopStart, "seconds");
        // Only start playing if not already playing
        if (!isPlaying) {
          setIsPlaying(true);
        }
      }
    }
  };

  // Handle seeking from transcript panel
  const handleSeekFromTranscript = (time: number) => {
    // `time` is a cue start - shift it by the user's timing offset
    playerRef.current?.seekTo(time + subOffset, "seconds");
    setIsPlaying(true);
  };

  // Seek from the custom seekbar - keeps play/pause state, updates the UI
  // immediately, and re-arms auto-pause for wherever we land.
  const handleSeekBar = useCallback((seconds: number) => {
    autoPauseBoundaryRef.current = null;
    playerRef.current?.seekTo(seconds, "seconds");
    playhead.set(seconds);
  }, []);

  // ---- Phone: pinned player, title, word sheet, gestures ------------------
  const pinnedRef = useRef<HTMLDivElement>(null);
  const pinSentinelRef = useRef<HTMLDivElement>(null);
  const phoneLineRef = useRef<HTMLDivElement>(null);
  const desktopLineRef = useRef<HTMLDivElement>(null);

  // Long lines: the line area reserves room for the longest cue, but a cue
  // that still overflows it (word wrapping, the furigana band) is shrunk to
  // fit - its end used to hide in an inner scroll box nobody scrolls. Per
  // line, never below 70%; measured before paint, so there is no flash.
  const [lineFit, setLineFit] = useState<{ text: string; scale: number }>({ text: '', scale: 1 });
  const fitScale = lineFit.text === displayedLineText ? lineFit.scale : 1;
  // The caption box scrolls only when a line is genuinely too long (still
  // over by more than a few px at the smallest fit). Ruby text and underlines
  // poke 1-3px past the box on ordinary lines, and a scrollable box let them
  // nudge the line by a pixel - so the box clips by default.
  const [lineScrolls, setLineScrolls] = useState(false);
  const engineScale = lineFontScale * fitScale;
  useLayoutEffect(() => {
    const box = isPhone || immersive ? phoneLineRef.current : desktopLineRef.current;
    const inner = box?.firstElementChild as HTMLElement | null;
    if (!box || !inner || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      // Room for the line: its own box when that has a fixed height (desktop,
      // full-screen overlay); under the phone video, the caption stage minus
      // what shares it (the English line).
      const stage = immersive ? null : box.closest<HTMLElement>('[data-caption-stage]');
      let room = box.clientHeight;
      if (stage) {
        room = stage.clientHeight;
        for (const child of Array.from(stage.children)) if (child !== box) room -= (child as HTMLElement).offsetHeight;
      }
      const excess = inner.scrollHeight - room;
      setLineScrolls(excess > 4);
      // Any overflow past sub-pixel rounding shrinks the line: a 1-3px
      // overflow used to stay, and showed as a scrollbar that nudged by a pixel.
      if (excess <= 1) return;
      const over = inner.scrollHeight / Math.max(1, room);
      setLineFit((prev) => {
        const cur = prev.text === displayedLineText ? prev.scale : 1;
        const next = Math.max(0.7, Math.floor((cur / over) * 0.97 * 100) / 100);
        return next < cur ? { text: displayedLineText, scale: next } : prev;
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [displayedLineText, displayedEnText, isPhone, immersive, lineFontScale, phoneStageRem]);

  // Once the player pins to the top, the app bar slides away (html class read
  // by globals.css) so the pinned video can sit at top: 0 instead of hiding
  // its top 56px under the bar. Scrolling back up brings the bar back.
  useEffect(() => {
    const root = document.documentElement;
    if (!(isPhone || isTablet) || !videoUrl) {
      root.classList.remove('parser-watching');
      return;
    }
    let raf = 0;
    const update = () => {
      const el = pinSentinelRef.current;
      if (!el) return;
      // offsetHeight ignores the slide-away transform, so this stays stable.
      const barH = document.querySelector<HTMLElement>('[data-mobile-topbar]')?.offsetHeight ?? 0;
      root.classList.toggle('parser-watching', el.getBoundingClientRect().top < barH);
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    // No scroll anchoring: when the pinned caption grows, the browser would
    // shift the page to keep the transcript row still - sliding the playing
    // line under the player. The follow logic owns the scroll position.
    root.classList.add('parser-player');
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
      root.classList.remove('parser-watching');
      root.classList.remove('parser-player');
    };
  }, [isPhone, isTablet, videoUrl]);

  // Width of the phone line area drives the reserved height estimate.
  useEffect(() => {
    const el = phoneLineRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w > 0) setPhoneLineWidth((prev) => Math.abs(prev - w) < 8 ? prev : w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isPhone, zenMode, immersive]);

  // The desktop line's width drives its reserved height the same way.
  useEffect(() => {
    const el = desktopLineRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w > 0) setDeskLineWidth((prev) => Math.abs(prev - w) < 8 ? prev : w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isPhone, zenMode, immersive]);

  // Phone title row: the iframe reports title/channel only once the player
  // is ready, so fall back to YouTube's public oEmbed for the first paint.
  useEffect(() => {
    const known = videoMetadata[videoUrl]?.title;
    if (!isPhone || !videoUrl || (known && known !== 'Unknown Title')) return;
    const id = extractYouTubeVideoId(videoUrl);
    if (!id) return;
    let cancelled = false;
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => {
        if (cancelled || !d?.title) return;
        setVideoMetadata((prev) => {
          const cur = prev[videoUrl]?.title;
          if (cur && cur !== 'Unknown Title') return prev;
          return { ...prev, [videoUrl]: { title: d.title, author: d.author_name || '', thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, videoId: id } };
        });
      })
      .catch(() => { /* offline or blocked - the title fills in when the player is ready */ });
    return () => { cancelled = true; };
  }, [isPhone, videoUrl, videoMetadata]);

  // The resolved title names this video wherever it is counted (encounters,
  // coverage plans, the recap) - never the bare URL when a title is known.
  const resolvedTitle = videoMetadata[videoUrl]?.title;
  useEffect(() => {
    if (resolvedTitle && resolvedTitle !== 'Unknown Title') useParserStore.getState().setVideoTitle(resolvedTitle);
  }, [resolvedTitle]);

  // "Pause when I tap a word" - one policy for every engine and screen size
  // (it replaced per-engine "Pause on tap" toggles). Each tap pauses; closing the word card resumes playback if
  // a tap paused it.
  const showWordModal = useParserStore((s) => s.showWordModal);
  const clickedLine = useParserStore((s) => s.clickedLine);
  const [pauseOnWordTap, setPauseOnWordTap] = useState<boolean>(() => {
    try { return localStorage.getItem('ytPauseOnWordTap') !== 'false'; } catch { return true; }
  });
  const togglePauseOnWordTap = () => {
    setPauseOnWordTap((prev) => {
      try { localStorage.setItem('ytPauseOnWordTap', String(!prev)); } catch {}
      return !prev;
    });
  };
  const resumeAfterSheetRef = useRef(false);
  useEffect(() => {
    if (clickedLine) sessionLookupsRef.current.add(`${clickedLine.text}|${clickedLine.wordIndex}`);
    // The first-visit tip says "tap a word" - they just did.
    if (clickedLine && isPhone) dismissMiningOnboarding();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clickedLine]);
  useEffect(() => {
    if (!clickedLine || !pauseOnWordTap || !isPlaying) return;
    resumeAfterSheetRef.current = true;
    setIsPlaying(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clickedLine]);
  useEffect(() => {
    if (showWordModal || !resumeAfterSheetRef.current) return;
    resumeAfterSheetRef.current = false;
    setIsPlaying(true);
  }, [showWordModal]);
  // The learner resumed by hand with the card open: closing it must not then
  // override a later manual pause.
  useEffect(() => {
    if (isPlaying && showWordModal) resumeAfterSheetRef.current = false;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);
  // Same policy for the phone's "This line" sheet (grammar, AI explanation):
  // reading it pauses the video, closing it carries on.
  const [showLineSheet, setShowLineSheet] = useState(false);
  const resumeAfterLineSheetRef = useRef(false);
  const openLineSheet = () => {
    if (isPlaying) {
      resumeAfterLineSheetRef.current = true;
      setIsPlaying(false);
    }
    setShowLineSheet(true);
  };
  const closeLineSheet = useCallback(() => {
    setShowLineSheet(false);
    if (resumeAfterLineSheetRef.current) {
      resumeAfterLineSheetRef.current = false;
      setIsPlaying(true);
    }
  }, []);

  // Desktop: the word card opens in the right-hand column, in the
  // transcript's place - no overlay and no backdrop over the video. The old
  // side panel's backdrop ate the click on the next word: the card closed,
  // the video resumed, and a second click paused it again. The page renders
  // no side panel while this column hosts the card.
  const setWordCardInColumn = useParserStore((s) => s.setWordCardInColumn);
  const closeWordPanel = useParserStore((s) => s.closeWordPanel);
  const hasWordSelection = useParserStore((s) => Boolean(s.clickedWordDetails));
  // Only while the transcript column is showing: creating the column on a
  // tap would slide the video over on every word. Without it the card keeps
  // the overlay panel, whose backdrop passes word clicks through.
  const cardInColumn = !isPhone && !isTablet && !immersive && !isTranscriptExpanded && !zenMode && showTranscript && wordDetailsDisplay === 'sidebar';
  const columnCardOpen = cardInColumn && showWordModal && hasWordSelection;
  useEffect(() => { setWordCardInColumn(cardInColumn); }, [cardInColumn, setWordCardInColumn]);
  useEffect(() => () => setWordCardInColumn(false), [setWordCardInColumn]);

  // Line gestures: swipe for the next/previous line, hold to loop it. Swiping
  // back on the first line replays it rather than doing nothing.
  const lineGestures = useLineGestures({
    enabled: isPhone && !zenMode,
    onSwipeLeft: goToNextSubtitle,
    onSwipeRight: currentSubtitleIndex > 0 ? goToPreviousSubtitle : replayCurrentSubtitle,
    onLongPress: () => { if (currentSubtitleIndex >= 0) toggleLoopCurrentSubtitle(); },
  });

  // Tap the video (phone) = play/pause, with a brief centre icon so the tap
  // visibly registered. Only while YouTube's own controls are off - the layer
  // would otherwise swallow taps meant for them.
  const [tapFlash, setTapFlash] = useState<'play' | 'pause' | null>(null);
  const tapFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleVideoTap = () => {
    const next = !isPlaying;
    setIsPlaying(next);
    setTapFlash(next ? 'play' : 'pause');
    if (tapFlashTimer.current) clearTimeout(tapFlashTimer.current);
    tapFlashTimer.current = setTimeout(() => setTapFlash(null), 600);
  };
  useEffect(() => () => { if (tapFlashTimer.current) clearTimeout(tapFlashTimer.current); }, []);

  // Full screen with subtitles (phone portrait): CSS stage everywhere, plus
  // real element fullscreen + a landscape lock where the browser allows it
  // (Android Chrome). iPhone Safari has neither for non-video elements.
  const enterImmersive = () => {
    setImmersiveRequested(true);
    // The whole document goes full screen, not just the stage: the word card
    // (sheet, modal, sidebar) lives outside the stage and would be invisible
    // inside element fullscreen.
    const el = document.documentElement as (HTMLElement & { webkitRequestFullscreen?: () => Promise<void> });
    try {
      const req = el?.requestFullscreen?.bind(el) ?? el?.webkitRequestFullscreen?.bind(el);
      req?.()
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape'))
        .catch(() => { /* not allowed - the CSS stage still applies */ });
    } catch { /* unsupported */ }
  };
  const exitImmersive = () => {
    setImmersiveRequested(false);
    try {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      (screen.orientation as ScreenOrientation & { unlock?: () => void })?.unlock?.();
    } catch { /* unsupported */ }
  };
  toggleFullscreenRef.current = () => immersiveRequested ? exitImmersive() : enterImmersive();
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setImmersiveRequested(false); };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  // The stage is fixed over the page; keep the page behind it from
  // scrolling (touch scroll chains to the document on iOS otherwise). The
  // lock sits on <html> so it never fights the word sheet's body lock.
  useEffect(() => {
    if (!immersive) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = prev; };
  }, [immersive]);
  useEffect(() => {
    if (!immersiveRequested) return;
    const onKey = (e: KeyboardEvent) => {
      // Escape closes an open sheet / card first, the stage only after
      if (e.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"]')) exitImmersive();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [immersiveRequested]);

  // Grammar chips for the next few cues, any engine - they show with the line
  useEffect(() => {
    if (allTargetSubtitles.length === 0) return;
    const from = Math.max(0, currentSubtitleIndex);
    prefetchLineGrammar(allTargetSubtitles.slice(from, from + 4).map((sub) => he.decode(sub.text)), targetLanguage);
  }, [currentSubtitleIndex, allTargetSubtitles, targetLanguage]);

  // Quick engines: warm the parse cache for the next few cues so each new
  // line is tappable on its first frame (Precise prefetches the same way).
  useEffect(() => {
    if (subMode !== 'tap' || effectiveSegmenter !== 'mecab' || allTargetSubtitles.length === 0) return;
    const from = Math.max(0, currentSubtitleIndex);
    prefetchLines(
      allTargetSubtitles.slice(from, from + 4).map((sub) => he.decode(sub.text)),
      targetLanguage,
      user?.sub,
    );
  }, [currentSubtitleIndex, allTargetSubtitles, subMode, effectiveSegmenter, targetLanguage, user?.sub]);

  // Escape closes the Translate / Segment confirm dialogs
  useEffect(() => {
    if (!showTranslateConfirm && !showSegmentConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setShowTranslateConfirm(false);
      setShowSegmentConfirm(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showTranslateConfirm, showSegmentConfirm]);

  // Stable seek for the phone transcript: its rows are memoized, and the
  // player re-renders ~4×/s during playback.
  const jumpToSubtitleRef = useRef(jumpToSubtitle);
  jumpToSubtitleRef.current = jumpToSubtitle;
  const seekTranscriptLine = useCallback((i: number) => jumpToSubtitleRef.current(i), []);

  // Explain · Grammar/Patterns · Translate for the live line, with inline
  // results. Desktop: under the subtitle stack. Phone: inside the current
  // transcript row, so the actions stay next to the line while the
  // transcript follows playback.
  // Line-actions "Breakdown": the full ichiran analysis of a line - the
  // Precise engine's old "Analysis" button, now for every engine.
  const [breakdownSentence, setBreakdownSentence] = useState<string | null>(null);
  // Quiet text buttons: the line is the focus, its tools sit beside it.
  // Active states (saved, explanation or translation open) keep their tint.
  const lineActionBtn = (tone: 'idle' | 'busy' | 'on', onTone = '') =>
    `inline-flex items-center gap-1 ${isPhone || isTablet ? 'min-h-[36px] px-2.5' : 'px-2 py-1'} rounded-md text-xs font-medium transition-colors active:scale-95 touch-manipulation ${
      tone === 'busy'
        ? 'text-gray-400 dark:text-[#81a1c1] cursor-wait'
        : tone === 'on'
          ? onTone
          // #6b7280 = gray-500, spelled out: text-parser.css brightens every
          // .text-gray-500 to nord4 in dark mode, and these stay muted.
          : 'text-[#6b7280] dark:text-[#81a1c1] hover:text-gray-800 dark:hover:text-[#eceff4] hover:bg-gray-100 dark:hover:bg-[#434c5e]'
    }`;
  const spinner = <svg className="animate-spin h-3.5 w-3.5" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>;
  const renderLineActionButtons = () => {
    const lineSaved = !!savedLineText && savedLineText === currentSubtitleText.trim();
    // Translate repeats the English line when one is on screen (or a tap
    // away, blurred) - offer it only when there is none to read.
    const englishOnScreen = lineEnMode !== 'hidden' && enLine.status === 'playing' && !!displayedEnText.trim();
    const showTranslate = !englishOnScreen || !!quickTranslation;
    return (
      <div className="flex items-center gap-0.5 flex-wrap">
        <button
          type="button"
          onClick={saveLine}
          disabled={savingLine}
          aria-pressed={lineSaved}
          className={lineActionBtn(savingLine ? 'busy' : lineSaved ? 'on' : 'idle', 'text-indigo-600 dark:text-[#88c0d0] bg-indigo-50 dark:bg-[#5e81ac]/30')}
          title="Save this line as a flashcard (S)"
        >
          {lineSaved ? <BookmarkSolidIcon className="w-3.5 h-3.5" /> : <BookmarkIcon className="w-3.5 h-3.5" />}
          <span>{savingLine ? 'Saving…' : lineSaved ? 'Saved' : 'Save line'}</span>
        </button>
        <button
          type="button"
          onClick={handleQuickLlmGrammar}
          disabled={isLoadingQuickLlmGrammar}
          className={lineActionBtn(isLoadingQuickLlmGrammar ? 'busy' : quickLlmGrammar ? 'on' : 'idle', 'text-violet-700 dark:text-[#b48ead] bg-violet-50 dark:bg-[#b48ead]/20')}
          title="AI Grammar Explanation"
        >
          {isLoadingQuickLlmGrammar ? spinner : <SparklesIcon className="w-3.5 h-3.5" />}
          <span>Explain</span>
        </button>
        <button
            type="button"
            onClick={() => { setIsPlaying(false); setBreakdownSentence(currentSubtitleText); }}
            className={lineActionBtn('idle')}
            title="Full word-by-word analysis of this line (ichiran)"
          >
            <Squares2X2Icon className="w-3.5 h-3.5" />
            <span>Breakdown</span>
          </button>
        {showTranslate && (
        <button
          type="button"
          onClick={handleQuickTranslate}
          disabled={isQuickTranslating}
          className={lineActionBtn(isQuickTranslating ? 'busy' : quickTranslation ? 'on' : 'idle', 'text-sky-700 dark:text-[#88c0d0] bg-sky-50 dark:bg-[#88c0d0]/20')}
          title="Quick Translate"
        >
          {isQuickTranslating ? spinner : <LanguageIcon className="w-3.5 h-3.5" />}
          <span>Translate</span>
        </button>
        )}
      </div>
    );
  };
  const renderLineActionResults = () => {
    // Tablets too: their caption stack is pinned, so a long explanation
    // scrolls inside its own box instead of growing the pinned unit.
    const centered = !isPhone;
    return (
      <>
      {/* Quick action results */}
      {(quickTranslation || quickLlmGrammar) && (
        <div className={`mt-2 space-y-2 ${centered ? 'max-w-2xl mx-auto max-h-56 overflow-y-auto text-left' : ''}`}>
          {quickTranslation && (
            <div className="pl-2.5 border-l-2 border-[#5e81ac]/40">
              <p className="text-sm text-gray-700 dark:text-nord4 leading-relaxed">{quickTranslation}</p>
            </div>
          )}
          {quickLlmGrammar && (
            <div className="pl-2.5 border-l-2 border-[#b48ead]/40">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-medium text-[#b48ead]">AI explanation</p>
                <button
                  onClick={() => setQuickLlmGrammar(null)}
                  className="p-0.5 rounded hover:bg-gray-100 dark:hover:bg-nord2 text-gray-400 dark:text-nord4/50 transition-colors"
                  title="Close"
                  aria-label="Close grammar explanation"
                >
                  <XMarkIcon className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="text-sm text-gray-700 dark:text-nord4 leading-relaxed prose prose-sm dark:prose-invert max-w-none prose-headings:text-base prose-headings:font-semibold prose-headings:mt-3 prose-headings:mb-1 prose-p:my-1 prose-ul:my-1 prose-li:my-0.5">
                <ReactMarkdown>{quickLlmGrammar}</ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      )}
      </>
    );
  };

  // Calculate video dimensions based on size setting
  // Desktop sizes the video by the screen's HEIGHT as well as its width: a
  // width-only 854px player put the subtitle line below the fold on a
  // 1366x768 laptop (line at 773px) and at the bottom edge at 1440x900. The
  // reserve is what must stay visible with it - page chrome and title above
  // (~160px), then seek bar, the caption stack (line, English, line tools)
  // and the controls row - so nobody scrolls to read the line they study.
  // The maths lives in features/parser/phoneStage (shared with the skeleton).
  const getVideoDimensions = () => ({
    width: '100%',
    maxWidth: desktopVideoMaxWidth(videoSize, deskCaptionRem),
    aspectRatio: '16/9',
  });

  const videoDimensions = getVideoDimensions();

  // One settings object for the phone sheet and the desktop popover - both
  // screens offer the same settings in the same order.
  const trackLabel = (t: { id: string; origin?: string | null }) =>
    t.id === 'youtube'
      ? t.origin === 'auto' ? 'YouTube · auto-generated' : t.origin === 'native' ? 'YouTube · native' : 'YouTube'
      : t.id === 'whisper' ? 'Whisper AI'
      : t.id === 'uploaded' ? 'Uploaded file'
      : 'AI translation';
  const targetTracks = subtitleTracksByLang?.[targetLanguage] ?? [];
  const closeSettings = () => setShowPhoneSettings(false);
  const playerSettings: PlayerSettingsProps = {
    targetLanguage,
    wordsMode: phoneWordsMode,
    onWordsMode: setPhoneWordsMode,
    readings: !showFurigana ? 'off' : furiganaNewOnly ? 'new' : 'all',
    onReadings: (m) => {
      const on = m !== 'off';
      setShowFurigana(on);
      if (on) setFuriganaNewOnly(m === 'new');
    },
    colorScheme: jpColorScheme,
    onColorScheme: setJpColorScheme,
    nativeControls,
    onToggleNativeControls: toggleNativeControls,
    // Phones keep their own English-line mode (key phoneEnMode), desktop its own (ytEnMode)
    enMode: isPhone ? phoneEnMode : enMode,
    onEnMode: isPhone ? setPhoneEnModePersist : setEnModePersist,
    targetMode,
    onTargetMode: setTargetModePersist,
    fontScale: subtitleFontScale,
    onFontScale: setSubtitleFontScale,
    subOffset,
    onSubOffset: setSubOffsetPersist,
    playbackRate,
    onPlaybackRate: setPlaybackRatePersist,
    autoPause,
    onToggleAutoPause: toggleAutoPause,
    followPlayback,
    onToggleFollowPlayback: toggleFollowPlayback,
    pauseOnWordTap,
    onTogglePauseOnWordTap: togglePauseOnWordTap,
    repeatLine,
    onRepeatLine: setRepeatLinePersist,
    ab: {
      start: abLoopStart,
      end: abLoopEnd,
      active: abLoopActive,
      count: abLoopCount,
      onSetA: setPointA,
      onSetB: setPointB,
      onToggle: toggleAbLoop,
      onClear: clearAbLoop,
    },
    onFullscreen: immersive ? null : () => { closeSettings(); enterImmersive(); },
    tracks: targetTracks.map((t) => ({ id: t.id, label: trackLabel(t) })),
    activeTrackId: activeTrackByLang?.[targetLanguage] ?? null,
    onSelectTrack: (id) => selectSubtitleTrack(videoUrl, targetLanguage, id as SubtitleTrackId),
    enTracks: (subtitleTracksByLang?.en ?? []).map((t) => ({ id: t.id, label: trackLabel(t) })),
    activeEnTrackId: activeTrackByLang?.en ?? null,
    onSelectEnTrack: (id) => selectSubtitleTrack(videoUrl, 'en', id as SubtitleTrackId),
    translate: (showTranslate || ((subtitlesTimedByLang?.en?.length ?? 0) > 0 && !(
      activeTrackByLang?.en === 'ai' || activeTrackByLang?.en === 'whisper' || englishSubtitleSource === 'ai' ||
      (whisperSubtitleActive && whisperActiveTask === 'translate')
    ))) ? {
      busy: translationBusy,
      label: subtitleTranslationStatus === 'queued'
        ? subtitleTranslationQueuePosition ? `Translation queued #${subtitleTranslationQueuePosition}` : 'Translation queued…'
        : subtitleTranslationStatus === 'processing' ? `Translating ${subtitleTranslationProgress.completed}/${subtitleTranslationProgress.total}`
        : subtitleTranslationStatus === 'failed' ? 'Retry AI translation'
        : showTranslate ? 'AI translate to English' : 'Re-translate English with AI',
      onClick: () => {
        if (subtitleTranslationStatus === 'failed') requestSubtitleTranslation(videoUrl);
        else setShowTranslateConfirm(true);
      },
    } : null,
    segment: showSegment ? {
      busy: segmentBusy,
      label: subtitleSegmentationStatus === 'queued'
        ? subtitleSegmentationQueuePosition ? `Segmentation queued #${subtitleSegmentationQueuePosition}` : 'Segmentation queued…'
        : subtitleSegmentationStatus === 'processing' ? `Segmenting ${subtitleSegmentationProgress.completed}/${subtitleSegmentationProgress.total}`
        : subtitleSegmentationStatus === 'failed' ? 'Retry Segment All'
        : segmentationHasGaps ? `Finish ${subtitleSegmentationMissingLines} line${subtitleSegmentationMissingLines === 1 ? '' : 's'}`
        : 'Segment all lines with AI',
      onClick: () => {
        if (subtitleSegmentationStatus === 'failed' || segmentationHasGaps) requestSubtitleSegmentation(videoUrl);
        else setShowSegmentConfirm(true);
      },
    } : null,
    ytCaptions,
    onToggleYtCaptions: toggleYtCaptions,
    onImportSrt: () => { closeSettings(); openSubtitleTools(); },
    onOpenTools: () => { closeSettings(); setShowToolsDrawer(true); },
    onOpenProgress: () => { closeSettings(); setShowProgressDashboard(true); },
    zenMode,
    onToggleZen: () => { closeSettings(); setZenMode(!zenMode); },
    ...(isPhone ? {} : {
      // Tablets always use the bottom sheet, so the choice is desktop-only
      ...(isTablet ? {} : { wordCardDisplay: wordDetailsDisplay, onWordCardDisplay: setWordDetailsDisplay }),
      videoSize,
      onVideoSize: setVideoSizePersist,
      onShortcuts: () => setShowKeyboardHelp((v) => !v),
    }),
  };
  const videoMenuProps = {
    onChangeVideo,
    onOpenTextReader,
    loggedIn: true,
    isSaved: isVideoSavedToLibrary,
    isSaving: isSavingToLibrary,
    saveMessage: saveToLibraryMessage,
    onSave: handleSaveToLibrary,
    shareCopied,
    onShare: handleShareLink,
    onRecap: openRecap,
  };
  const settingsBadge = (
    <SettingsBadge playbackRate={playbackRate} busy={translationBusy || segmentBusy} active={autoPause || !followPlayback || abLoopActive || repeatLine > 1 || subOffset !== 0} />
  );
  // Player clock (m:ss, h:mm:ss) for the seek bars and the title's duration -
  // the format every media player uses ("9m 13s" stays for prose, e.g. the
  // resume toast and the progress dashboard).
  const formatClock = (seconds: number) => {
    const t = Math.max(0, Math.floor(seconds || 0));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const sec = String(t % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };
  // The phone's one row of controls - in the bottom bar (portrait) or over
  // the full-screen stage.
  const renderPhoneControlsRow = () => (
    <div className="flex items-center justify-around">
      <button
        type="button"
        onClick={toggleLoopCurrentSubtitle}
        disabled={currentSubtitleIndex < 0}
        aria-pressed={isLooping}
        aria-label={isLooping ? `Stop looping this line (played ${loopCount} times)` : 'Loop this line'}
        className={`relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-colors disabled:opacity-30 ${
          isLooping
            ? 'text-amber-600 dark:text-[#ebcb8b] bg-yellow-50 dark:bg-[#ebcb8b]/20'
            : 'text-gray-500 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e]'
        }`}
      >
        <FaRedoAlt className="w-3.5 h-3.5" />
        {isLooping && loopCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-semibold leading-4 tabular-nums bg-amber-500 dark:bg-[#ebcb8b] text-white dark:text-[#2e3440]">{loopCount}</span>
        )}
      </button>
      {/* Shadowing: hear the line once more at 0.75×, then it pauses for you */}
      <button
        type="button"
        onClick={slowReplay}
        disabled={allTargetSubtitles.length === 0}
        aria-label="Replay this line slowly (0.75×)"
        title="Replay this line slowly (Shift+R)"
        className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[11px] font-semibold tabular-nums transition-colors disabled:opacity-30 ${
          slowActive
            ? 'text-amber-600 dark:text-[#ebcb8b] bg-yellow-50 dark:bg-[#ebcb8b]/20'
            : 'text-gray-500 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e]'
        }`}
      >
        Slow
      </button>
      <button
        type="button"
        onClick={goToPreviousSubtitle}
        disabled={currentSubtitleIndex <= 0}
        aria-label="Previous line"
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-gray-500 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e] disabled:opacity-30 transition-colors"
      >
        <FaStepBackward className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={handlePlayPause}
        aria-label={isPlaying ? 'Pause' : 'Play'}
        className="h-12 w-12 flex items-center justify-center rounded-full bg-gray-900 dark:bg-[#eceff4] hover:bg-gray-700 dark:hover:bg-white text-white dark:text-[#2e3440] active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] dark:focus-visible:ring-offset-[#2e3440]"
      >
        {isPlaying ? <FaPause className="w-4 h-4" /> : <FaPlay className="w-4 h-4 ml-0.5" />}
      </button>
      <button
        type="button"
        onClick={goToNextSubtitle}
        disabled={currentSubtitleIndex >= allTargetSubtitles.length - 1}
        aria-label="Next line"
        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-gray-500 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e] disabled:opacity-30 transition-colors"
      >
        <FaStepForward className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => setShowPhoneSettings(true)}
        aria-label="Playback and subtitle settings"
        className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-gray-500 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors"
      >
        <AdjustmentsHorizontalIcon className="w-5 h-5" />
        {settingsBadge}
      </button>
    </div>
  );

  const videoHeader = !zenMode && !immersive ? (
    <PhoneVideoHeader
      title={videoMetadata[videoUrl]?.title && videoMetadata[videoUrl]?.title !== 'Unknown Title' ? videoMetadata[videoUrl]?.title : undefined}
      channel={videoMetadata[videoUrl]?.author && videoMetadata[videoUrl]?.author !== 'Unknown Channel' ? videoMetadata[videoUrl]?.author : undefined}
      duration={videoDuration > 0 ? formatClock(videoDuration) : undefined}
      meta={phoneHeaderMeta}
      onOpenMenu={() => setShowPhoneVideoMenu(true)}
      menu={isPhone ? undefined : <VideoMenuPopover {...videoMenuProps} />}
    />
  ) : null;

  return (
    <div className={`${showTranscript && !isTranscriptExpanded ? 'flex flex-col lg:flex-row gap-4' : ''}`}>
      {/* Main video and controls section */}
      <div className={`${showTranscript && !isTranscriptExpanded ? 'flex-1 min-w-0' : 'w-full'}`}>
        {videoUrl && (
          <>
            {/* One-row video identity; everything that used to sit around the
                player (tabs, flags, help, URL form, Save/Share, footer links)
                is in its ⋮ menu. Tablet and desktop: above the video. Phones:
                under the pinned player (see below), like any video app - the
                video is the first thing on the page and never has to move. */}
            {!isPhone && videoHeader}
            {/* Scroll probe for the pinned state (phone, tablet) - see parser-watching */}
            <div ref={pinSentinelRef} aria-hidden="true" />

            {/* Sticky media unit (small screens): the video AND its playback controls
                stay pinned together while subtitles/word breakdowns scroll below, so
                prev/next-subtitle, loop and play/pause remain reachable. Phones pin
                at top: 0 (the app bar slides away while pinned); tablets sit under
                the h-12 AppHeader. Immersive (landscape phone / full screen) turns
                the same element into a fixed black stage - same DOM, so the
                YouTube iframe never remounts. */}
            <div
              ref={pinnedRef}
              className={immersive
                ? 'fixed inset-0 z-[60] bg-black overflow-hidden overscroll-none'
                : isPhone
                  // A hairline edge: the transcript scrolls under this block
                  ? 'sticky top-0 z-30 bg-gray-50 dark:bg-nord0 border-b border-gray-200/70 dark:border-[#4c566a]/50'
                  : 'max-lg:sticky max-lg:top-0 max-lg:z-30 max-lg:pb-1.5 md:max-lg:bg-gray-50 dark:max-lg:bg-nord0'}
            >
            {/* Video Player */}
            <div className={immersive
              ? 'absolute inset-0 flex items-center justify-center'
              : isPhone ? 'flex justify-center' : 'flex justify-center px-2 sm:px-0 mt-2 lg:mt-4 max-lg:pt-1.5'}>
              <div 
                className="relative w-full" 
                style={immersive
                  ? { width: 'min(100vw, calc(100dvh * 16 / 9))', aspectRatio: '16/9' }
                  : {
                      maxWidth: videoDimensions.maxWidth,
                      aspectRatio: videoDimensions.aspectRatio
                    }}
              >
                {/* Loading Overlay - only when there is no thumbnail to show */}
                {!isVideoReady && !videoId && (
                  <div className="absolute inset-0 flex items-center justify-center bg-gray-100 dark:bg-nord2 rounded-lg z-10">
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                      <p className="text-sm text-gray-600 dark:text-nord4 font-medium">Loading video...</p>
                    </div>
                  </div>
                )}
                
                {/* Thumbnail Overlay - from the first frame (the id is in the
                    URL), until playback starts. While the player is still
                    loading the play disc is dimmed and taps wait; it used to
                    be a spinner on a grey box that the thumbnail then replaced. */}
                {!hasStartedPlaying && videoId && (
                  <div 
                    className={`absolute inset-0 flex items-center justify-center z-20 group bg-gray-200 dark:bg-[#3b4252] rounded-lg ${isVideoReady ? 'cursor-pointer' : 'cursor-progress'}`}
                    onClick={() => {
                      if (!isVideoReady) return;
                      setIsPlaying(true);
                      setHasStartedPlaying(true);
                    }}
                  >
                    {/* YouTube Thumbnail */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img 
                      src={`https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`}
                      alt="Video thumbnail"
                      className="absolute inset-0 w-full h-full object-cover rounded-lg"
                      onError={(e) => {
                        // Fallback to standard quality if maxres not available
                        e.currentTarget.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
                      }}
                    />
                    {/* Soft veil, a little deeper on hover */}
                    <div className="absolute inset-0 bg-black/10 group-hover:bg-black/25 transition-colors rounded-lg"></div>
                    {/* Play button - a quiet frosted disc, not YouTube's red */}
                    <div className={`relative z-10 flex items-center justify-center w-16 h-16 rounded-full bg-white/90 text-[#2e3440] shadow-lg backdrop-blur-sm transform group-hover:scale-105 transition-[transform,opacity] duration-300 ${isVideoReady ? 'opacity-100' : 'opacity-60'}`}>
                      <svg className="w-7 h-7 ml-1" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </div>
                  </div>
                )}
                
                {/* key remounts the player when the URL changes - react-player
                    defers (and loses) a url change that arrives while the
                    previous player is still loading, which kept playing the
                    old video when the store held a stale finalInputUrl */}
                <ReactPlayer
                  key={videoUrl}
                  ref={playerRef}
                  url={videoUrl}
                  playing={isPlaying}
                  onReady={handleOnReady}
                  onProgress={handleOnProgress}
                  onPlay={() => { 
                    const start = pendingStartRef.current;
                    pendingStartRef.current = null;
                    if (start !== null && Math.abs((playerRef.current?.getCurrentTime?.() || 0) - start) > 2) {
                      // The IFrame API seek, not react-player's: that one pauses
                      // when it runs before the `playing` prop catches up.
                      playerRef.current?.getInternalPlayer()?.seekTo?.(start, true);
                      startReseekAtRef.current = Date.now();
                    }
                    setIsPlaying(true); 
                    setHasStartedPlaying(true);
                    try { localStorage.setItem('ytHasPlayed', 'true'); } catch {}
                    hasStartedRef.current = true; 
                    lastUpdateTimeRef.current = Date.now(); 
                    applyYtCaptions(ytCaptions);
                  }}
                  onPause={() => {
                    // The mobile player pauses itself after that first-play
                    // seek - resume instead of treating it as the learner's pause.
                    if (Date.now() - startReseekAtRef.current < 1500) {
                      startReseekAtRef.current = 0;
                      playerRef.current?.getInternalPlayer()?.playVideo?.();
                      return;
                    }
                    setIsPlaying(false);
                  }}
                  onEnded={handleEnded}
                  controls={nativeControls}
                  playbackRate={playbackRate}
                  progressInterval={250}
                  width="100%"
                  height="100%"
                  style={{ position: 'absolute', top: 0, left: 0 }}
                />

                {/* Phone: tap the video to play/pause. The iframe would eat
                    the tap otherwise; YouTube's own controls are off by
                    default (Settings restores them, and this layer with it). */}
                {(isPhone || immersive) && hasStartedPlaying && !nativeControls && (
                  <button
                    type="button"
                    onClick={handleVideoTap}
                    className="absolute inset-0 z-10 flex items-center justify-center bg-transparent [-webkit-tap-highlight-color:transparent]"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {tapFlash && (
                      <span className="flex items-center justify-center w-14 h-14 rounded-full bg-black/45 text-white animate-[parser-tap-flash_600ms_ease-out_forwards]">
                        {tapFlash === 'play' ? <FaPlay className="w-5 h-5 ml-0.5" /> : <FaPause className="w-5 h-5" />}
                      </span>
                    )}
                  </button>
                )}

                {/* (No language badge over the picture: the video is the one
                    thing on screen that must stay clean.) */}
              </div>
            </div>

            {/* Custom seekbar - the single seek surface (native YT controls are
                off by default). Width matches the video above. */}
            {/* Rendered before the player is ready too (an empty track): the
                row appearing later pushed the line and transcript down. */}
            {!zenMode && !immersive && (
              <div className={isPhone ? 'px-2' : 'flex justify-center px-2 sm:px-0 mt-1.5'}>
                <div className="w-full" style={isPhone ? undefined : { maxWidth: videoDimensions.maxWidth }}>
                  <PlayheadView playhead={playhead}>
                    {(now) => (
                      <PlayerSeekBar
                        currentTime={now}
                        duration={videoDuration}
                        onSeek={handleSeekBar}
                        formatTime={formatClock}
                        abStart={abLoopStart}
                        abEnd={abLoopEnd}
                      />
                    )}
                  </PlayheadView>
                </div>
              </div>
            )}

          {/* Phone: the subtitle lives directly under the video inside the pinned
              unit, so video + JA/KO + EN are visible at once. NO inner scroll -
              the page is the only scroll surface (avoids nested-scroll dizziness).
              No mode row either: words engine, furigana, English mode and size
              live in the settings sheet. Swipe the line for next/previous, hold
              it to loop. Immersive turns this block into the caption overlay
              (the `dark` class gives every child its light-on-dark palette). */}
          {!zenMode && (isPhone || immersive) && (
            <div
              className={immersive
                ? `dark text-[#eceff4] absolute inset-x-0 bottom-0 z-20 px-4 pt-10 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/90 via-black/70 to-transparent ${
                    // The word card overlays the stage's right edge - keep the
                    // line clear of it: desktop side panel (480px, max 90vw),
                    // landscape phone sheet (min(400px, 60vw)).
                    !showWordModal ? ''
                      : !isPhone ? (wordDetailsDisplay === 'sidebar' ? 'pr-[min(496px,90vw)]' : '')
                      : isPhoneLandscape ? 'pr-[calc(min(400px,60vw)+1rem)]' : ''
                  }`
                : 'px-2 pt-1'}
            >
              {/* Long-running AI job status (translation / segmentation).
                  Portrait hangs it under the pinned player instead (below):
                  in the flow here it pushed the line and the whole
                  transcript down when a job started, and back up when it
                  finished in the middle of a video. */}
              {immersive && renderJobStrip()}

              {/* Portrait: the caption stage. One fixed height (phoneStageRem)
                  with the line and its English centred in it - a cue of any
                  length changes the text and nothing else on the page. A
                  line too long for the stage is auto-fitted (fitScale), then
                  scrolls inside. The full-screen overlay keeps its own fixed
                  line height. touch-pan-y: horizontal swipes belong to the
                  line gestures - left to the browser, a swipe right on
                  Android Chrome navigated back off the page. */}
              <div
                data-caption-stage=""
                className={immersive ? '' : 'flex flex-col justify-center overflow-hidden'}
                style={immersive ? undefined : { height: `${phoneStageRem.toFixed(2)}rem` }}
              >
              <SubtitleLineProvider value={currentLineInfo}>
              <div
                ref={phoneLineRef}
                {...lineGestures}
                className={`relative flex flex-col w-full ${lineScrolls ? 'overflow-y-auto' : 'overflow-hidden'} [scrollbar-width:none] [&::-webkit-scrollbar]:hidden select-none touch-pan-y [-webkit-touch-callout:none] rounded-lg transition-shadow ${immersive ? '' : 'min-h-0'} ${isLooping ? 'ring-1 ring-amber-300/80 dark:ring-[#ebcb8b]/50' : ''}`}
                style={immersive ? { height: `${phoneLineAreaRem.toFixed(2)}rem` } : undefined}
              >
              {/* Under the video the line comes first, its English right below
                  it - one caption. Over the full-screen stage it sits on the
                  bottom edge like any subtitle (mt-auto; justify-end would clip
                  the top of an overflowing line). Tall content scrolls inside. */}
              <div className={`w-full ${immersive ? 'mt-auto' : ''} transition-[filter] duration-200 ${lineMaskClass}`} onClickCapture={lineMaskCapture}>
              {targetLine.status !== 'playing' && !isPreviewLine ? (
                <SubtitleStatusNote status={targetLine.status} lang={targetLanguage} />
              ) : subMode === 'tap' ? (
                effectiveSegmenter === 'ai' ? (
                  renderAiLine()
                ) : (effectiveSegmenter === 'ichiran' ? (
                  <IchiranCurrentSubtitle subtitle={displayedLineText} fontScale={engineScale} />
                ) : (
                  <JapaneseTextParser
                    inputText={displayedLineText}
                    inputMode="youtube"
                    hideColorPicker
                    standalone
                    fontScale={engineScale}
                    alwaysFurigana={showFurigana}
                  />
                ))
              ) : (showFurigana ? (
                <FuriganaConverterV2 japaneseSubtitle={displayedLineText} fontScale={engineScale} />
              ) : (
                <SubtitleDisplay variant="japanese" fontScale={engineScale}>
                  {displayedLineText}
                </SubtitleDisplay>
              ))}
              </div>
              {renderLineVeil(immersive)}
              </div>
              </SubtitleLineProvider>

              {/* English line - plain muted text, no card. Blurred mode keeps
                  the crutch out of sight until tapped (per line). */}
              {lineEnMode !== 'hidden' && (
                enLine.status === 'empty' ? (
                  !immersive && targetLine.status !== 'empty' && (
                    <p className="flex-shrink-0 px-2 text-center text-xs text-gray-400 dark:text-[#81a1c1] min-h-[2.75em] flex items-center justify-center gap-2 flex-wrap">
                      <span>No English track.</span>
                      <button
                          type="button"
                          onClick={() => subtitleTranslationStatus === 'failed' ? requestSubtitleTranslation(videoUrl) : setShowTranslateConfirm(true)}
                          disabled={translationBusy}
                          className="font-medium text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac] disabled:opacity-60"
                        >
                          {translationBusy ? 'Translating…' : 'Translate with AI'}
                        </button>
                    </p>
                  )
                ) : (
                  <p
                    role={lineEnMode === 'peek' ? 'button' : undefined}
                    tabIndex={lineEnMode === 'peek' ? 0 : undefined}
                    aria-label={lineEnMode === 'peek' && !enPeekRevealed ? 'Show the English line' : undefined}
                    onClick={lineEnMode === 'peek' ? () => setEnPeekRevealed((v) => !v) : undefined}
                    // Over the full-screen stage two rows keep the line steady
                    style={immersive ? { minHeight: '2.75em' } : undefined}
                    className={`flex-shrink-0 px-2 text-center leading-snug transition-[filter] duration-200 ${
                      lineFontScale <= 0.8 ? 'text-xs' : lineFontScale <= 1.2 ? 'text-sm' : lineFontScale <= 1.6 ? 'text-base' : 'text-xl'
                    } ${immersive ? 'text-white/85' : 'line-clamp-3 text-gray-500 dark:text-[#d8dee9]/85'} ${
                      lineEnMode === 'peek' && !enPeekRevealed ? 'blur-[5px] cursor-pointer select-none' : ''
                    }`}
                  >
                    {displayedEnText}
                  </p>
                )
              )}
              </div>

              {/* The line's tools: one fixed row, part of the pinned player.
                  Grammar notes, the AI explanation and translations open in a
                  sheet - nothing here ever changes height. */}
              {!immersive && (
                <PhoneLineTools
                  text={displayedLineText}
                  lang={targetLanguage}
                  enabled={isRealSubtitleText}
                  saved={!!savedLineText && savedLineText === currentSubtitleText.trim()}
                  saving={savingLine}
                  onSave={saveLine}
                  explaining={isLoadingQuickLlmGrammar}
                  explanation={quickLlmGrammar}
                  onExplain={handleQuickLlmGrammar}
                  translating={isQuickTranslating}
                  translation={quickTranslation}
                  // Per video, not per cue: the button must not come and go
                  // (and nudge its neighbours) as cues with and without
                  // English alternate. Offered when no English is shown.
                  onTranslate={lineEnMode === 'hidden' || enLine.status === 'empty' ? handleQuickTranslate : undefined}
                  onBreakdown={() => { setIsPlaying(false); setBreakdownSentence(currentSubtitleText); }}
                  onOpenSheet={openLineSheet}
                />
              )}
            </div>
          )}

          {/* Phone controls: one thumb row, play in the middle. Everything else
              (speed, auto-pause, A-B, English, engine, source, AI jobs, tools)
              is in the settings sheet; its button carries the non-default state
              so nothing active is ever invisible. Over the full-screen stage the
              row shows on top of the video while paused; in portrait it lives
              in the bottom bar (below). */}
          {!zenMode && immersive && (
            <div
              className={`dark absolute inset-x-0 top-0 z-20 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-8 bg-gradient-to-b from-black/90 via-black/70 to-transparent transition-opacity duration-200 ${
                // Before the first play the thumbnail's own play button is the one control.
                isPlaying || !hasStartedPlaying ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              {/* No title here - YouTube's paused overlay already shows it. */}
              {immersiveRequested && (
                <button
                  type="button"
                  onClick={exitImmersive}
                  className="min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-full text-white/80 hover:text-white"
                  aria-label="Exit full screen"
                >
                  <ArrowsPointingInIcon className="w-5 h-5" />
                </button>
              )}
              {renderPhoneControlsRow()}
              {isVideoReady && (
                <div className="mt-1">
                  <PlayheadView playhead={playhead}>
                    {(now) => (
                      <PlayerSeekBar
                        currentTime={now}
                        duration={videoDuration}
                        onSeek={handleSeekBar}
                        formatTime={formatClock}
                        abStart={abLoopStart}
                        abEnd={abLoopEnd}
                      />
                    )}
                  </PlayheadView>
                </div>
              )}
            </div>
          )}
          {/* Portrait phones: the controls sit in a bar fixed to the bottom
              edge, like a native player - the thumb's home, never moving - so
              the caption under the video can size to its line instead of
              reserving a dead zone for the longest one. Portaled to <body>:
              no ancestor can capture its fixed position. */}
          {!zenMode && isPhone && !immersive && typeof document !== 'undefined' && createPortal(
            <div className={darkMode ? 'dark' : ''}>
              <div
                data-player-bar=""
                className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200/80 dark:border-[#4c566a]/70 bg-white/85 dark:bg-[#3b4252]/90 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
              >
                {/* First-visit tip: floats above the bar. In the page flow it
                    appeared when the subtitles arrived and pushed the whole
                    transcript down. Gone for good once dismissed or once a
                    word has been tapped. */}
                {showMiningOnboarding && user && hasAnySubtitles && (
                  <div className="absolute inset-x-3 bottom-full mb-2 flex items-center gap-2 pl-3 pr-1 py-1 rounded-lg shadow-md ring-1 ring-gray-200/80 dark:ring-[#4c566a] bg-white/95 dark:bg-[#434c5e]/95 backdrop-blur-md">
                    <span className="flex-1 text-xs leading-snug text-gray-600 dark:text-[#d8dee9]">
                      Tap a word for its meaning. Swipe the line for next or previous, hold it to loop.
                    </span>
                    <button
                      type="button"
                      onClick={dismissMiningOnboarding}
                      className="flex-shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
                      aria-label="Dismiss tip"
                    >
                      <XMarkIcon className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <div className="max-w-md mx-auto px-3 py-1.5">{renderPhoneControlsRow()}</div>
              </div>
            </div>,
            document.body,
          )}

          {/* The current line and its English sit INSIDE the pinned unit, right
              under the video - the same order as phones (video, line,
              English, controls). On tablets the unit is sticky, and a line
              rendered below it slid under the video as soon as the learner
              scrolled; on desktop the controls used to sit between the video
              and the line the eye was reading. */}
          {!zenMode && !isPhone && !immersive && (
            <div className="hidden md:block pt-2">
              {/* Long-running AI job status (translation / segmentation) */}
              {renderJobStrip()}

              {/* Caption stack - the line, its English right under it, then its
                  tools - sits at the top of one reserved height (sized for this
                  video's longest cue, deskCaptionRem), right under the video:
                  the eye finds every new line in the same place, and cue length
                  never moves the controls below. */}
              <div data-caption-stack="" className="flex flex-col" style={{ minHeight: `${deskCaptionRem.toFixed(2)}rem` }}>
              <SubtitleLineProvider value={currentLineInfo}>
              <div
                ref={desktopLineRef}
                className={`relative flex flex-col ${lineScrolls ? 'overflow-y-auto' : 'overflow-hidden'} [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
                style={{ maxHeight: `${deskLineRem.toFixed(2)}rem` }}
              >
                {/* Tall content scrolls inside (and is auto-fitted first) */}
                <div
                  className={`w-full transition-[filter] duration-200 ${lineMaskClass}`}
                  onClickCapture={lineMaskCapture}
                  title={lineMasked && targetMode === 'peek' ? 'Click to show the line' : undefined}
                >
                {targetLine.status !== 'playing' && !isPreviewLine ? (
                  <SubtitleStatusNote status={targetLine.status} lang={targetLanguage} />
                ) : subMode === 'tap' ? (
                  effectiveSegmenter === 'ai' ? (
                    renderAiLine()
                  ) : (effectiveSegmenter === 'ichiran' ? (
                    <IchiranCurrentSubtitle subtitle={displayedLineText} fontScale={engineScale} />
                  ) : (
                    // standalone: parses without login (store thunk needs a
                    // userId) and keeps results local to this instance
                    <JapaneseTextParser
                      inputText={displayedLineText}
                      inputMode="youtube"
                      hideColorPicker
                      standalone
                      fontScale={engineScale}
                      alwaysFurigana={showFurigana}
                    />
                  ))
                ) : (showFurigana ? (
                  <FuriganaConverterV2 japaneseSubtitle={displayedLineText} fontScale={engineScale} />
                ) : (
                  <SubtitleDisplay variant="japanese" fontScale={engineScale}>
                    {displayedLineText}
                  </SubtitleDisplay>
                ))}
                </div>
                {renderLineVeil(false)}
              </div>
              </SubtitleLineProvider>

              {/* Whisper AI source badge + word-level seek for the target line */}
              {whisperSubtitleActive && (
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#5e81ac]/15 text-[#88c0d0] border border-[#5e81ac]/30">
                    <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 0 0 6-6v-1.5m-6 7.5a6 6 0 0 1-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 0 1-3-3V4.5a3 3 0 1 1 6 0v8.25a3 3 0 0 1-3 3Z" /></svg>
                    Whisper AI
                  </span>
                </div>
              )}
              {whisperSubtitleActive && (<PlayheadView playhead={playhead}>{(now) => {
                const lang = targetLanguage;
                const words = whisperWordsByLang?.[lang] ?? [];
                if (!words.length) return null;
                const subs = subtitlesTimedByLang?.[lang] ?? [];
                const tc = now - subOffset;
                const activeSub = subs.find((s) => tc >= s.offset && tc < s.offset + s.duration);
                if (!activeSub) return null;
                const activeWords = words.filter(
                  (w) => w.start >= activeSub.offset - 0.1 && w.start < activeSub.offset + activeSub.duration + 0.1
                );
                if (!activeWords.length) return null;
                return (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {activeWords.map((w, i) => (
                      <button
                        key={i}
                        onClick={() => playerRef.current?.seekTo(w.start + subOffset, 'seconds')}
                        className="px-1.5 py-0.5 rounded text-[11px] bg-[#3b4252] hover:bg-[#4c566a] text-[#d8dee9] border border-[#4c566a]/60 transition-colors cursor-pointer"
                        title={`Seek to ${w.start.toFixed(1)}s`}
                      >
                        {w.word}
                      </button>
                    ))}
                  </div>
                );
              }}</PlayheadView>)}

              {/* English line - stacked under the main line. Min-height fits
                  two EN lines at the current scale, so short/long
                  translations don't shift the layout below. */}
              {enMode !== 'hidden' && (
                <div className="mt-1 flex flex-col">
                  {enLine.status === 'empty' ? (
                    // Nothing to add when the main track is missing too
                    targetLine.status !== 'empty' ? renderEnglishEmpty() : null
                  ) : (
                    // Plain muted English, no card - same as the phone line
                    <p
                      role={enMode === 'peek' ? 'button' : undefined}
                      tabIndex={enMode === 'peek' ? 0 : undefined}
                      onClick={enMode === 'peek' ? () => setEnPeekRevealed((v) => !v) : undefined}
                      className={`text-center leading-snug text-gray-500 dark:text-[#d8dee9]/85 ${
                        subtitleFontScale <= 0.8 ? 'text-sm' : subtitleFontScale <= 1.2 ? 'text-base' : subtitleFontScale <= 1.4 ? 'text-lg' : 'text-xl'
                      } ${enMode === 'peek' && !enPeekRevealed ? 'blur-[5px] hover:blur-none transition-[filter] duration-150 cursor-pointer' : ''}`}
                      title={enMode === 'peek' ? 'Hover or click to reveal the translation' : undefined}
                    >
                      {displayedEnText}
                    </p>
                  )}
                  {/* Machine-made English says so (original subtitles need no label) */}
                  {(subtitlesTimedByLang?.en?.length ?? 0) > 0 && (
                    (whisperSubtitleActive && whisperActiveTask === 'translate') || englishSubtitleSource === 'ai'
                  ) && (
                    <p className="mt-0.5 text-center text-[10px] text-gray-400 dark:text-[#81a1c1]">
                      {whisperSubtitleActive && whisperActiveTask === 'translate'
                        ? 'Whisper AI translation'
                        : `AI translation${aiTranslationModel ? ` · ${aiTranslationModel}` : ''}`}
                    </p>
                  )}
                  {/* Whisper word-level seek for the English line */}
                  {whisperSubtitleActive && (<PlayheadView playhead={playhead}>{(now) => {
                    const enWords = whisperWordsByLang?.en ?? [];
                    if (!enWords.length) return null;
                    const enSubs = subtitlesTimedByLang?.en ?? [];
                    const tc = now - subOffset;
                    const activeSub = enSubs.find((s) => tc >= s.offset && tc < s.offset + s.duration);
                    if (!activeSub) return null;
                    const activeWords = enWords.filter(
                      (w) => w.start >= activeSub.offset - 0.1 && w.start < activeSub.offset + activeSub.duration + 0.1
                    );
                    if (!activeWords.length) return null;
                    return (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {activeWords.map((w, i) => (
                          <button
                            key={i}
                            onClick={() => playerRef.current?.seekTo(w.start + subOffset, 'seconds')}
                            className="px-1.5 py-0.5 rounded text-[11px] bg-[#3b4252] hover:bg-[#4c566a] text-[#d8dee9] border border-[#4c566a]/60 transition-colors cursor-pointer"
                            title={`Seek to ${w.start.toFixed(1)}s`}
                          >
                            {w.word}
                          </button>
                        ))}
                      </div>
                    );
                  }}</PlayheadView>)}
                  {/* AI Translation progress banner */}
                  {(subtitleTranslationStatus === 'queued' || subtitleTranslationStatus === 'processing') && (
                    <div className="mt-2 p-2.5 bg-amber-50/80 dark:bg-[#ebcb8b]/10 rounded-lg border border-amber-200 dark:border-[#ebcb8b]/25 backdrop-blur-sm">
                      <div className="flex items-center gap-2">
                        <svg className="animate-spin h-4 w-4 text-amber-600 dark:text-[#ebcb8b] flex-shrink-0" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-amber-800 dark:text-[#ebcb8b]">
                            AI translating subtitles to English...
                          </p>
                          {subtitleTranslationProgress.total > 0 && (
                            <div className="mt-1 flex items-center gap-2">
                              <div className="flex-1 h-1.5 bg-amber-100 dark:bg-[#ebcb8b]/20 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-amber-500 dark:bg-[#ebcb8b] rounded-full transition-all duration-300"
                                  style={{ width: `${Math.round((subtitleTranslationProgress.completed / subtitleTranslationProgress.total) * 100)}%` }}
                                />
                              </div>
                              <span className="text-[10px] text-amber-600 dark:text-[#ebcb8b]/80 tabular-nums whitespace-nowrap">
                                {subtitleTranslationProgress.completed}/{subtitleTranslationProgress.total}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                  {subtitleTranslationStatus === 'failed' && subtitleTranslationError && (
                    <div className="mt-2 p-2.5 rounded-lg border backdrop-blur-sm bg-red-50/80 dark:bg-[#bf616a]/10 border-red-200 dark:border-[#bf616a]/25">
                      <div className="flex items-center gap-2">
                        <XMarkIcon className="h-4 w-4 flex-shrink-0 text-red-500 dark:text-[#bf616a]" />
                        <p className="text-xs text-red-700 dark:text-[#bf616a]">
                          {subtitleTranslationError}
                        </p>
                                                  <button
                            onClick={() => { clearSubtitleTranslation(); requestSubtitleTranslation(videoUrl); }}
                            className="flex-shrink-0 text-xs font-medium text-red-600 dark:text-[#bf616a] hover:text-red-800 dark:hover:text-[#d08770] underline"
                          >
                            Retry
                          </button>

                      </div>
                    </div>
                  )}
                </div>
              )}
              {/* First-visit hint, under the English so the line and its
                  translation still read as one caption */}
              {isPreviewLine && firstVisit && (
                <p className="mt-1 text-center text-xs text-gray-400 dark:text-nord4/50">
                  First line preview - press Space or ▶ to start
                  {subMode === 'tap' ? ' · click any word for its meaning' : ''}
                </p>
              )}
              {/* Line tools: the grammar in this line and what you can do with
                  it, right under its English and above the player controls -
                  they sat below the controls, under the fold of a 900px
                  screen. Quiet text buttons; the line stays the focus. */}
              <LineGrammar
                text={displayedLineText}
                lang={targetLanguage}
                // mt-auto: the row sits on the bottom edge of the reserved
                // height, so a one-row or a three-row line leaves it in place
                className="mt-auto pt-2"
                center
                trailing={isRealSubtitleText ? renderLineActionButtons() : null}
              />
              {isRealSubtitleText && renderLineActionResults()}
              </div>
            </div>
          )}
          {/* Desktop controls: one row - transport on the left, line tools on
              the right. Speed, auto-pause, repeat, A-B, captions, tools, zen and
              shortcuts live in the settings popover: the same panel the phone
              sheet shows. */}
          {!zenMode && !isPhone && !immersive && (() => {
            const iconBtn = 'h-9 min-w-[36px] px-2 flex items-center justify-center rounded-lg text-gray-500 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#434c5e] disabled:opacity-30 disabled:cursor-not-allowed transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0]';
            return (
              <div className="yt-desk-controls mt-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-1">
                  <button type="button" onClick={goToPreviousSubtitle} disabled={currentSubtitleIndex <= 0} className={iconBtn} title="Previous line (←)" aria-label="Previous line">
                    <FaStepBackward className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={handleSkipBackward} className={`yt-narrow-hide ${iconBtn}`} title="Back 5 s (Shift+←)" aria-label="Back 5 seconds">
                    <FaBackward className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Play/Pause (Space)"
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    onClick={handlePlayPause}
                    className="h-10 w-10 mx-1 flex items-center justify-center rounded-full bg-gray-900 dark:bg-[#eceff4] hover:bg-gray-700 dark:hover:bg-white text-white dark:text-[#2e3440] active:scale-95 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] dark:focus-visible:ring-offset-[#2e3440]"
                  >
                    {isPlaying ? <FaPause className="w-4 h-4" /> : <FaPlay className="w-4 h-4 ml-0.5" />}
                  </button>
                  <button type="button" onClick={handleSkipForward} className={`yt-narrow-hide ${iconBtn}`} title="Forward 5 s (Shift+→)" aria-label="Forward 5 seconds">
                    <FaForward className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={goToNextSubtitle} disabled={currentSubtitleIndex >= allTargetSubtitles.length - 1} className={iconBtn} title="Next line (→)" aria-label="Next line">
                    <FaStepForward className="w-3.5 h-3.5" />
                  </button>
                  {allTargetSubtitles.length > 0 && (
                    <span className="yt-narrow-hide ml-1 text-xs text-gray-400 dark:text-[#81a1c1] tabular-nums">
                      {currentSubtitleIndex >= 0 ? currentSubtitleIndex + 1 : '–'}/{allTargetSubtitles.length}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={toggleLoopCurrentSubtitle}
                    disabled={currentSubtitleIndex < 0}
                    aria-pressed={isLooping}
                    title={isLooping ? `Stop looping (played ${loopCount}×)` : 'Loop this line (R replays it)'}
                    aria-label={isLooping ? 'Stop looping this line' : 'Loop this line'}
                    className={`relative ${iconBtn} ${isLooping ? '!text-amber-600 dark:!text-[#ebcb8b] bg-yellow-50 dark:bg-[#ebcb8b]/20' : ''}`}
                  >
                    <FaRedoAlt className="w-3.5 h-3.5" />
                    {isLooping && loopCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-semibold leading-4 tabular-nums bg-amber-500 dark:bg-[#ebcb8b] text-white dark:text-[#2e3440]">{loopCount}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={slowReplay}
                    disabled={allTargetSubtitles.length === 0}
                    title="Replay this line slowly, then pause (Shift+R)"
                    aria-label="Replay this line slowly (0.75×)"
                    className={`${iconBtn} text-[11px] font-semibold tabular-nums ${slowActive ? '!text-amber-600 dark:!text-[#ebcb8b] bg-yellow-50 dark:bg-[#ebcb8b]/20' : ''}`}
                  >
                    Slow
                  </button>
                  {/* Tablets always show the synced transcript below */}
                  {!isTablet && (
                  <button
                    type="button"
                    onClick={toggleTranscript}
                    aria-pressed={showTranscript}
                    title="Transcript"
                    aria-label="Toggle transcript"
                    className={`${iconBtn} ${showTranscript ? '!text-indigo-600 dark:!text-[#88c0d0] bg-indigo-50 dark:bg-[#5e81ac]/30' : ''}`}
                  >
                    <FiLayout className="w-4 h-4" />
                  </button>
                  )}
                  <button type="button" onClick={enterImmersive} className={iconBtn} title="Full screen with subtitles (F)" aria-label="Full screen with subtitles">
                    <ArrowsPointingOutIcon className="w-4 h-4" />
                  </button>
                  <PlayerSettingsPopover {...playerSettings} badge={settingsBadge} />
                </div>
              </div>
              </div>
            );
          })()}
          {/* Portrait phones: AI job status hangs from the pinned player's
              bottom edge, over the first pixels of the transcript - always
              in view, and it takes no room in the layout. */}
          {!zenMode && isPhone && !immersive && activeJobCount > 0 && (
            <div className="absolute inset-x-2 top-full z-10 mt-1.5 pointer-events-none rounded-md shadow-sm bg-gray-50/95 dark:bg-[#2e3440]/95 [&>div]:mb-0">
              {renderJobStrip()}
            </div>
          )}
          </div>
          {/* end sticky media unit */}

          {/* Phones: title, meta chips and the video menu under the player */}
          {isPhone && videoHeader}
          {isPhone && phoneNotices}

          {/* Loading indicators - placed directly before subtitles so users see them first */}
          {/* Desktop only: phones and tablets show the state in the caption
              and as placeholder rows in the transcript. */}
          {!zenMode && !isPhone && !isTablet && (loading || isLoadingSubtitles) && (
            <div className="flex justify-center my-2 text-gray-600 text-sm dark:text-[var(--nord4)]">
              <div className="flex items-center space-x-2">
                <span className="inline-block h-4 w-4 border-2 border-gray-300 border-t-[#5e81ac] rounded-full animate-spin dark:border-[var(--nord3)] dark:border-t-[#88c0d0]" />
                <span>Loading subtitles…</span>
              </div>
            </div>
          )}

          {/* Subtitle fetch error banner - non-intrusive dismissible message */}
          {!zenMode && subtitleFetchError && !isLoadingSubtitles && (
            <div className="my-2 mx-1">
              <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/50 text-amber-800 dark:text-amber-200">
                <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <div className="flex-1 text-sm">
                  <p className="font-medium">Subtitles unavailable</p>
                  <p className="mt-0.5 text-amber-700 dark:text-amber-300/80">
                    {subtitleFetchError}
                  </p>
                                      <div className="mt-2 flex items-center gap-3 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => { clearSubtitleError(); useParserStore.getState().fetchAndStoreSubtitles(videoUrl); }}
                        className="px-2.5 py-1 rounded-md bg-white/70 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700/60 hover:bg-white dark:hover:bg-amber-900/50 transition-colors"
                      >
                        Try again
                      </button>
                      <button type="button" onClick={() => openSubtitleTools()} className="underline underline-offset-2 hover:no-underline">
                        Import an .srt
                      </button>
                    </div>

                </div>
                <button
                  onClick={() => clearSubtitleError()}
                  className="flex-shrink-0 p-1 rounded-md hover:bg-amber-100 dark:hover:bg-amber-800/30 transition-colors"
                  aria-label="Dismiss error message"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Mining Onboarding Banner - shown once for new users (phones: the
              tip above the control bar) */}
          {!zenMode && !isPhone && showMiningOnboarding && user && !isLoadingSubtitles && subtitlesTimedByLang?.ja?.length > 0 && (
            <div className="mt-2 mx-1 flex items-center justify-between gap-2 px-3 py-1.5 rounded-md border border-gray-200 dark:border-nord3">
              <span className="text-xs text-gray-400 dark:text-nord4/60">
                Tip: click any word for its reading and meaning - Save turns it into a flashcard with this line.
              </span>
              <button
                onClick={dismissMiningOnboarding}
                className="flex-shrink-0 p-0.5 rounded hover:bg-gray-100 dark:hover:bg-nord2 text-gray-400 dark:text-nord4/50 transition-colors"
                aria-label="Dismiss"
              >
                <XMarkIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Zen Mode: minimal subtitle display */}
          {zenMode && (
            <div className="mt-4 px-2">
              <div className={`text-center py-6 px-4 rounded-xl ${
                darkMode ? 'bg-nord0/50' : 'bg-white/80'
              }`}>
                <div className="relative">
                <div className={`transition-[filter] duration-200 ${lineMaskClass}`} onClickCapture={lineMaskCapture}>
                {targetLine.status !== 'playing' && !isPreviewLine ? (
                  <SubtitleStatusNote status={targetLine.status} lang={targetLanguage} />
                ) : showFurigana ? (
                  <div style={{ fontSize: `${Math.max(subtitleFontScale * 1.5, 1.2)}rem` }}>
                    <FuriganaConverterV2
                      japaneseSubtitle={displayedLineText}
                      fontScale={Math.max(subtitleFontScale * 1.5, 1.2) / 1.125}
                    />
                  </div>
                ) : (
                  <p
                    key={displayedLineText}
                    lang={targetLanguage}
                    className={`subtitle-cjk subtitle-line-enter leading-relaxed ${
                      darkMode ? 'text-nord6' : 'text-gray-800'
                    }`}
                    style={{ fontSize: `${Math.max(subtitleFontScale * 1.5, 1.2)}rem` }}
                  >
                    {displayedLineText}
                  </p>
                )}
                </div>
                {renderLineVeil(false)}
                </div>
                {enMode !== 'hidden' && currentEnglishSubtitle && (
                  <p
                    onClick={enMode === 'peek' ? () => setEnPeekRevealed((v) => !v) : undefined}
                    className={`mt-3 text-sm ${
                      darkMode ? 'text-nord4' : 'text-gray-500'
                    } ${enMode === 'peek' && !enPeekRevealed ? 'blur-[5px] hover:blur-none transition-[filter] duration-150 cursor-pointer' : ''}`}
                  >
                    {currentEnglishSubtitle}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Subtitles views - Clean tabs with toolbar below */}
          <div className="mt-3">
            {/* (Desktop grammar chips and line actions live in the caption
                stack under the line; phones and tablets show them in the
                synced transcript's current row.) */}

            {/* Tools & Insights drawer - AI tools, analytics, and settings live
                here so the default view stays minimal */}
            <ToolsDrawer
              open={showToolsDrawer}
              onClose={() => setShowToolsDrawer(false)}
              tabs={[
                {
                  id: 'ai',
                  label: 'AI Tools',
                  icon: <BoltIcon className="w-3.5 h-3.5" />,
                  content: (
                    <GptToolsList
                      text={subtitlesPlainTextByLang?.[targetLanguage] || ''}
                      lang={targetLanguage}
                    />
                  ),
                },
                {
                  id: 'insights',
                  label: 'Insights',
                  icon: <PresentationChartLineIcon className="w-3.5 h-3.5" />,
                  content: (
                    <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-nord6 mb-3 flex items-center gap-2">
                <ChartBarIcon className="h-4 w-4 text-indigo-500 dark:text-[#88c0d0]" />
                <span>Learning Analytics</span>
                <span className="text-[10px] text-gray-400 dark:text-nord4 font-normal ml-auto">Toggle sections below</span>
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {/* Japanese-only analytics buttons */}
                <button
                  onClick={() => setShowComprehensionScore(!showComprehensionScore)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showComprehensionScore
                      ? 'bg-indigo-50 dark:bg-[#5e81ac]/15 text-[#5e81ac] dark:text-[#88c0d0] ring-1 ring-[#5e81ac]/30 dark:ring-[#5e81ac]/30'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showComprehensionScore && <span className="text-[#5e81ac]">✓</span>} Comprehension Score
                </button>
                
                <button
                  onClick={() => setShowDifficultyLevel(!showDifficultyLevel)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showDifficultyLevel
                      ? 'bg-indigo-50 dark:bg-[#5e81ac]/15 text-[#5e81ac] dark:text-[#88c0d0] ring-1 ring-[#5e81ac]/30 dark:ring-[#5e81ac]/30'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showDifficultyLevel && <span className="text-[#5e81ac]">✓</span>} Difficulty Level
                </button>
                
                <button
                  onClick={() => setShowFullAnalysis(!showFullAnalysis)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showFullAnalysis
                      ? 'bg-indigo-50 dark:bg-[#5e81ac]/15 text-[#5e81ac] dark:text-[#88c0d0] ring-1 ring-[#5e81ac]/30 dark:ring-[#5e81ac]/30'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showFullAnalysis && <span className="text-[#5e81ac]">✓</span>} Full Analysis
                </button>
                
                {/* Grammar Detection - the whole video's grammar, every language */}
                <button
                  onClick={() => setShowGrammarDetection(!showGrammarDetection)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showGrammarDetection
                      ? 'bg-emerald-100 dark:bg-[#a3be8c]/20 text-emerald-700 dark:text-[#a3be8c] ring-1 ring-emerald-300 dark:ring-[#a3be8c]/40'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showGrammarDetection && <span className="text-emerald-500">✓</span>} Grammar
                </button>
                
                <button
                  onClick={() => setShowComprehensionSummary(!showComprehensionSummary)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showComprehensionSummary
                      ? 'bg-indigo-50 dark:bg-[#5e81ac]/15 text-[#5e81ac] dark:text-[#88c0d0] ring-1 ring-[#5e81ac]/30 dark:ring-[#5e81ac]/30'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showComprehensionSummary && <span className="text-[#5e81ac]">✓</span>} Comprehension
                </button>

                {/* Divider */}
                <div className="hidden sm:block w-px h-6 bg-gray-200 dark:bg-nord3 self-center mx-0.5" />

                {/* Subtitle Timeline - Works for both languages */}
                <button
                  onClick={() => setShowSubtitleTimeline(!showSubtitleTimeline)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showSubtitleTimeline
                      ? 'bg-sky-100 dark:bg-[#88c0d0]/20 text-sky-700 dark:text-[#88c0d0] ring-1 ring-sky-300 dark:ring-[#88c0d0]/40'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showSubtitleTimeline && <span className="text-sky-500">✓</span>} Timeline
                </button>

                {/* Japanese-only visualization buttons */}
                <button
                  onClick={() => setShowVocabFlow(!showVocabFlow)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showVocabFlow
                      ? 'bg-amber-100 dark:bg-[#ebcb8b]/20 text-amber-700 dark:text-[#ebcb8b] ring-1 ring-amber-300 dark:ring-[#ebcb8b]/40'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showVocabFlow && <span className="text-amber-500">✓</span>} Vocab Flow
                </button>

                <button
                  onClick={() => setShowWordCloud(!showWordCloud)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showWordCloud
                      ? 'bg-amber-100 dark:bg-[#ebcb8b]/20 text-amber-700 dark:text-[#ebcb8b] ring-1 ring-amber-300 dark:ring-[#ebcb8b]/40'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showWordCloud && <span className="text-amber-500">✓</span>} Word Cloud
                </button>

                <button
                  onClick={() => setShowWordHeatmap(!showWordHeatmap)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    showWordHeatmap
                      ? 'bg-amber-100 dark:bg-[#ebcb8b]/20 text-amber-700 dark:text-[#ebcb8b] ring-1 ring-amber-300 dark:ring-[#ebcb8b]/40'
                      : 'bg-gray-100 dark:bg-nord2 text-gray-600 dark:text-nord4 hover:bg-gray-200 dark:hover:bg-nord3'
                  }`}
                >
                  {showWordHeatmap && <span className="text-amber-500">✓</span>} Word Heatmap
                </button>
              </div>

              {/* Enabled analytics sections render below the toggles */}
              <div className="mt-4 space-y-4">

              {/* Comprehension Score - Current subtitle analysis (Japanese only) */}
              <div 
                className={`px-2 sm:px-4 transition-all duration-300 ease-in-out ${
                  hasAnySubtitles && showComprehensionScore
                    ? 'opacity-100 max-h-[2000px]' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {hasAnySubtitles && showComprehensionScore && (
                  <ComprehensionScore darkMode={darkMode} showDetailed={true} />
                )}
              </div>

              {/* Video JLPT Difficulty Summary (Japanese only) */}
              <div 
                className={`px-2 sm:px-4 transition-all duration-300 ease-in-out ${
                  hasAnySubtitles && showDifficultyLevel
                    ? 'opacity-100 max-h-[2000px]' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {hasAnySubtitles && showDifficultyLevel && (
                  <VideoJLPTSummary darkMode={darkMode} />
                )}
              </div>

              {/* Full Video JLPT Analysis (Japanese only) */}
              <div 
                className={`px-2 sm:px-4 transition-all duration-300 ease-in-out ${
                  hasAnySubtitles && subtitlesPlainTextByLang?.ja && showFullAnalysis
                    ? 'opacity-100 max-h-[3000px]' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {hasAnySubtitles && subtitlesPlainTextByLang?.ja && showFullAnalysis && (
                  <FullVideoJLPTAnalysis 
                    fullSubtitleText={subtitlesPlainTextByLang.ja}
                    timedSubtitles={subtitlesTimedByLang?.ja ?? []}
                    darkMode={darkMode}
                  />
                )}
              </div>

              {/* Grammar Detection */}
              <div 
                className={`px-2 sm:px-4 transition-all duration-300 ease-in-out ${
                  hasAnySubtitles && subtitlesPlainTextByLang?.ja && showGrammarDetection 
                    ? 'opacity-100' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {/* Japanese Grammar Detection - Only when Japanese is selected */}
                {hasAnySubtitles && subtitlesPlainTextByLang?.ja && showGrammarDetection && (
                  <VideoGrammarDetection 
                    fullSubtitleText={subtitlesPlainTextByLang.ja}
                    darkMode={darkMode}
                    onSeekToTimestamp={(seconds) => {
                      if (playerRef.current) {
                        playerRef.current.seekTo(seconds, 'seconds');
                      }
                    }}
                  />
                )}
              </div>

              {/* Video Comprehension Summary (Japanese only) */}
              <div 
                className={`px-2 sm:px-4 space-y-4 transition-all duration-300 ease-in-out ${
                  hasAnySubtitles && showComprehensionSummary
                    ? 'opacity-100 max-h-[2000px]' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {hasAnySubtitles && showComprehensionSummary && (
                  <>
                    <VideoComprehensionSummary darkMode={darkMode} compact={false} />
                    <JLPTLevelBreakdown darkMode={darkMode} compact={false} />
                  </>
                )}
              </div>

              {/* Subtitle Timeline */}
              <div 
                className={`px-2 sm:px-4 transition-all duration-300 ease-in-out ${
                  allTargetSubtitles.length > 0 && showSubtitleTimeline 
                    ? 'opacity-100 max-h-[2000px]' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {allTargetSubtitles.length > 0 && showSubtitleTimeline && (
                  <div className="bg-white dark:bg-nord1 rounded-lg shadow-sm border border-gray-200 dark:border-nord3 p-3">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-sm font-semibold text-gray-700 dark:text-nord6">
                        Subtitle Timeline
                      </h3>
                      <span className="text-xs text-gray-500 dark:text-nord4">
                        {currentSubtitleIndex + 1} / {allTargetSubtitles.length}
                      </span>
                    </div>
                    
                    {/* Progress bar showing overall video progress */}
                    <div className="relative h-2 bg-gray-200 dark:bg-nord2 rounded-full mb-3 overflow-hidden">
                      <PlayheadView playhead={playhead}>
                        {(now) => (
                          <div
                            className="absolute h-full bg-[#5e81ac] dark:bg-[#5e81ac] rounded-full transition-all duration-300"
                            style={{ width: `${videoDuration > 0 ? (now / videoDuration) * 100 : 0}%` }}
                          />
                        )}
                      </PlayheadView>
                    </div>

                    {/* Subtitle segments timeline */}
                    <div className="relative h-12 bg-gray-100 dark:bg-nord2 rounded-md overflow-hidden">
                      {allTargetSubtitles.map((sub, index) => {
                        const leftPercent = videoDuration > 0 ? (sub.offset / videoDuration) * 100 : 0;
                        const widthPercent = videoDuration > 0 ? (sub.duration / videoDuration) * 100 : 0;
                        const isWatched = watchedSegments.has(index);
                        const isCurrent = index === currentSubtitleIndex;

                        return (
                          <button
                            key={index}
                            onClick={() => jumpToSubtitle(index)}
                            className={`absolute h-full border-r border-gray-300 dark:border-nord3 transition-all hover:brightness-110 ${
                              isCurrent
                                ? 'bg-purple-500 dark:bg-purple-600 z-10'
                                : isWatched
                                ? 'bg-blue-400 dark:bg-[#88c0d0]'
                                : 'bg-gray-300 dark:bg-nord3 hover:bg-gray-400 dark:hover:bg-nord4'
                            }`}
                            style={{
                              left: `${leftPercent}%`,
                              width: `${Math.max(widthPercent, 0.5)}%`,
                            }}
                            title={`Jump to: ${he.decode(sub.text).substring(0, 50)}...`}
                          />
                        );
                      })}
                      
                      {/* Current time indicator */}
                      <PlayheadView playhead={playhead}>
                        {(now) => (
                          <div
                            className="absolute top-0 h-full w-0.5 bg-red-500 dark:bg-red-400 z-20 pointer-events-none"
                            style={{
                              left: `${videoDuration > 0 ? (now / videoDuration) * 100 : 0}%`,
                            }}
                          />
                        )}
                      </PlayheadView>
                      
                      {/* A-B Loop markers */}
                      {abLoopStart !== null && (
                        <div
                          className="absolute top-0 h-full w-1 bg-green-500 dark:bg-green-400 z-30 pointer-events-none"
                          style={{
                            left: `${videoDuration > 0 ? (abLoopStart / videoDuration) * 100 : 0}%`,
                          }}
                          title={`Point A: ${abLoopStart.toFixed(1)}s`}
                        >
                          <div className="absolute -top-1 left-0 w-0 h-0 border-l-4 border-r-4 border-t-8 border-l-transparent border-r-transparent border-t-green-500 dark:border-t-green-400"></div>
                          <div className="absolute -bottom-1 left-0 w-0 h-0 border-l-4 border-r-4 border-b-8 border-l-transparent border-r-transparent border-b-green-500 dark:border-b-green-400"></div>
                        </div>
                      )}
                      
                      {abLoopEnd !== null && (
                        <div
                          className="absolute top-0 h-full w-1 bg-blue-500 dark:bg-[#88c0d0] z-30 pointer-events-none"
                          style={{
                            left: `${videoDuration > 0 ? (abLoopEnd / videoDuration) * 100 : 0}%`,
                          }}
                          title={`Point B: ${abLoopEnd.toFixed(1)}s`}
                        >
                          <div className="absolute -top-1 left-0 w-0 h-0 border-l-4 border-r-4 border-t-8 border-l-transparent border-r-transparent border-t-blue-500 dark:border-t-[#88c0d0]"></div>
                          <div className="absolute -bottom-1 left-0 w-0 h-0 border-l-4 border-r-4 border-b-8 border-l-transparent border-r-transparent border-b-blue-500 dark:border-b-[#88c0d0]"></div>
                        </div>
                      )}
                      
                      {/* A-B Loop range highlight */}
                      {abLoopStart !== null && abLoopEnd !== null && (
                        <div
                          className="absolute top-0 h-full bg-yellow-200 dark:bg-yellow-500 opacity-30 z-[5] pointer-events-none"
                          style={{
                            left: `${videoDuration > 0 ? (abLoopStart / videoDuration) * 100 : 0}%`,
                            width: `${videoDuration > 0 ? ((abLoopEnd - abLoopStart) / videoDuration) * 100 : 0}%`,
                          }}
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between mt-2 text-xs text-gray-500 dark:text-nord4">
                      <span>
                        <PlayheadView playhead={playhead}>
                          {(now) => new Date(now * 1000).toISOString().substr(11, 8)}
                        </PlayheadView>
                      </span>
                      <span className="flex items-center gap-2 flex-wrap">
                        <span className="flex items-center gap-1">
                          <span className="w-3 h-3 bg-gray-300 dark:bg-nord3 rounded"></span>
                          Unwatched
                        </span>
                        <span className="flex items-center gap-1">
                          <span className="w-3 h-3 bg-blue-400 dark:bg-[#88c0d0] rounded"></span>
                          Watched
                        </span>
                        <span className="flex items-center gap-1">
                          <span className="w-3 h-3 bg-purple-500 dark:bg-purple-600 rounded"></span>
                          Current
                        </span>
                        {(abLoopStart !== null || abLoopEnd !== null) && (
                          <>
                            {abLoopStart !== null && (
                              <span className="flex items-center gap-1">
                                <span className="w-1 h-3 bg-green-500 dark:bg-green-400"></span>
                                A
                              </span>
                            )}
                            {abLoopEnd !== null && (
                              <span className="flex items-center gap-1">
                                <span className="w-1 h-3 bg-blue-500 dark:bg-[#88c0d0]"></span>
                                B
                              </span>
                            )}
                          </>
                        )}
                      </span>
                      <span>
                        {new Date(videoDuration * 1000).toISOString().substr(11, 8)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Vocab Flow Analytics (Japanese only) */}
              <div 
                className={`px-2 sm:px-4 transition-all duration-300 ease-in-out ${
                  showVocabFlow
                    ? 'opacity-100 max-h-[2000px]' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {showVocabFlow && (
                  <div className="bg-white dark:bg-nord1 rounded-lg shadow-sm border border-gray-200 dark:border-nord3 p-4">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-sm font-semibold text-gray-700 dark:text-nord6 flex items-center gap-2">
                        <ChartBarIcon className="h-4 w-4" />
                        Vocabulary Flow Analytics
                      </h3>
                      {onAnalyzeVocabulary && (
                        <button
                          onClick={onAnalyzeVocabulary}
                          disabled={isAnalyzing}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                            isAnalyzing
                              ? 'bg-gray-100 dark:bg-nord2 text-gray-400 dark:text-nord4 cursor-not-allowed'
                              : 'bg-[#5e81ac] dark:bg-[#5e81ac]/80 text-white hover:bg-[#81a1c1] dark:hover:bg-[#5e81ac]'
                          }`}
                        >
                          {isAnalyzing ? 'Analyzing...' : 'Refresh'}
                        </button>
                      )}
                    </div>
                    
                    {vocabAnalysisData ? (
                      <LearningStatusFlow
                        statusData={vocabAnalysisData.statusData}
                        jlptData={vocabAnalysisData.jlptData}
                        flows={vocabAnalysisData.flows}
                      />
                    ) : isAnalyzing ? (
                      <div className="flex items-center justify-center py-12 text-gray-500 dark:text-nord4">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#5e81ac] dark:border-[#5e81ac]"></div>
                        <span className="ml-3">Analyzing vocabulary...</span>
                      </div>
                    ) : (
                      <div className="text-center py-12 text-gray-500 dark:text-nord4">
                        <p className="text-sm">Click Refresh to analyze vocabulary distribution by JLPT level and learning status.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Word Cloud Visualization (Japanese only) */}
              <div 
                className={`px-2 sm:px-4 transition-all duration-300 ease-in-out ${
                  hasAnySubtitles && subtitlesPlainTextByLang?.ja && showWordCloud
                    ? 'opacity-100' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {hasAnySubtitles && subtitlesPlainTextByLang?.ja && showWordCloud && (
                    <WordCloudVisualization 
                      fullSubtitleText={subtitlesPlainTextByLang.ja}
                      darkMode={darkMode}
                    />
                )}
              </div>

              {/* Word Heatmap Visualization (Japanese only) */}
              <div 
                className={`px-2 sm:px-4 transition-all duration-300 ease-in-out ${
                  hasAnySubtitles && subtitlesPlainTextByLang?.ja && showWordHeatmap
                    ? 'opacity-100' 
                    : 'opacity-0 max-h-0 overflow-hidden'
                }`}
              >
                {hasAnySubtitles && subtitlesPlainTextByLang?.ja && showWordHeatmap && (
                    <WordHeatmapVisualization
                      fullSubtitleText={subtitlesPlainTextByLang.ja}
                      timedSubtitles={subtitlesTimedByLang?.ja ?? []}
                      darkMode={darkMode}
                    />
                )}
              </div>
              </div>
                    </div>
                  ),
                },
              ]}
            />

            {!zenMode && <KeyboardHelpPanel show={showKeyboardHelp} />}

            {/* Progress Tracking Dashboard - Slide-over panel */}
            <Transition show={!zenMode && showProgressDashboard}>
              {/* Backdrop */}
              <Transition.Child
                as="div"
                enter="transition-opacity duration-200 ease-out"
                enterFrom="opacity-0"
                enterTo="opacity-100"
                leave="transition-opacity duration-150 ease-in"
                leaveFrom="opacity-100"
                leaveTo="opacity-0"
                className="fixed inset-0 bg-black/30 dark:bg-black/50 z-[60]"
                onClick={() => setShowProgressDashboard(false)}
              />
              {/* Slide-over panel */}
              <Transition.Child
                as="div"
                enter="transition-transform duration-300 ease-out"
                enterFrom="translate-x-full"
                enterTo="translate-x-0"
                leave="transition-transform duration-200 ease-in"
                leaveFrom="translate-x-0"
                leaveTo="translate-x-full"
                className="fixed inset-y-0 right-0 z-[70] w-full sm:w-[420px] md:w-[480px] bg-white dark:bg-nord1 shadow-2xl overflow-y-auto"
              >
                <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-white dark:bg-nord1 border-b border-gray-200 dark:border-nord3">
                  <h2 className="text-sm font-semibold text-gray-800 dark:text-nord6 flex items-center gap-2">
                    <ChartBarIcon className="h-4 w-4 text-indigo-500 dark:text-[#88c0d0]" />
                    Learning Progress
                  </h2>
                  <button
                    onClick={() => setShowProgressDashboard(false)}
                    className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-nord2 transition-colors text-gray-500 dark:text-nord4"
                    aria-label="Close progress panel"
                  >
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </div>
                <div className="p-4">
                  <ProgressDashboard
                    videoUrl={videoUrl}
                    user={user}
                    idToken={tokens.idToken}
                    getVideoProgressData={getVideoProgressData}
                    formatTime={formatTime}
                    videoMetadata={videoMetadata}
                    accumulatedTimeRef={accumulatedTimeRef}
                    lastBackendSyncTimeRef={lastBackendSyncTimeRef}
                    lastUpdateTimeRef={lastUpdateTimeRef}
                    onForceRefresh={() => {
                      setShowProgressDashboard(false);
                      requestAnimationFrame(() => setShowProgressDashboard(true));
                    }}
                  />
                </div>
              </Transition.Child>
            </Transition>
          </div>

          {/* Phones and tablets: synced transcript under the pinned player -
              inside the player's containing block so the video stays pinned
              while the learner scrolls the whole transcript. (The desktop
              transcript column sat below the player's column on a tablet, so
              reading it scrolled the video away.) */}
          {(isPhone || isTablet) && !zenMode && !immersive && (
            <div className={isPhone ? '' : 'mt-3'}>
            <PhoneTranscript
              lines={allTargetSubtitles}
              enLines={subtitlesTimedByLang?.en ?? []}
              currentIndex={currentSubtitleIndex >= 0 ? currentSubtitleIndex : isPreviewLine ? 0 : -1}
              onSeekLine={seekTranscriptLine}
              targetLanguage={targetLanguage}
              enMode={lineEnMode}
              showFurigana={showFurigana}
              isPlaying={isPlaying}
              pinnedRef={pinnedRef}
              exportName={videoMetadata[videoUrl]?.title || videoId || 'transcript'}
              timeShift={subOffset}
              spoilerFrom={transcriptSpoilerFrom}
              aboveBar={isPhone && !immersive}
              loading={loading || isLoadingSubtitles}
              topInset={isPhone ? activeJobCount * 36 : 0}
              follow={followPlayback}
            />
            </div>
          )}
        </>
        )}
      </div>

      <SessionEndCard
        isOpen={!!endCard}
        onClose={closeEndCard}
        onWatchAgain={watchAgain}
        isPhone={isPhone}
        lang={targetLanguage}
        minutes={endCard?.minutes ?? 0}
        lookups={endCard?.lookups ?? 0}
        ended={endCard?.ended ?? true}
      />

      {(isPhone || immersive) && (
        <>
          <PhoneVideoMenu
            isOpen={showPhoneVideoMenu}
            onClose={() => setShowPhoneVideoMenu(false)}
            {...videoMenuProps}
          />
          <PhoneSettingsSheet
            isOpen={showPhoneSettings}
            onClose={() => setShowPhoneSettings(false)}
            {...playerSettings}
          />
          <PhoneLineSheet
            isOpen={showLineSheet}
            onClose={closeLineSheet}
            text={displayedLineText}
            en={displayedEnText}
            lang={targetLanguage}
            enabled={isRealSubtitleText}
            explaining={isLoadingQuickLlmGrammar}
            explanation={quickLlmGrammar}
            onExplain={handleQuickLlmGrammar}
            translating={isQuickTranslating}
            translation={quickTranslation}
          />
        </>
      )}

      {/* Right-hand column (desktop): the transcript - or the word card in
          its place while a word is open. The transcript stays mounted
          underneath (invisible), so it keeps its place for when the card
          closes. */}
      {!zenMode && !isPhone && !isTablet && showTranscript && (
        <div className={`${
          isTranscriptExpanded
            ? 'fixed inset-0 z-50 bg-white dark:bg-nord0'
            : 'relative w-full lg:w-96 xl:w-[26rem] flex-shrink-0 h-[50vh] lg:h-[calc(100vh-5rem)] lg:sticky lg:top-16 lg:self-start rounded-xl bg-white dark:bg-[#3b4252] ring-1 ring-gray-200/70 dark:ring-[#4c566a]/60 overflow-hidden'
        }`}>
          {columnCardOpen && (
            <div className="absolute inset-0 z-10">
              <WordAnalysisSidebar
                inline
                answerFirst
                isOpen
                isPinned={false}
                onClose={closeWordPanel}
                onRecentWordClick={(word, dictionary, furigana) =>
                  selectWord({ original: word, dictionary, furigana, status: 'unknown' } as any, [] as any)}
              />
            </div>
          )}
          <div className={`h-full ${columnCardOpen ? 'invisible' : ''}`}>
          <TranscriptPanel
            japaneseSubtitles={allTargetSubtitles}
            englishSubtitles={subtitlesTimedByLang?.en ?? []}
            currentIndex={displayedLineIndex}
            onSeek={handleSeekFromTranscript}
            isExpanded={isTranscriptExpanded}
            onToggleExpand={() => setIsTranscriptExpanded(!isTranscriptExpanded)}
            onClose={() => {
              setIsTranscriptExpanded(false);
              toggleTranscript();
            }}
            darkMode={darkMode}
            targetLanguage={targetLanguage}
            videoId={videoUrl}
            showFurigana={showFurigana}
            timeShift={subOffset}
            enMode={enMode}
            spoilerFrom={transcriptSpoilerFrom}
            loading={targetLine.status === 'loading'}
            follow={followPlayback}
          />
          </div>
        </div>
      )}

      {/* Zen Mode floating controls */}
      {zenMode && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2">
          {/* Furigana toggle - Japanese only */}
          <button
              onClick={() => setShowFurigana(!showFurigana)}
              className={`flex items-center gap-1.5 px-3 py-2.5 rounded-full shadow-lg border text-sm font-medium transition-all hover:scale-105 active:scale-95 backdrop-blur-sm ${
                showFurigana
                  ? 'bg-[#5e81ac]/90 dark:bg-[#5e81ac]/80 border-[#5e81ac] dark:border-[#5e81ac] text-white'
                  : 'bg-white/90 dark:bg-nord1/90 border-gray-200 dark:border-nord3 text-gray-700 dark:text-nord5 hover:bg-white dark:hover:bg-nord2'
              }`}
              title={showFurigana ? 'Hide furigana' : 'Show furigana'}
            >
              <span className="text-xs font-bold">あ</span>
              <span>{showFurigana ? 'On' : 'Off'}</span>
            </button>
          <button
            onClick={() => setZenMode(false)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg border text-sm font-medium transition-all hover:scale-105 active:scale-95 bg-white/90 dark:bg-nord1/90 backdrop-blur-sm border-gray-200 dark:border-nord3 text-gray-700 dark:text-nord5 hover:bg-white dark:hover:bg-nord2"
            title="Exit Zen Mode"
          >
            <EyeSlashIcon className="w-4 h-4" />
            <span>Exit Zen</span>
          </button>
        </div>
      )}

      <IchiranModal
        isOpen={breakdownSentence !== null}
        onClose={() => setBreakdownSentence(null)}
        sentence={breakdownSentence ?? ''}
      />

      {/* Confirmation Modal: Translate All Subtitles */}
      {showTranslateConfirm && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/50 dark:bg-black/70" onClick={() => setShowTranslateConfirm(false)} />
          <div className={`relative w-full max-w-md rounded-xl shadow-2xl p-6 ${darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white border border-gray-200'}`}>
            <div className="flex items-start gap-3 mb-4">
              <div className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${darkMode ? 'bg-[#5e81ac]/20' : 'bg-indigo-50'}`}>
                <SparklesIcon className={`w-5 h-5 ${darkMode ? 'text-[#88c0d0]' : 'text-indigo-600'}`} />
              </div>
              <div>
                <h3 className={`text-base font-semibold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                  Translate All Subtitles?
                </h3>
                <p className={`text-sm mt-1 ${darkMode ? 'text-[#d8dee9]/80' : 'text-gray-600'}`}>
                  This will translate <strong>every subtitle line</strong> in the entire video to English using AI.
                </p>
              </div>
            </div>
            <div className={`rounded-lg p-3 mb-4 ${darkMode ? 'bg-[#2e3440] border border-[#4c566a]' : 'bg-amber-50 border border-amber-200'}`}>
              <div className="flex items-start gap-2">
                <svg className={`w-4 h-4 flex-shrink-0 mt-0.5 ${darkMode ? 'text-[#ebcb8b]' : 'text-amber-500'}`} fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
                <div>
                  <p className={`text-xs font-medium ${darkMode ? 'text-[#ebcb8b]' : 'text-amber-700'}`}>
                    Long-running &amp; API-intensive
                  </p>
                  <p className={`text-xs mt-0.5 ${darkMode ? 'text-[#d8dee9]/60' : 'text-amber-600/80'}`}>
                    This can take several minutes depending on the video length and uses your OpenAI API key, which costs money.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowTranslateConfirm(false)}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                  darkMode
                    ? 'text-[#d8dee9] hover:bg-[#434c5e]'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowTranslateConfirm(false);
                  requestSubtitleTranslation(videoUrl);
                }}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                  darkMode
                    ? 'bg-[#5e81ac] text-white hover:bg-[#81a1c1]'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700'
                }`}
              >
                Start Translation
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Segment All Subtitles */}
      {showSegmentConfirm && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/50 dark:bg-black/70" onClick={() => setShowSegmentConfirm(false)} />
          <div className={`relative w-full max-w-md rounded-xl shadow-2xl p-6 ${darkMode ? 'bg-[#3b4252] border border-[#4c566a]' : 'bg-white border border-gray-200'}`}>
            <div className="flex items-start gap-3 mb-4">
              <div className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${darkMode ? 'bg-[#5e81ac]/20' : 'bg-indigo-50'}`}>
                <LanguageIcon className={`w-5 h-5 ${darkMode ? 'text-[#88c0d0]' : 'text-indigo-600'}`} />
              </div>
              <div>
                <h3 className={`text-base font-semibold ${darkMode ? 'text-[#eceff4]' : 'text-gray-900'}`}>
                  Segment All Subtitles?
                </h3>
                <p className={`text-sm mt-1 ${darkMode ? 'text-[#d8dee9]/80' : 'text-gray-600'}`}>
                  This will segment <strong>every subtitle line</strong> in the entire video into individual clickable words with readings and translations.
                </p>
              </div>
            </div>
            <div className={`rounded-lg p-3 mb-4 ${darkMode ? 'bg-[#2e3440] border border-[#4c566a]' : 'bg-amber-50 border border-amber-200'}`}>
              <div className="flex items-start gap-2">
                <svg className={`w-4 h-4 flex-shrink-0 mt-0.5 ${darkMode ? 'text-[#ebcb8b]' : 'text-amber-500'}`} fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
                <div>
                  <p className={`text-xs font-medium ${darkMode ? 'text-[#ebcb8b]' : 'text-amber-700'}`}>
                    Long-running &amp; API-intensive
                  </p>
                  <p className={`text-xs mt-0.5 ${darkMode ? 'text-[#d8dee9]/60' : 'text-amber-600/80'}`}>
                    This can take up to 15 minutes for longer videos and uses your OpenAI API key, which costs money. Results are cached for future visits.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowSegmentConfirm(false)}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                  darkMode
                    ? 'text-[#d8dee9] hover:bg-[#434c5e]'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowSegmentConfirm(false);
                  requestSubtitleSegmentation(videoUrl);
                }}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                  darkMode
                    ? 'bg-[#5e81ac] text-white hover:bg-[#81a1c1]'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700'
                }`}
              >
                Start Segmentation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default YouTubeComponent;
