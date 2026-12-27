import { create } from 'zustand';
import type { InputMode, FontSize, ViewMode, WordDetails, Sentence, WordDetailsDisplay, TargetLanguage, SubLang, JpColorScheme } from './types';
import type { MiningLineInfo } from './miningContext';
import { parseStudyLang } from '@/lib/studyLang';
import * as cfg from './config';
import { notifyWordStatusWritten } from '@/features/familiarity/statusWrites';
import { vocabularyActivityLogger } from '@/utils/vocabularyActivityLogger';
import { makeAuthedRequest } from './auth';
import { pruneVideoCaches, touchVideoCache } from '@/lib/storageJanitor';
import type { VideoWordFreq } from '@/features/coverage/videoCoverage';
import SrtParser from 'srt-parser-2';

// A video can have several subtitle tracks for the same language - YouTube's
// own captions, a Whisper AI transcription, an uploaded .srt, an AI
// translation. They used to overwrite each other (both in the store and in
// their shared localStorage key), so generating Whisper meant losing YouTube's
// track. Every source now registers itself here instead, and exactly one per
// language is applied to subtitlesTimedByLang at a time.
export type SubtitleTrackId = 'youtube' | 'whisper' | 'uploaded' | 'ai';

/** Where a tapped word came from - see clickedLine. */
export type ClickedLine = MiningLineInfo & {
  text: string;
  wordIndex: number;
};

export type SubtitleLine = { text: string; duration: number; offset: number; lang: SubLang };

export type SubtitleTrack = {
  id: SubtitleTrackId;
  lines: SubtitleLine[];
  /** YouTube only: whether the track is human-made or machine-generated. */
  origin?: 'native' | 'auto' | null;
  /** AI translation only: which model produced it. */
  model?: string | null;
  /** Whisper only: word-level timestamps for click-to-seek. */
  words?: Array<{ word: string; start: number; end: number }>;
};

// Module-level counter to guard against stale subtitle fetch results.
// Each call to fetchAndStoreSubtitles increments this; when the async
// fetch resolves it checks whether its captured version still matches.
let _subtitleFetchVersion = 0;

// Words already lookup-logged this session (blueprint §5.5 - dictionary taps
// as a capture-only negative signal). One `lookup` event per word per session,
// so rapid re-selects (e.g. keyboard navigation through tokens) can't spam
// events - mirrors the revealedCards guard in useReviewSession.
const _loggedLookups = new Set<string>();

// A line tap (setClickedLine) arms this; the select* call made by the same
// tap consumes it into selectionFromTap. Every engine selects synchronously
// right after marking the tap, so a tap that selects nothing is disarmed at
// the end of its event and can never bind a later, unrelated selection.
let _tapArmed = false;
const consumeTap = () => {
  const armed = _tapArmed;
  _tapArmed = false;
  return armed;
};

// Local util: time string to seconds (00:00:00,100)
const timeToSeconds = (timeString: string): number => {
  const [time, ms] = timeString.split(',');
  const [hours, minutes, seconds] = time.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds + parseInt(ms || '0', 10) / 1000;
};

export type ParserState = {
  // UI
  viewMode: ViewMode;
  wordDetailsDisplay: WordDetailsDisplay;
  isSidebarPinned: boolean;
  fontSize: FontSize;
  darkMode: boolean;
  showFurigana: boolean;
  /** Subtitle lines: readings only over words you do not know yet. */
  furiganaNewOnly: boolean;
  activeToolId: string | null;
  showWordModal: boolean;
  /** The desktop video player hosts the word card in its own right-hand
      column (where the transcript sits), so the page renders no side panel. */
  wordCardInColumn: boolean;
  showShortcutsHelp: boolean;
  /** Anonymous user tried to save something (word status / flashcard) - offer a free account */
  showDisclaimer: boolean;
  showSubtitleInfo: boolean;
  showExamples: boolean;
  toolsUseDraft: boolean;
  
  // Subtitle parser toggles
  showIchiranParser: boolean;
  showMecabParser: boolean;
  jpColorScheme: JpColorScheme;

  // Zen Mode
  zenMode: boolean;

  // Input
  inputText: string;
  inputMode: InputMode;
  revisionCount: number;
  draftInputText: string;

  // Selection
  clickedWordDetails: WordDetails | null;
  clickedWordSentence: Sentence | null;
  /** The subtitle line a word was tapped in (any engine, JA or KO): drives
      the selected-word ring and gives mining the exact cue timing + English. */
  clickedLine: ClickedLine | null;
  /** The open word was selected by the tap that recorded clickedLine, so
      mining may trust that line even when the engine's sentence text differs
      from the cue (ichiran rewrites 「」 as ", AI segments drop quotes and
      readings). False for a word opened any other way (Recent list, EPUB). */
  selectionFromTap: boolean;
  /** Cards mined since this video loaded (end-of-video summary). */
  sessionMined: number;
  /** Coverage of the loaded video when it opened vs now (end-of-video summary). Raw vocab %. */
  videoCoverage: { url: string; startPct: number; pct: number } | null;
  /** Studied grammar points the header found in the video - the blend input,
      so the recap shows the same blended % as the header chip. */
  videoGrammar: { url: string; count: number } | null;
  /** The loaded video's title once the player (or oEmbed) reports it - the
      contentTitle for encounters, coverage and plans. '' until known. */
  videoTitle: string;
  /** The loaded video's word frequencies (dictionary forms), as the header
      coverage chip tokenized them - one tokenization for every reader.
      Keyed by URL and study language, so a language switch on the same URL
      never grades the previous language's words. */
  videoWordFreq: { url: string; lang: TargetLanguage; freq: VideoWordFreq } | null;
  hoveredWord: string | null;
  hoveredSentence: Sentence | null;
  
  // Media
  inputUrl: string;
  finalInputUrl: string;
  targetLanguage: TargetLanguage;
  subtitlesPlainTextByLang: Record<SubLang, string>;
  currentJapaneseSubtitle: string;
  subtitlesTimedByLang: Record<SubLang, Array<{ text: string; duration: number; offset: number; lang: SubLang; }>>;

  // Data
  parsedData: any | null;
  enhancedData: any | null;

  // Session
  userId: string;
  recentWords: Array<{ original: string; dictionary: string; furigana: string; ts: number }>;
  
  // Parse & error state
  isParsing: boolean;
  parseError: string | null;
  wordStatuses: Record<string, 'known' | 'unknown' | 'seen'>; // key: word original form (Japanese)
  
  // Subtitle loading state
  isLoadingSubtitles: boolean;
  subtitleFetchError: string | null;

  // AI Subtitle Translation
  subtitleTranslationJobId: string | null;
  subtitleTranslationStatus: 'idle' | 'queued' | 'processing' | 'completed' | 'failed';
  subtitleTranslationProgress: { completed: number; total: number };
  subtitleTranslationError: string | null;
  subtitleTranslationQueuePosition: number | null; // position in global queue (1 = next up)

  // English subtitle source tracking
  englishSubtitleSource: 'original' | 'ai' | null; // 'original' = from YouTube, 'ai' = AI translated
  aiTranslationModel: string | null; // e.g. 'gpt-4o-mini'

  // Per-language subtitle source metadata from backend (null = unknown/not yet loaded)
  subtitleSourceByLang: Record<SubLang, 'native' | 'auto' | null>;

  // Subtitle tracks - every source that loaded for this video, and which one
  // of them is currently applied per language (see SubtitleTrack above)
  subtitleTracksByLang: Record<SubLang, SubtitleTrack[]>;
  activeTrackByLang: Record<SubLang, SubtitleTrackId | null>;

  // Whisper subtitle tracking
  whisperSubtitleActive: boolean; // true when Whisper AI subtitles are currently loaded for the target language
  whisperActiveTask: 'transcribe' | 'translate' | null; // which Whisper task produced the active subtitles
  whisperWordsByLang: Record<SubLang, Array<{ word: string; start: number; end: number }>>;

  // AI Word Segmentation
  subtitleSegmentationJobId: string | null;
  subtitleSegmentationStatus: 'idle' | 'queued' | 'processing' | 'completed' | 'failed';
  subtitleSegmentationProgress: { completed: number; total: number };
  subtitleSegmentationError: string | null;
  subtitleSegmentationQueuePosition: number | null; // position in global queue (1 = next up)
  subtitleSegments: Array<{ lineIndex: number; text: string; words: Array<{ word: string; reading: string; translation: string; lemma?: string }> }> | null;
  aiSegmentationModel: string | null;
  subtitleSegmentationMissingLines: number; // lines left unsegmented after failures (0 = fully complete); rerun fills only these

  // Video control
  pauseVideoRequested: number; // Counter that increments to signal pause request
  initialVideoTime: number | null; // Initial timestamp to seek to when video loads
};

export type ParserActions = {
  // UI
  setViewMode: (mode: ViewMode) => void;
  setWordDetailsDisplay: (d: WordDetailsDisplay) => void;
  toggleSidebarPin: () => void;
  setFontSize: (s: FontSize) => void;
  toggleDarkMode: () => void;
  setShowFurigana: (v: boolean) => void;
  setFuriganaNewOnly: (v: boolean) => void;
  setActiveTool: (id: string | null) => void;
  openWordPanel: () => void;
  closeWordPanel: () => void;
  setWordCardInColumn: (v: boolean) => void;
  resetWordPanel: () => void;
  setClickedLine: (line: ClickedLine | null) => void;
  bumpSessionMined: (delta: number) => void;
  reportVideoCoverage: (url: string, pct: number) => void;
  /** Studied grammar points the header found in this video (blend input). */
  reportVideoGrammar: (url: string, count: number) => void;
  setVideoTitle: (title: string) => void;
  setVideoWordFreq: (url: string, lang: TargetLanguage, freq: VideoWordFreq | null) => void;
  setShowShortcutsHelp: (v: boolean) => void;
  setShowDisclaimer: (v: boolean) => void;
  setShowSubtitleInfo: (v: boolean) => void;
  setShowExamples: (v: boolean) => void;
  setToolsUseDraft: (v: boolean) => void;
  setShowIchiranParser: (v: boolean) => void;
  setShowMecabParser: (v: boolean) => void;
  setJpColorScheme: (scheme: JpColorScheme) => void;
  setZenMode: (v: boolean) => void;

  // Input
  setInputText: (text: string) => void;
  setInputMode: (mode: InputMode) => void;
  bumpRevision: () => void;
  setDraftInputText: (text: string) => void;
  commitDraftInput: () => void;

  // Selection
  selectWord: (details: WordDetails, sentence: Sentence, opts?: { openPanel?: boolean }) => void;
  hoverWord: (word: string | null) => void;
  hoverSentence: (sentence: Sentence | null) => void;
  
  // Media
  setYouTubeUrl: (url: string) => void;
  setFinalInputUrl: (url: string) => void;
  setTargetLanguage: (lang: TargetLanguage) => void;
  setUserId: (userId: string) => void;
  setCurrentJapaneseSubtitle: (line: string) => void;

  // Parse & error state
  setIsParsing: (v: boolean) => void;
  setParseError: (error: string | null) => void;
  setWordStatus: (wordOriginal: string, status: 'known' | 'unknown' | 'seen') => void;
  clearSubtitleError: () => void;
  setWhisperSubtitleActive: (active: boolean) => void;
  setWhisperActiveTask: (task: 'transcribe' | 'translate' | null) => void;
  setWhisperWordsByLang: (lang: SubLang, words: Array<{ word: string; start: number; end: number }>) => void;
  activateWhisperFromCache: (videoUrl: string, remember?: boolean) => void;
  deactivateWhisper: (videoUrl: string) => void;
  registerSubtitleTrack: (lang: SubLang, track: SubtitleTrack, activate?: boolean) => void;
  unregisterSubtitleTrack: (videoUrl: string, lang: SubLang, id: SubtitleTrackId) => void;
  /** `remember: false` applies a track without recording it as the user's choice. */
  selectSubtitleTrack: (videoUrl: string, lang: SubLang, id: SubtitleTrackId, remember?: boolean) => void;

  // Video control
  requestPauseVideo: () => void;
  setInitialVideoTime: (time: number | null) => void;
  clearInitialVideoTime: () => void;

  // AI Subtitle Translation
  requestSubtitleTranslation: (videoUrl: string) => Promise<void>;
  pollTranslationStatus: (jobId: string, videoUrl: string) => void;
  clearSubtitleTranslation: () => void;

  // AI Word Segmentation
  requestSubtitleSegmentation: (videoUrl: string) => Promise<void>;
  pollSegmentationStatus: (jobId: string, videoUrl: string) => void;
  clearSubtitleSegmentation: () => void;

  // Resume active jobs on page load / reconnect
  resumeSubtitleJobs: (videoUrl: string) => Promise<void>;

  // Thunks
  parseAndEnhance: (text: string, mode: InputMode) => Promise<void>;
  fetchAndStoreSubtitles: (videoUrl: string) => Promise<void>;
  updateWordStatus: (status: 'known' | 'unknown' | 'seen') => Promise<void>;
  addRecentWord: (original: string, dictionary: string, furigana: string) => void;
};

export const useParserStore = create<ParserState & ParserActions>((set, get) => ({
  // Helpers to hydrate from localStorage safely on client
  ...(typeof window !== 'undefined' && {
    // no-op spread to keep TS happy about typeof window guard
  }),
  
  // UI initial (with localStorage hydration where applicable)
  // UI initial
  viewMode: ((): 'text' | 'video' => {
    if (typeof window === 'undefined') return 'text';
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('type') === 'youtube' ? 'video' : 'text';
    } catch { return 'text'; }
  })(),
  wordDetailsDisplay: ((): any => {
    if (typeof window === 'undefined') return 'sidebar';
    try {
      return (window.localStorage.getItem('wordDetailsDisplay') as any) || 'sidebar';
    } catch { return 'sidebar'; }
  })(),
  isSidebarPinned: ((): boolean => {
    if (typeof window === 'undefined') return false;
    try {
      const stored = window.localStorage.getItem('sidebarPinned');
      return stored === null ? false : stored !== 'false';
    } catch { return false; }
  })(),
  fontSize: ((): any => {
    if (typeof window === 'undefined') return 'medium';
    try {
      return (window.localStorage.getItem('textParserFontSize') as any) || 'medium';
    } catch { return 'medium'; }
  })(),
  darkMode: ((): boolean => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('darkMode') === 'true';
    } catch { return false; }
  })(),
  showFurigana: ((): boolean => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem('showFurigana') !== 'false';
    } catch { return true; }
  })(),
  // Default: readings only over words you do not know yet - a reading over
  // a word you know is noise. Beginners see every reading anyway (every word
  // is new to them); an explicit "All words" choice is kept.
  furiganaNewOnly: ((): boolean => {
    if (typeof window === 'undefined') return true;
    try { return window.localStorage.getItem('furiganaNewOnly') !== 'false'; } catch { return true; }
  })(),
  activeToolId: null,
  showWordModal: false,
  wordCardInColumn: false,
  showShortcutsHelp: false,
  showDisclaimer: false,
  showSubtitleInfo: false,
  showExamples: false,
  toolsUseDraft: ((): boolean => {
    if (typeof window === 'undefined') return true;
    try { return window.localStorage.getItem('toolsUseDraft') !== 'false'; } catch { return true; }
  })(),
  
  // Subtitle parser toggles (default: ichiran on, mecab off for cleaner UI)
  showIchiranParser: ((): boolean => {
    if (typeof window === 'undefined') return true;
    try { return window.localStorage.getItem('showIchiranParser') !== 'false'; } catch { return true; }
  })(),
  showMecabParser: ((): boolean => {
    if (typeof window === 'undefined') return false;
    try { return window.localStorage.getItem('showMecabParser') === 'true'; } catch { return false; }
  })(),
  jpColorScheme: ((): JpColorScheme => {
    if (typeof window === 'undefined') return 'default';
    // "New words" is the default: highlight what there is to learn. A saved
    // choice (any known-word style) is kept.
    try { return (window.localStorage.getItem('jpColorScheme') as JpColorScheme) || 'focus'; } catch { return 'focus'; }
  })(),

  // Zen Mode
  zenMode: false,

  // Input
  inputText: '',
  inputMode: 'lyrics',
  revisionCount: 0,
  draftInputText: ((): string => {
    if (typeof window === 'undefined') return '';
    try { return window.localStorage.getItem('draftInputText') || ''; } catch { return ''; }
  })(),

  // Selection
  clickedWordDetails: null,
  clickedWordSentence: null,
  clickedLine: null,
  selectionFromTap: false,
  sessionMined: 0,
  videoCoverage: null,
  videoGrammar: null,
  videoTitle: '',
  videoWordFreq: null,
  hoveredWord: null,
  hoveredSentence: null,
  
  
  // Media
  inputUrl: '',
  finalInputUrl: '',
  targetLanguage: ((): TargetLanguage => {
    if (typeof window === 'undefined') return 'ja';
    try {
      return parseStudyLang(window.localStorage.getItem('targetLanguage')) ?? 'ja';
    } catch { return 'ja'; }
  })(),
  subtitlesPlainTextByLang: { ja: '', en: '' },
  currentJapaneseSubtitle: '',
  subtitlesTimedByLang: { ja: [], en: [] },

  // Data
  parsedData: null,
  enhancedData: null,

  // Session
  userId: '',
  recentWords: ((): Array<{ original: string; dictionary: string; furigana: string; ts: number }> => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem('recentWords');
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  })(),

  // Parse & error state
  isParsing: false,
  parseError: null,
  wordStatuses: ((): Record<string, 'known' | 'unknown' | 'seen'> => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('wordStatuses');
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  })(),

  // Video control
  pauseVideoRequested: 0,
  initialVideoTime: null,
  
  // Subtitle loading state
  isLoadingSubtitles: false,
  subtitleFetchError: null,

  // AI Subtitle Translation
  subtitleTranslationJobId: null,
  subtitleTranslationStatus: 'idle',
  subtitleTranslationProgress: { completed: 0, total: 0 },
  subtitleTranslationError: null,
  subtitleTranslationQueuePosition: null,

  // English subtitle source tracking
  englishSubtitleSource: null,
  aiTranslationModel: null,

  // Per-language subtitle source
  subtitleSourceByLang: { ja: null, en: null },
  subtitleTracksByLang: { ja: [], en: [] },
  activeTrackByLang: { ja: null, en: null },
  whisperSubtitleActive: false,
  whisperActiveTask: null,
  whisperWordsByLang: { ja: [], en: [] },

  // AI Word Segmentation
  subtitleSegmentationJobId: null,
  subtitleSegmentationStatus: 'idle',
  subtitleSegmentationProgress: { completed: 0, total: 0 },
  subtitleSegmentationError: null,
  subtitleSegmentationQueuePosition: null,
  subtitleSegments: null,
  aiSegmentationModel: null,
  subtitleSegmentationMissingLines: 0,

  // UI actions
  setViewMode: (mode) => set({ viewMode: mode }),
  setWordDetailsDisplay: (d) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('wordDetailsDisplay', d); } catch {}
    }
    return { wordDetailsDisplay: d };
  }),
  toggleSidebarPin: () => set((s) => {
    const next = !s.isSidebarPinned;
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('sidebarPinned', String(next)); } catch {}
    }
    return { isSidebarPinned: next };
  }),
  setFontSize: (s) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('textParserFontSize', s); } catch {}
    }
    return { fontSize: s };
  }),
  toggleDarkMode: () => set((s) => {
    const next = !s.darkMode;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('darkMode', String(next));
        const root = document.documentElement;
        if (next) {
          root.classList.add('dark');
        } else {
          root.classList.remove('dark');
        }
      } catch {}
    }
    return { darkMode: next };
  }),
  setShowFurigana: (v) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('showFurigana', String(v)); } catch {}
    }
    return { showFurigana: v };
  }),
  setFuriganaNewOnly: (v) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('furiganaNewOnly', String(v)); } catch {}
    }
    return { furiganaNewOnly: v };
  }),
  setActiveTool: (id) => set({ activeToolId: id }),
  openWordPanel: () => set({ showWordModal: true }),
  closeWordPanel: () => set({ showWordModal: false }),
  setWordCardInColumn: (v) => set({ wordCardInColumn: v }),
  setClickedLine: (line) => {
    _tapArmed = !!line;
    if (line) queueMicrotask(() => { _tapArmed = false; });
    set({ clickedLine: line });
  },
  bumpSessionMined: (delta) => set((st) => ({ sessionMined: Math.max(0, st.sessionMined + delta) })),
  reportVideoGrammar: (url, count) => set({ videoGrammar: { url, count } }),
  setVideoTitle: (title) => set({ videoTitle: title }),
  setVideoWordFreq: (url, lang, freq) => set({ videoWordFreq: freq ? { url, lang, freq } : null }),
  reportVideoCoverage: (url, pct) => set((st) => ({
    videoCoverage: st.videoCoverage?.url === url ? { ...st.videoCoverage, pct } : { url, startPct: pct, pct },
  })),
  // The store is a module singleton, so a selection made earlier (or on the
  // EPUB reader, which shares selectWord) survives client-side navigation -
  // pages call this on mount so the word panel never opens over fresh content.
  resetWordPanel: () => set({
    showWordModal: false,
    clickedWordDetails: null,
    clickedWordSentence: null,
    clickedLine: null,
    selectionFromTap: false,
  }),
  setShowShortcutsHelp: (v) => set({ showShortcutsHelp: v }),
  setShowDisclaimer: (v) => set({ showDisclaimer: v }),
  setShowSubtitleInfo: (v) => set({ showSubtitleInfo: v }),
  setShowExamples: (v) => set({ showExamples: v }),
  setToolsUseDraft: (v) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('toolsUseDraft', String(v)); } catch {}
    }
    return { toolsUseDraft: v };
  }),
  setShowIchiranParser: (v) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('showIchiranParser', String(v)); } catch {}
    }
    return { showIchiranParser: v };
  }),
  setShowMecabParser: (v) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('showMecabParser', String(v)); } catch {}
    }
    return { showMecabParser: v };
  }),
  setZenMode: (v) => set({ zenMode: v }),
  setJpColorScheme: (scheme) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('jpColorScheme', scheme); } catch {}
    }
    return { jpColorScheme: scheme };
  }),

  // Input actions
  setInputText: (text) => set({ inputText: text }),
  setInputMode: (mode) => set({ inputMode: mode }),
  bumpRevision: () => set((s) => ({ revisionCount: s.revisionCount + 1 })),
  setDraftInputText: (text) => set(() => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('draftInputText', text); } catch {}
    }
    return { draftInputText: text };
  }),
  commitDraftInput: () => set((s) => {
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('inputText', s.draftInputText); } catch {}
    }
    return { inputText: s.draftInputText };
  }),

  // Selection actions
  selectWord: (details, sentence, opts) => {
    // Active dictionary lookup (§5.5) - logged once per word per session.
    // Status declarations never route through selectWord (updateWordStatus
    // emits marked_* separately), so this only captures passive lookups.
    const lookupKey = details?.dictionary || details?.original || '';
    if (lookupKey && !_loggedLookups.has(lookupKey)) {
      _loggedLookups.add(lookupKey);
      vocabularyActivityLogger.logLookup(lookupKey, '');
    }
    // openPanel: false records the selection without opening the word panel -
    // JapaneseTextParser's quick-look popup handles the first tap itself and
    // hands off to the panel via its "Full details" action.
    set({
      clickedWordDetails: details,
      clickedWordSentence: sentence,
      selectionFromTap: consumeTap(),
      ...(opts?.openPanel === false ? {} : { showWordModal: true }),
    });
  },
  hoverWord: (word) => set({ hoveredWord: word }),
  hoverSentence: (sentence) => set({ hoveredSentence: sentence }),
  
  // Japanese Ichiran Selection actions

  // Media actions
  setYouTubeUrl: (url) => set({ inputUrl: url }),
  setFinalInputUrl: (url) => {
    const currentUrl = get().finalInputUrl;
    // If URL is changing, immediately clear stale subtitle data to prevent showing old video's subtitles
    if (url !== currentUrl) {
      set({ 
        finalInputUrl: url,
        // Clear all subtitle-related state immediately
        subtitlesPlainTextByLang: { ja: '', en: '', },
        subtitlesTimedByLang: { ja: [], en: [], },
        currentJapaneseSubtitle: '',
        isLoadingSubtitles: true,
        subtitleFetchError: null,
        // Clear stale word selection from previous session
        clickedWordDetails: null,
        clickedWordSentence: null,
        clickedLine: null,
        selectionFromTap: false,
        sessionMined: 0,
        videoTitle: '',
        videoWordFreq: null,
        showWordModal: false,
      });
    } else {
      set({ finalInputUrl: url });
    }
  },
  setTargetLanguage: (lang) => {
    const state = get();
    // Update state immediately
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('targetLanguage', lang); } catch {}
    }
    set({ targetLanguage: lang });
    
    // Check if we need to load subtitles for this language
    const subtitles = state.subtitlesTimedByLang[lang];
    const videoUrl = state.finalInputUrl;
    
    // If we have a video URL but no subtitles for this language, fetch them
    const { userId } = get();
    if (videoUrl && userId && (!subtitles || subtitles.length === 0)) {
      // Use setTimeout to avoid blocking the UI update
      setTimeout(() => {
        get().fetchAndStoreSubtitles(videoUrl);
      }, 0);
    }
  },
  setUserId: (userId) => set({ userId }),
  // The player pushes the line on every progress tick - only a change notifies
  setCurrentJapaneseSubtitle: (line) => { if (get().currentJapaneseSubtitle !== line) set({ currentJapaneseSubtitle: line }); },

  // Parse & error state actions
  setIsParsing: (v) => set({ isParsing: v }),
  setParseError: (error) => set({ parseError: error }),
  setWordStatus: (wordOriginal, status) => set((s) => {
    const nextStatuses = { ...s.wordStatuses, [wordOriginal]: status };
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem('wordStatuses', JSON.stringify(nextStatuses)); } catch {}
    }
    return { wordStatuses: nextStatuses };
  }),
  
  // Subtitle error action
  clearSubtitleError: () => set({ subtitleFetchError: null }),
  setWhisperSubtitleActive: (active) => set({ whisperSubtitleActive: active }),
  setWhisperActiveTask: (task) => set({ whisperActiveTask: task }),
  setWhisperWordsByLang: (lang, words) => set((s) => ({ whisperWordsByLang: { ...s.whisperWordsByLang, [lang]: words } })),

  registerSubtitleTrack: (lang, track, activate = false) => {
    const { subtitleTracksByLang, activeTrackByLang } = get();
    const order: SubtitleTrackId[] = ['youtube', 'whisper', 'uploaded', 'ai'];
    const next = [...(subtitleTracksByLang[lang] ?? []).filter((t) => t.id !== track.id), track]
      .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    set({
      subtitleTracksByLang: { ...subtitleTracksByLang, [lang]: next },
      // Registration only records the track - whichever code path loaded it has
      // already applied its lines. Adopt it as active when it is the first one
      // for this language so the picker never shows "no source selected".
      ...(activate || activeTrackByLang[lang] == null
        ? { activeTrackByLang: { ...activeTrackByLang, [lang]: track.id } }
        : {}),
    });
  },

  unregisterSubtitleTrack: (videoUrl, lang, id) => {
    const { subtitleTracksByLang, activeTrackByLang } = get();
    const remaining = (subtitleTracksByLang[lang] ?? []).filter((t) => t.id !== id);
    set({ subtitleTracksByLang: { ...subtitleTracksByLang, [lang]: remaining } });
    if (activeTrackByLang[lang] !== id) return;
    if (remaining.length) {
      get().selectSubtitleTrack(videoUrl, lang, remaining[0].id);
      return;
    }
    set({ activeTrackByLang: { ...get().activeTrackByLang, [lang]: null } });
  },

  selectSubtitleTrack: (videoUrl, lang, id, remember = true) => {
    const {
      subtitleTracksByLang, subtitlesTimedByLang, subtitlesPlainTextByLang,
      whisperWordsByLang, activeTrackByLang, targetLanguage,
    } = get();
    const track = (subtitleTracksByLang[lang] ?? []).find((t) => t.id === id);
    if (!track) return;
    const nextActive = { ...activeTrackByLang, [lang]: id };
    const primaryLang = targetLanguage;
    // whisperSubtitleActive/whisperActiveTask predate the track registry and
    // still drive the Whisper badges and word-level seek - derive them.
    const whisperOnEn = nextActive.en === 'whisper';
    const whisperOnPrimary = nextActive[primaryLang] === 'whisper';
    set({
      subtitlesTimedByLang: { ...subtitlesTimedByLang, [lang]: track.lines },
      subtitlesPlainTextByLang: { ...subtitlesPlainTextByLang, [lang]: track.lines.map((l) => l.text).join('\n') },
      whisperWordsByLang: { ...whisperWordsByLang, [lang]: track.words ?? [] },
      activeTrackByLang: nextActive,
      whisperSubtitleActive: whisperOnPrimary || whisperOnEn,
      whisperActiveTask: whisperOnEn ? 'translate' : whisperOnPrimary ? 'transcribe' : null,
      // A target-language track with lines (an upload, Whisper) answers a
      // failed fetch - its "Subtitles unavailable" banner must go.
      ...(lang === primaryLang && track.lines.length ? { subtitleFetchError: null } : {}),
      ...(lang === 'en'
        ? {
            englishSubtitleSource: (id === 'ai' || id === 'whisper' ? 'ai' : 'original') as 'ai' | 'original',
            aiTranslationModel: id === 'ai' ? track.model ?? null : null,
          }
        : {}),
    });
    // Only an explicit pick is remembered - restoring a track on page load must
    // not overwrite the choice the learner made last time.
    if (remember && typeof window !== 'undefined' && videoUrl) {
      try { window.localStorage.setItem(`${videoUrl}_track_${lang}`, id); } catch {}
    }
  },

  activateWhisperFromCache: (videoUrl, remember = true) => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(`${videoUrl}_whisper`);
      if (!raw) return;
      const w = JSON.parse(raw) as { task: 'transcribe' | 'translate'; storeKey: SubLang; data: SubtitleLine[]; words: any[] };
      get().registerSubtitleTrack(w.storeKey, { id: 'whisper', lines: w.data, words: w.words || [] });
      get().selectSubtitleTrack(videoUrl, w.storeKey, 'whisper', remember);
    } catch {}
  },

  deactivateWhisper: (videoUrl) => {
    if (typeof window === 'undefined') return;
    const { targetLanguage, whisperActiveTask, subtitleTracksByLang, subtitleSourceByLang, subtitlesTimedByLang, subtitlesPlainTextByLang } = get();
    const lang = (whisperActiveTask === 'translate' ? 'en' : targetLanguage) as SubLang;
    // Prefer whatever other track this video has - YouTube's, an uploaded file,
    // an AI translation - so "back to YouTube subs" is just a track switch.
    const fallback = (subtitleTracksByLang[lang] ?? []).find((t) => t.id !== 'whisper');
    if (fallback) {
      get().selectSubtitleTrack(videoUrl, lang, fallback.id);
      return;
    }
    // No registered track (subtitle fetch failed this session) - restore
    // straight from the cache Whisper was covering.
    const nextTimed = { ...subtitlesTimedByLang };
    const nextPlain = { ...subtitlesPlainTextByLang };
    try {
      const raw = window.localStorage.getItem(`${videoUrl}_${lang}`);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          nextTimed[lang] = arr;
          nextPlain[lang] = arr.map((it: any) => it.text).join('\n');
        }
      }
    } catch {}
    set({
      whisperSubtitleActive: false,
      whisperActiveTask: null,
      subtitlesTimedByLang: nextTimed,
      subtitlesPlainTextByLang: nextPlain,
      activeTrackByLang: { ...get().activeTrackByLang, [lang]: null },
      ...(lang === 'en'
        ? { englishSubtitleSource: subtitleSourceByLang?.en ? 'original' as const : null }
        : {}),
    });
  },

  // Video control actions
  requestPauseVideo: () => set((s) => ({ pauseVideoRequested: s.pauseVideoRequested + 1 })),
  setInitialVideoTime: (time) => set({ initialVideoTime: time }),
  clearInitialVideoTime: () => set({ initialVideoTime: null }),

  // Thunks
  parseAndEnhance: async (text, mode) => {
    const { userId } = get();
    if (!text || !userId) return;
    set({ isParsing: true, parseError: null });
    // Map 'youtube' mode to 'lyrics' - the backend only supports 'lyrics' and 'book'
    const backendMode = mode === 'youtube' ? 'lyrics' : mode;
    try {
      // parse
      const parsed = await fetch(cfg.mecabApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, mode: backendMode }),
      }).then((r) => r.json());
      set({ parsedData: parsed });
      // enhance (authenticated)
      const enhanced = await makeAuthedRequest('POST', '/f-api/v1/enhance-vocabulary', { userId, data: parsed });
      set({ enhancedData: enhanced, isParsing: false });
    } catch (err: any) {
      set({ parseError: err?.message || 'Parse failed', isParsing: false });
    }
  },

  fetchAndStoreSubtitles: async (videoUrl) => {
    if (!videoUrl) return;
    // Per-video caches below are never removed otherwise - keep this video
    // fresh in the LRU and evict the oldest ones past the size cap.
    touchVideoCache(videoUrl);
    pruneVideoCaches();

    // Increment version counter so any previous in-flight fetch becomes stale
    const myVersion = ++_subtitleFetchVersion;
    
    const { targetLanguage } = get();
    const primaryLang = targetLanguage;
    
    // Read cached AI segments from localStorage BEFORE clearing state so we can restore
    // them atomically in the same set() call - avoids any render with subtitleSegments=null.
    let restoredSegments: Array<{ lineIndex: number; text: string; words: Array<{ word: string; reading: string; translation: string; lemma?: string }> }> | null = null;
    let restoredMissingLines = 0;
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(`${videoUrl}_segments`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            restoredSegments = parsed;
          }
        }
        // Restore how many lines still need segmenting so the "Finish N lines"
        // refine affordance survives a reload of a partially-segmented video.
        const missingRaw = window.localStorage.getItem(`${videoUrl}_segments_missing`);
        if (missingRaw) restoredMissingLines = Math.max(0, parseInt(missingRaw, 10) || 0);
      } catch {}
    }

    // CRITICAL: Clear stale subtitle state immediately to prevent showing old video's subtitles
    // Also set loading state and clear any previous error.
    // Restore cached AI segments atomically so the UI never sees a null-segments flash.
    set({ 
      subtitlesPlainTextByLang: { ja: '', en: '', },
      subtitlesTimedByLang: { ja: [], en: [], },
      currentJapaneseSubtitle: '',
      isLoadingSubtitles: true,
      subtitleFetchError: null,
      // Reset AI translation state for new video
      subtitleTranslationJobId: null,
      subtitleTranslationStatus: 'idle',
      subtitleTranslationProgress: { completed: 0, total: 0 },
      subtitleTranslationError: null,
      subtitleTranslationQueuePosition: null,
      englishSubtitleSource: null,
      aiTranslationModel: null,
      subtitleSourceByLang: { ja: null, en: null, },
      subtitleTracksByLang: { ja: [], en: [], },
      activeTrackByLang: { ja: null, en: null, },
      whisperSubtitleActive: false,
      whisperActiveTask: null,
      whisperWordsByLang: { ja: [], en: [], },
      // Reset AI segmentation state for new video, restoring cached segments atomically
      subtitleSegmentationJobId: null,
      subtitleSegmentationStatus: restoredSegments ? 'completed' : 'idle',
      subtitleSegmentationProgress: { completed: 0, total: 0 },
      subtitleSegmentationError: null,
      subtitleSegmentationQueuePosition: null,
      subtitleSegments: restoredSegments,
      aiSegmentationModel: null,
      subtitleSegmentationMissingLines: restoredSegments ? restoredMissingLines : 0,
    });
    
    // First try to hydrate subtitle cache from localStorage to avoid initial blank UI
    if (typeof window !== 'undefined') {
      // (AI segments were already restored atomically above)
      try {
        const cachedPrimary = window.localStorage.getItem(`${videoUrl}_${primaryLang}`);
        const cachedEn = window.localStorage.getItem(`${videoUrl}_en`);
        if (cachedPrimary || cachedEn) {
          const nextTimed: Record<SubLang, Array<{ text: string; duration: number; offset: number; lang: SubLang; }>> = { ja: [], en: [], };
          const nextPlain: Record<SubLang, string> = { ja: '', en: '', };
          ([primaryLang, 'en'] as const).forEach((lang) => {
            const raw = lang === primaryLang ? cachedPrimary : cachedEn;
            if (!raw) return;
            try {
              const arr = JSON.parse(raw);
              if (Array.isArray(arr)) {
                nextTimed[lang] = arr;
                nextPlain[lang] = arr.map((it: any) => it.text).join('\n');
              }
            } catch {}
          });
          if (nextTimed[primaryLang].length || nextTimed.en.length) {
            // Guard: only apply cache if this is still the latest request
            if (_subtitleFetchVersion !== myVersion) return;
            // Set cache data immediately for fast UI, but continue to fetch from network
            // to ensure we have the latest data (cache might be stale or incomplete).
            // The EN source is persisted alongside the cache (`_en_src`) so native
            // subs are never mislabeled with the "AI translated" badge.
            const cacheUpdate: Record<string, any> = { subtitlesPlainTextByLang: nextPlain, subtitlesTimedByLang: nextTimed };
            if (nextTimed.en.length > 0) {
              const cachedEnSrc = window.localStorage.getItem(`${videoUrl}_en_src`);
              // Legacy caches (no _en_src) predate native-EN caching and were
              // only ever written by the AI translation flow - keep 'ai' there.
              cacheUpdate.englishSubtitleSource =
                cachedEnSrc === 'original' || cachedEnSrc === 'ai' ? cachedEnSrc : 'ai';
            }
            set(cacheUpdate);
            // Register the cached tracks so the picker has something to offer
            // before the network fetch lands.
            ([primaryLang, 'en'] as const).forEach((lang) => {
              if (!nextTimed[lang].length) return;
              const isCachedAi = lang === 'en' && cacheUpdate.englishSubtitleSource === 'ai';
              get().registerSubtitleTrack(lang, isCachedAi
                ? { id: 'ai', lines: nextTimed[lang], model: null }
                : { id: 'youtube', lines: nextTimed[lang] });
            });
            // Note: We don't set isLoadingSubtitles: false here - let the network fetch complete
          }
        }
        // An uploaded .srt lives in its own key so it never overwrites YouTube's
        // track; it stays selectable alongside it.
        ([primaryLang, 'en'] as const).forEach((lang) => {
          try {
            const raw = window.localStorage.getItem(`${videoUrl}_${lang}_uploaded`);
            if (!raw) return;
            const arr = JSON.parse(raw);
            if (Array.isArray(arr) && arr.length) get().registerSubtitleTrack(lang, { id: 'uploaded', lines: arr });
          } catch {}
        });
        // Same for a cached AI translation - the original EN track keeps `_en`.
        try {
          const rawAi = window.localStorage.getItem(`${videoUrl}_en_ai`);
          if (rawAi) {
            const arr = JSON.parse(rawAi);
            if (Array.isArray(arr) && arr.length) get().registerSubtitleTrack('en', { id: 'ai', lines: arr, model: null });
          }
        } catch {}
      } catch {}
    }

    try {
      // Pass targetLanguage to backend so it fetches the correct subtitles
      const data = await makeAuthedRequest<{
        subtitles: Record<SubLang, string | null>;
        subtitleMeta?: Record<string, 'native' | 'auto' | null>;
      }>('POST', cfg.getSubtitlesUrl, { videoUrl, targetLanguage: primaryLang });
      
      // CRITICAL: If a newer fetch was started while we were waiting, discard this result
      if (_subtitleFetchVersion !== myVersion) {
        console.log('[Subtitles] Discarding stale fetch result for', videoUrl);
        return;
      }
      
      const parser = new SrtParser();
      const nextPlain: Record<SubLang, string> = { ja: '', en: '', };
      const nextTimed: Record<SubLang, Array<{ text: string; duration: number; offset: number; lang: SubLang; }>> = { ja: [], en: [], };
      // What YouTube actually returned, kept apart from nextTimed - below, an
      // AI translation can be carried over into nextTimed.en, and that is not
      // YouTube's track.
      const fetchedFromYouTube: Partial<Record<SubLang, SubtitleLine[]>> = {};

      // Parse subtitles for primary language and English
      ([primaryLang, 'en'] as const).forEach((lang) => {
        const srtContent = data.subtitles[lang];
        if (!srtContent) return;
        const parsed = parser.fromSrt(srtContent).map((item: any) => ({
          ...item,
          startSeconds: timeToSeconds(item.startTime),
          endSeconds: timeToSeconds(item.endTime),
        }));
        const pureText = parsed.map((item: any) => item.text).join('\n');
        nextPlain[lang] = pureText;
        const transformed = parsed.map((subtitle: any) => ({
          text: subtitle.text,
          duration: parseFloat((subtitle.endSeconds - subtitle.startSeconds).toFixed(2)),
          offset: parseFloat(subtitle.startSeconds.toFixed(2)),
          lang,
        }));
        nextTimed[lang] = transformed;
        fetchedFromYouTube[lang] = transformed;
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(`${videoUrl}_${lang}`, JSON.stringify(transformed));
            // Record the EN source so cache hydration can label it correctly
            if (lang === 'en') window.localStorage.setItem(`${videoUrl}_en_src`, 'original');
          } catch (_) {
            // ignore storage errors (quota/permissions)
          }
        }
      });

      // Final staleness check before writing to store
      if (_subtitleFetchVersion !== myVersion) {
        console.log('[Subtitles] Discarding stale fetch result (post-parse) for', videoUrl);
        return;
      }
      
      // Do not set currentJapaneseSubtitle here; it represents the active playback line.
      // The player should update them via setCurrentJapaneseSubtitle on time updates.
      // Mark English subtitle source as 'original' if English subs came from YouTube
      const hasOriginalEnglish = nextTimed.en.length > 0;

      // If no native English subs from YouTube, preserve any AI-translated English subs
      // that were restored by resumeSubtitleJobs (race condition: resume can complete before this fetch)
      if (!hasOriginalEnglish) {
        const existingEnTimed = get().subtitlesTimedByLang.en;
        const existingEnPlain = get().subtitlesPlainTextByLang.en;
        const existingSource = get().englishSubtitleSource;
        if (existingEnTimed.length > 0 && existingSource === 'ai') {
          nextTimed.en = existingEnTimed;
          nextPlain.en = existingEnPlain;
        }
      }



      set({
        subtitlesPlainTextByLang: nextPlain,
        subtitlesTimedByLang: nextTimed,
        isLoadingSubtitles: false,
        subtitleSourceByLang: {
          ...get().subtitleSourceByLang,
          [primaryLang]: data.subtitleMeta?.[primaryLang] ?? null,
          en: data.subtitleMeta?.en ?? null,
        } as Record<SubLang, 'native' | 'auto' | null>,
        ...(hasOriginalEnglish ? { englishSubtitleSource: 'original' as const, aiTranslationModel: null } : {}),
      });

      // Read the remembered track choice BEFORE Whisper auto-activation, which
      // would otherwise overwrite it with its own default.
      const savedTrack: Partial<Record<SubLang, string | null>> = {};
      if (typeof window !== 'undefined') {
        ([primaryLang, 'en'] as const).forEach((lang) => {
          try { savedTrack[lang] = window.localStorage.getItem(`${videoUrl}_track_${lang}`); } catch {}
        });
      }

      ([primaryLang, 'en'] as const).forEach((lang) => {
        const lines = fetchedFromYouTube[lang];
        if (lines?.length) {
          get().registerSubtitleTrack(lang, { id: 'youtube', lines, origin: data.subtitleMeta?.[lang] ?? null });
        }
      });
      // An AI translation carried over from a resumed job is a track of its own.
      if (!hasOriginalEnglish && nextTimed.en.length > 0 && get().englishSubtitleSource === 'ai') {
        get().registerSubtitleTrack('en', { id: 'ai', lines: nextTimed.en, model: get().aiTranslationModel });
      }

      // Apply whichever track the user last picked for this video; the set()
      // above has just overwritten the lines with YouTube's.
      ([primaryLang, 'en'] as const).forEach((lang) => {
        const tracks = get().subtitleTracksByLang[lang] ?? [];
        if (!tracks.length) return;
        const saved = savedTrack[lang];
        const wanted = saved && tracks.some((t) => t.id === saved)
          ? (saved as SubtitleTrackId)
          : get().activeTrackByLang[lang] ?? tracks[0].id;
        get().selectSubtitleTrack(videoUrl, lang, wanted, false);
      });
    } catch (error) {
      // If this fetch is stale, don't set error state for the wrong video
      if (_subtitleFetchVersion !== myVersion) return;
      
      console.error('[Subtitles] Failed to fetch subtitles:', error);
      
      // Set user-friendly error message in state instead of showing alert
      // This prevents the confusing immediate popup when subtitles are still loading
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      const langLabel = 'Japanese';
      
      let userFriendlyError: string;
      if (errorMessage.includes('500')) {
        // Server error
        userFriendlyError = `Unable to download subtitles. The video may not have ${langLabel} subtitles available, or there may be a temporary server issue.`;
      } else if (errorMessage.includes('404')) {
        // Not found
        userFriendlyError = `${langLabel} subtitles are not available for this video. You can upload your own .srt file.`;
      } else {
        // Generic error
        userFriendlyError = `Failed to load subtitles. Please check your connection and try again.`;
      }
      
      set({ isLoadingSubtitles: false, subtitleFetchError: userFriendlyError });
      
      // Don't throw - allow the UI to remain functional
    }
  },

  updateWordStatus: async (status) => {
    const { userId, clickedWordDetails, revisionCount } = get();
    if (!clickedWordDetails) return;
    if (!userId) return;
    await makeAuthedRequest('POST', cfg.userVocabUrl, {
      userId,
      original: clickedWordDetails.original,
      dictionary: clickedWordDetails.dictionary,
      furigana: clickedWordDetails.furigana,
      status,
    });
    // Persist status locally
    get().setWordStatus(clickedWordDetails.original, status);
    // Status declaration → vocabulary-activity event (batched, fire-and-forget).
    // "seen" has no matching event type. Dictionary form = the lexeme key.
    if (status === 'known') {
      vocabularyActivityLogger.logMarkedKnown(clickedWordDetails.dictionary || clickedWordDetails.original, '');
    } else if (status === 'unknown') {
      vocabularyActivityLogger.logMarkedUnknown(clickedWordDetails.dictionary || clickedWordDetails.original, '');
    }
    // Word statuses feed the coverage engine and lexeme-state coloring -
    // drop both caches here and in other open tabs.
    notifyWordStatusWritten();
    set({ revisionCount: revisionCount + 1 });
  },
  addRecentWord: (original, dictionary, furigana) => {
    set((s) => {
      const ts = Date.now();
      const existing = s.recentWords.filter((w) => w.dictionary !== dictionary);
      const next = [{ original, dictionary, furigana, ts }, ...existing];
      const sliced = next.slice(0, 50);
      if (typeof window !== 'undefined') {
        try { window.localStorage.setItem('recentWords', JSON.stringify(sliced)); } catch {}
      }
      return { recentWords: sliced };
    });
  },

  // ── AI Subtitle Translation ──────────────────────────────────────────
  clearSubtitleTranslation: () => {
    set({
      subtitleTranslationJobId: null,
      subtitleTranslationStatus: 'idle',
      subtitleTranslationProgress: { completed: 0, total: 0 },
      subtitleTranslationError: null,
      subtitleTranslationQueuePosition: null,
      englishSubtitleSource: null,
      aiTranslationModel: null,
      subtitleSourceByLang: { ja: null, en: null, },
      whisperSubtitleActive: false,
      whisperActiveTask: null,
      whisperWordsByLang: { ja: [], en: [], },
    });
  },

  requestSubtitleTranslation: async (videoUrl) => {
    const { targetLanguage, subtitleTranslationStatus } = get();
    if (subtitleTranslationStatus === 'queued' || subtitleTranslationStatus === 'processing') return;

    set({
      subtitleTranslationStatus: 'queued',
      subtitleTranslationError: null,
      subtitleTranslationProgress: { completed: 0, total: 0 },
      subtitleTranslationQueuePosition: null,
    });

    try {
      const data = await makeAuthedRequest<{
        status: string;
        jobId?: string;
        videoId?: string;
        srt?: string;
        queuePosition?: number;
      }>('POST', cfg.translateSubtitlesUrl, {
        videoUrl,
        sourceLang: targetLanguage,
      });

      // If already exists, apply immediately
      if ((data.status === 'already_exists' || data.status === 'already_cached') && data.srt) {
        const parser = new SrtParser();
        const parsed = parser.fromSrt(data.srt).map((item: any) => ({
          ...item,
          startSeconds: timeToSeconds(item.startTime),
          endSeconds: timeToSeconds(item.endTime),
        }));
        const transformed = parsed.map((subtitle: any) => ({
          text: subtitle.text,
          duration: parseFloat((subtitle.endSeconds - subtitle.startSeconds).toFixed(2)),
          offset: parseFloat(subtitle.startSeconds.toFixed(2)),
          lang: 'en' as const,
        }));
        const plainText = transformed.map((s: any) => s.text).join('\n');

        const currentTimed = get().subtitlesTimedByLang;
        const currentPlain = get().subtitlesPlainTextByLang;
        set({
          subtitlesTimedByLang: { ...currentTimed, en: transformed },
          subtitlesPlainTextByLang: { ...currentPlain, en: plainText },
          subtitleTranslationStatus: 'completed',
          englishSubtitleSource: 'ai',
          aiTranslationModel: null, // cached response doesn't include model info
        });
        get().registerSubtitleTrack('en', { id: 'ai', lines: transformed, model: null }, true);

        // Cache in localStorage - own key, so YouTube's EN track survives
        if (typeof window !== 'undefined') {
          try { window.localStorage.setItem(`${videoUrl}_en_ai`, JSON.stringify(transformed)); } catch {}
        }
        return;
      }

      // Job was queued - start polling
      if (data.jobId) {
        set({
          subtitleTranslationJobId: data.jobId,
          subtitleTranslationQueuePosition: data.queuePosition ?? null,
        });
        get().pollTranslationStatus(data.jobId, videoUrl);
      }
    } catch (err: any) {
      console.error('[SubtitleTranslation] Request failed:', err);
      const msg = err?.message || 'Failed to start translation';
      set({
        subtitleTranslationStatus: 'failed',
        subtitleTranslationError: msg,
      });
    }
  },

  pollTranslationStatus: (jobId, videoUrl) => {
    let pollCount = 0;
    const maxPolls = 1800; // ~45 min at adaptive intervals (long podcasts)
    let consecutiveErrors = 0;
    const maxConsecutiveErrors = 10;

    const poll = async () => {
      pollCount++;
      if (pollCount > maxPolls) {
        set({
          subtitleTranslationStatus: 'failed',
          subtitleTranslationError: 'Translation timed out. Try again or use a shorter video.',
        });
        return;
      }

      // Check if still relevant (user might have navigated away)
      const currentJobId = get().subtitleTranslationJobId;
      if (currentJobId !== jobId) return;

      try {
        const data = await makeAuthedRequest<{
          id: string;
          status: string;
          progress: { completed: number; total: number };
          srt?: string;
          error?: string;
          stats?: any;
        }>('GET', `${cfg.translateSubtitlesStatusUrl}/${jobId}`);

        consecutiveErrors = 0; // Reset on successful poll

        if (data.status === 'processing') {
          set({
            subtitleTranslationStatus: 'processing',
            subtitleTranslationProgress: data.progress || { completed: 0, total: 0 },
            subtitleTranslationQueuePosition: null, // job is now running, no longer in queue
          });
          const interval = data.progress?.total > 100 ? 2500 : 1500;
          setTimeout(poll, interval);
        } else if (data.status === 'completed' && data.srt) {
          // Parse and apply the translated subtitles
          const parser = new SrtParser();
          const parsed = parser.fromSrt(data.srt).map((item: any) => ({
            ...item,
            startSeconds: timeToSeconds(item.startTime),
            endSeconds: timeToSeconds(item.endTime),
          }));
          const transformed = parsed.map((subtitle: any) => ({
            text: subtitle.text,
            duration: parseFloat((subtitle.endSeconds - subtitle.startSeconds).toFixed(2)),
            offset: parseFloat(subtitle.startSeconds.toFixed(2)),
            lang: 'en' as const,
          }));
          const plainText = transformed.map((s: any) => s.text).join('\n');

          const currentTimed = get().subtitlesTimedByLang;
          const currentPlain = get().subtitlesPlainTextByLang;
          set({
            subtitlesTimedByLang: { ...currentTimed, en: transformed },
            subtitlesPlainTextByLang: { ...currentPlain, en: plainText },
            subtitleTranslationStatus: 'completed',
            subtitleTranslationProgress: data.progress || { completed: 0, total: 0 },
            subtitleTranslationQueuePosition: null,
            englishSubtitleSource: 'ai',
            aiTranslationModel: data.stats?.model || null,
          });
          get().registerSubtitleTrack('en', { id: 'ai', lines: transformed, model: data.stats?.model || null }, true);

          // Cache in localStorage - own key, so YouTube's EN track survives
          if (typeof window !== 'undefined') {
            try { window.localStorage.setItem(`${videoUrl}_en_ai`, JSON.stringify(transformed)); } catch {}
          }
        } else if (data.status === 'failed') {
          set({
            subtitleTranslationStatus: 'failed',
            subtitleTranslationError: data.error || 'Translation failed',
            subtitleTranslationQueuePosition: null,
          });
        } else if (data.status === 'pending') {
          set({
            subtitleTranslationStatus: 'queued',
            subtitleTranslationQueuePosition: (data as any).queuePosition ?? get().subtitleTranslationQueuePosition,
          });
          setTimeout(poll, 2000);
        } else {
          // Unknown status, keep polling
          setTimeout(poll, 2000);
        }
      } catch (err: any) {
        consecutiveErrors++;
        console.warn(`[SubtitleTranslation] Poll error #${consecutiveErrors}:`, err?.message);

        // Only fail after multiple consecutive network errors
        if (consecutiveErrors >= maxConsecutiveErrors) {
          console.error('[SubtitleTranslation] Too many consecutive poll errors, giving up');
          set({
            subtitleTranslationStatus: 'failed',
            subtitleTranslationError: 'Lost connection to translation service. Please retry.',
            subtitleTranslationQueuePosition: null,
          });
          return;
        }

        // Backoff on transient errors: 3s, 5s, 8s...
        const backoff = Math.min(3000 + consecutiveErrors * 2000, 15000);
        setTimeout(poll, backoff);
      }
    };

    // Start first poll after short delay
    setTimeout(poll, 1000);
  },

  // ── AI Word Segmentation ─────────────────────────────────────────────
  clearSubtitleSegmentation: () => {
    set({
      subtitleSegmentationJobId: null,
      subtitleSegmentationStatus: 'idle',
      subtitleSegmentationProgress: { completed: 0, total: 0 },
      subtitleSegmentationError: null,
      subtitleSegmentationQueuePosition: null,
      subtitleSegments: null,
      aiSegmentationModel: null,
      subtitleSegmentationMissingLines: 0,
    });
  },

  requestSubtitleSegmentation: async (videoUrl) => {
    const { targetLanguage, subtitleSegmentationStatus } = get();
    if (subtitleSegmentationStatus === 'queued' || subtitleSegmentationStatus === 'processing') return;

    set({
      subtitleSegmentationStatus: 'queued',
      subtitleSegmentationError: null,
      subtitleSegmentationProgress: { completed: 0, total: 0 },
      subtitleSegmentationQueuePosition: null,
    });

    try {
      const data = await makeAuthedRequest<{
        status: string;
        jobId?: string;
        videoId?: string;
        queuePosition?: number;
        resumingFrom?: number;
        totalLines?: number;
        segments?: Array<{ lineIndex: number; text: string; words: Array<{ word: string; reading: string; translation: string; lemma?: string }> }>;
      }>('POST', cfg.segmentSubtitlesUrl, {
        videoUrl,
        sourceLang: targetLanguage,
      });

      // If already cached, apply immediately. The permanent cache is only written
      // once every line is segmented, so a cache hit is always fully complete.
      if ((data.status === 'already_exists' || data.status === 'already_cached') && data.segments) {
        set({
          subtitleSegments: data.segments,
          subtitleSegmentationStatus: 'completed',
          aiSegmentationModel: null, // cached response doesn't include model info
          subtitleSegmentationMissingLines: 0,
        });

        // Cache in localStorage
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(`${videoUrl}_segments`, JSON.stringify(data.segments));
            window.localStorage.removeItem(`${videoUrl}_segments_missing`);
          } catch {}
        }
        return;
      }

      // Job was queued - start polling
      if (data.jobId) {
        set({
          subtitleSegmentationJobId: data.jobId,
          subtitleSegmentationQueuePosition: data.queuePosition ?? null,
          // If the server is resuming from a checkpoint, pre-seed the progress bar
          // so the UI doesn't start at 0 when significant work was already done.
          ...(data.resumingFrom
            ? { subtitleSegmentationProgress: { completed: data.resumingFrom, total: data.totalLines || 0 } }
            : {}),
        });
        get().pollSegmentationStatus(data.jobId, videoUrl);
      }
    } catch (err: any) {
      console.error('[SubtitleSegmentation] Request failed:', err);
      const msg = err?.message || 'Failed to start segmentation';
      set({
        subtitleSegmentationStatus: 'failed',
        subtitleSegmentationError: msg,
      });
    }
  },

  pollSegmentationStatus: (jobId, videoUrl) => {
    let pollCount = 0;
    const maxPolls = 3600; // ~90 min at adaptive intervals (long podcasts)
    let consecutiveErrors = 0;
    const maxConsecutiveErrors = 10;

    const poll = async () => {
      pollCount++;
      if (pollCount > maxPolls) {
        set({
          subtitleSegmentationStatus: 'failed',
          subtitleSegmentationError: 'Segmentation timed out. Try again with a shorter video.',
        });
        return;
      }

      const currentJobId = get().subtitleSegmentationJobId;
      if (currentJobId !== jobId) return;

      try {
        const data = await makeAuthedRequest<{
          id: string;
          status: string;
          progress: { completed: number; total: number };
          segments?: Array<{ lineIndex: number; text: string; words: Array<{ word: string; reading: string; translation: string; lemma?: string }> }>;
          error?: string;
          stats?: any;
        }>('GET', `${cfg.segmentSubtitlesStatusUrl}/${jobId}`);

        consecutiveErrors = 0; // Reset on successful poll

        if (data.status === 'processing') {
          set({
            subtitleSegmentationStatus: 'processing',
            subtitleSegmentationProgress: data.progress || { completed: 0, total: 0 },
            subtitleSegmentationQueuePosition: null, // now running, no longer in queue
          });
          // Adaptive interval: poll faster when progress is moving, slower otherwise
          const interval = data.progress?.total > 100 ? 2500 : 1500;
          setTimeout(poll, interval);
        } else if (data.status === 'completed' && data.segments) {
          // Validate segments have the expected shape
          const validSegments = Array.isArray(data.segments)
            ? data.segments.filter(
                (s: any) =>
                  s &&
                  typeof s.lineIndex === 'number' &&
                  typeof s.text === 'string' &&
                  Array.isArray(s.words)
              )
            : [];

          // Lines whose batches failed after retries; >0 means the result is
          // partial and a rerun will fill only these gaps.
          const missingLines = Math.max(0, Number(data.stats?.failedLines) || 0);

          set({
            subtitleSegments: validSegments,
            subtitleSegmentationStatus: 'completed',
            subtitleSegmentationProgress: data.progress || { completed: 0, total: 0 },
            subtitleSegmentationQueuePosition: null,
            aiSegmentationModel: data.stats?.model || null,
            subtitleSegmentationMissingLines: missingLines,
          });

          // Cache in localStorage keyed by videoUrl for cross-session persistence
          if (typeof window !== 'undefined' && videoUrl) {
            try {
              window.localStorage.setItem(`${videoUrl}_segments`, JSON.stringify(validSegments));
              if (missingLines > 0) {
                window.localStorage.setItem(`${videoUrl}_segments_missing`, String(missingLines));
              } else {
                window.localStorage.removeItem(`${videoUrl}_segments_missing`);
              }
            } catch {}
          }
        } else if (data.status === 'failed') {
          set({
            subtitleSegmentationStatus: 'failed',
            subtitleSegmentationError: data.error || 'Segmentation failed',
            subtitleSegmentationQueuePosition: null,
          });
        } else if (data.status === 'pending') {
          set({
            subtitleSegmentationStatus: 'queued',
            subtitleSegmentationQueuePosition: (data as any).queuePosition ?? get().subtitleSegmentationQueuePosition,
          });
          setTimeout(poll, 2500);
        } else {
          setTimeout(poll, 2500);
        }
      } catch (err: any) {
        consecutiveErrors++;
        console.warn(`[SubtitleSegmentation] Poll error #${consecutiveErrors}:`, err?.message);

        // Only fail after multiple consecutive network errors
        if (consecutiveErrors >= maxConsecutiveErrors) {
          console.error('[SubtitleSegmentation] Too many consecutive poll errors, giving up');
          set({
            subtitleSegmentationStatus: 'failed',
            subtitleSegmentationError: 'Lost connection to segmentation service. Please retry.',
            subtitleSegmentationQueuePosition: null,
          });
          return;
        }

        // Backoff on transient errors: 3s, 5s, 8s...
        const backoff = Math.min(3000 + consecutiveErrors * 2000, 15000);
        setTimeout(poll, backoff);
      }
    };

    setTimeout(poll, 1000);
  },

  // ── Resume active subtitle jobs on page load/reconnect ───────────────
  resumeSubtitleJobs: async (videoUrl) => {
    // Extract videoId from the URL (mirrors backend logic)
    let videoId: string | null = null;
    try {
      const urlStr = videoUrl.includes('://') ? videoUrl : `https://${videoUrl}`;
      const urlObj = new URL(urlStr);
      const hostname = (urlObj.hostname || '').replace('www.', '');
      if (hostname === 'youtu.be') {
        const vid = urlObj.pathname.replace(/^\//, '');
        if (/^[0-9A-Za-z_-]{11}$/.test(vid)) videoId = vid;
      } else {
        const v = urlObj.searchParams.get('v');
        if (v && /^[0-9A-Za-z_-]{11}$/.test(v)) videoId = v;
        if (!videoId) {
          const parts = urlObj.pathname.split('/').filter(Boolean);
          if (parts.length >= 2 && ['embed', 'v', 'shorts', 'live', 'e'].includes(parts[0])) {
            if (/^[0-9A-Za-z_-]{11}$/.test(parts[1])) videoId = parts[1];
          }
        }
      }
    } catch {}
    if (!videoId) return;

    const {
      subtitleTranslationStatus,
      subtitleSegmentationStatus,
    } = get();

    // Only resume if idle or failed - don't interrupt an active job
    const shouldCheckTranslation = subtitleTranslationStatus === 'idle' || subtitleTranslationStatus === 'failed';
    const shouldCheckSegmentation = subtitleSegmentationStatus === 'idle' || subtitleSegmentationStatus === 'failed';

    if (!shouldCheckTranslation && !shouldCheckSegmentation) return;

    try {
      // Check for active translation job
      if (shouldCheckTranslation) {
        try {
          const data = await makeAuthedRequest<{
            found: boolean;
            id?: string;
            status?: string;
            progress?: { completed: number; total: number };
            srt?: string;
            stats?: any;
            segments?: any;
          }>('GET', `${cfg.activeSubtitleJobUrl}?videoId=${encodeURIComponent(videoId)}&type=translate`);

          if (data.found && data.id) {
            if (data.status === 'pending' || data.status === 'processing') {
              // Active job found - resume polling
              console.log(`[Resume] Reconnecting to translation job ${data.id} (${data.status})`);
              set({
                subtitleTranslationJobId: data.id,
                subtitleTranslationStatus: data.status === 'processing' ? 'processing' : 'queued',
                subtitleTranslationProgress: data.progress || { completed: 0, total: 0 },
                subtitleTranslationError: null,
              });
              get().pollTranslationStatus(data.id, videoUrl);
            } else if (data.status === 'completed' && data.srt) {
              // Completed job - apply results directly
              console.log(`[Resume] Applying completed translation from job ${data.id}`);
              const parser = new SrtParser();
              const parsed = parser.fromSrt(data.srt).map((item: any) => ({
                ...item,
                startSeconds: timeToSeconds(item.startTime),
                endSeconds: timeToSeconds(item.endTime),
              }));
              const transformed = parsed.map((subtitle: any) => ({
                text: subtitle.text,
                duration: parseFloat((subtitle.endSeconds - subtitle.startSeconds).toFixed(2)),
                offset: parseFloat(subtitle.startSeconds.toFixed(2)),
                lang: 'en' as const,
              }));
              const plainText = transformed.map((s: any) => s.text).join('\n');
              const currentTimed = get().subtitlesTimedByLang;
              const currentPlain = get().subtitlesPlainTextByLang;
              set({
                subtitlesTimedByLang: { ...currentTimed, en: transformed },
                subtitlesPlainTextByLang: { ...currentPlain, en: plainText },
                subtitleTranslationStatus: 'completed',
                subtitleTranslationJobId: data.id,
                englishSubtitleSource: 'ai',
                aiTranslationModel: data.stats?.model || null,
              });
              get().registerSubtitleTrack('en', { id: 'ai', lines: transformed, model: data.stats?.model || null }, true);
              if (typeof window !== 'undefined') {
                try { window.localStorage.setItem(`${videoUrl}_en_ai`, JSON.stringify(transformed)); } catch {}
              }
            }
          }
        } catch (err) {
          // Silently ignore - this is a best-effort resume
          console.warn('[Resume] Failed to check translation job:', (err as any)?.message);
        }
      }

      // Check for active segmentation job
      if (shouldCheckSegmentation) {
        let resumedSegmentation = false;
        try {
          const data = await makeAuthedRequest<{
            found: boolean;
            id?: string;
            status?: string;
            progress?: { completed: number; total: number };
            segments?: Array<{ lineIndex: number; text: string; words: Array<{ word: string; reading: string; translation: string; lemma?: string }> }>;
            stats?: any;
          }>('GET', `${cfg.activeSubtitleJobUrl}?videoId=${encodeURIComponent(videoId)}&type=segment`);

          if (data.found && data.id) {
            if (data.status === 'pending' || data.status === 'processing') {
              console.log(`[Resume] Reconnecting to segmentation job ${data.id} (${data.status})`);
              set({
                subtitleSegmentationJobId: data.id,
                subtitleSegmentationStatus: data.status === 'processing' ? 'processing' : 'queued',
                subtitleSegmentationProgress: data.progress || { completed: 0, total: 0 },
                subtitleSegmentationError: null,
              });
              get().pollSegmentationStatus(data.id, videoUrl);
              resumedSegmentation = true;
            } else if (data.status === 'completed' && data.segments) {
              console.log(`[Resume] Applying completed segmentation from job ${data.id}`);
              const validSegments = Array.isArray(data.segments)
                ? data.segments.filter(
                    (s: any) =>
                      s &&
                      typeof s.lineIndex === 'number' &&
                      typeof s.text === 'string' &&
                      Array.isArray(s.words)
                  )
                : [];
              const missingLines = Math.max(0, Number(data.stats?.failedLines) || 0);
              resumedSegmentation = true;
              set({
                subtitleSegments: validSegments,
                subtitleSegmentationStatus: 'completed',
                subtitleSegmentationJobId: data.id,
                aiSegmentationModel: data.stats?.model || null,
                subtitleSegmentationMissingLines: missingLines,
              });
              if (typeof window !== 'undefined' && videoUrl) {
                try {
                  window.localStorage.setItem(`${videoUrl}_segments`, JSON.stringify(validSegments));
                  if (missingLines > 0) {
                    window.localStorage.setItem(`${videoUrl}_segments_missing`, String(missingLines));
                  } else {
                    window.localStorage.removeItem(`${videoUrl}_segments_missing`);
                  }
                } catch {}
              }
            }
          }
        } catch (err) {
          console.warn('[Resume] Failed to check segmentation job:', (err as any)?.message);
        }

        // No live job for this user - but the permanent on-disk cache may still
        // hold this video's segmentation. The job map is reaped an hour after a
        // job completes and is wiped on every restart, so this lookup is the
        // only thing that restores segments produced in an earlier session, on
        // another device, or by another user. Without it the line stayed static
        // until the user clicked "Segment All" again.
        if (!resumedSegmentation) {
          try {
            const lang = get().targetLanguage;
            const cache = await makeAuthedRequest<{
              found: boolean;
              segments?: Array<{ lineIndex: number; text: string; words: Array<{ word: string; reading: string; translation: string; lemma?: string }> }>;
              stats?: any;
            }>('GET', `${cfg.cachedSubtitleSegmentsUrl}?videoId=${encodeURIComponent(videoId)}&lang=${lang}`);

            const validSegments = cache?.found && Array.isArray(cache.segments)
              ? cache.segments.filter(
                  (s: any) =>
                    s &&
                    typeof s.lineIndex === 'number' &&
                    typeof s.text === 'string' &&
                    Array.isArray(s.words)
                )
              : [];

            // Bail if the user moved on to another video, or a real job started
            // while this lookup was in flight.
            const now = get();
            const stale =
              now.finalInputUrl !== videoUrl ||
              now.subtitleSegmentationStatus === 'queued' ||
              now.subtitleSegmentationStatus === 'processing' ||
              (now.subtitleSegments?.length ?? 0) > 0;

            if (validSegments.length > 0 && !stale) {
              console.log(`[Resume] Applying cached segmentation for ${videoId} (${validSegments.length} lines)`);
              const missingLines = Math.max(0, Number(cache.stats?.failedLines) || 0);
              set({
                subtitleSegments: validSegments,
                subtitleSegmentationStatus: 'completed',
                aiSegmentationModel: cache.stats?.model || null,
                subtitleSegmentationMissingLines: missingLines,
              });
              if (typeof window !== 'undefined' && videoUrl) {
                try {
                  window.localStorage.setItem(`${videoUrl}_segments`, JSON.stringify(validSegments));
                  if (missingLines > 0) {
                    window.localStorage.setItem(`${videoUrl}_segments_missing`, String(missingLines));
                  } else {
                    window.localStorage.removeItem(`${videoUrl}_segments_missing`);
                  }
                } catch {}
              }
            }
          } catch (err) {
            console.warn('[Resume] Failed to check cached segmentation:', (err as any)?.message);
          }
        }
      }
    } catch (err) {
      console.warn('[Resume] Error checking active jobs:', (err as any)?.message);
    }
  },
}));
