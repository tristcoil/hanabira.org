// The manga reader's state, in one store with explicit actions.
//
// The reader used to be a single 5,000-line component with 93 useState calls,
// where selecting a bubble "programmatically" meant relying on the order effects
// were declared in (a reset effect had to run before the one that filled the
// card). Here a selection says why it happened (`select(page, block, draft)`),
// so nothing depends on effect order, and every async writer checks `epoch` -
// bumped on each volume load - before it writes, so a slow response can never
// land on the next volume.

import { create } from "zustand";
import type { LexemeStatus } from "@/features/knowledge/lexemeStates";
import type { MangaVolumeRecord } from "../db";
import type { BlockReadiness } from "../iPlusOne";
import type { MinedWord } from "../librarySync";
import type { OcrJobView } from "../ocrQueue";
import type { RawVocabEntry, VocabNotes } from "../volumeVocab";
import type { OcrBlock, OcrCache, PageEntry, ReaderSettings } from "../types";

export const SETTINGS_KEY = "mangaReaderSettings.v2";
const LEGACY_SETTINGS_KEY = "mangaReaderSettings.v1";

export const DEFAULT_SETTINGS: ReaderSettings = {
  rtl: true,
  fit: "page",
  spread: "auto",
  coverAlone: true,
  boxes: "hover",
  highlight: "yellow",
  hoverText: false,
  iPlusOne: true,
  furigana: "smart",
  autoOcr: false,
  sync: true,
  level: 0,
  anki: false,
};

/** Readers who set up Anki with the earlier reader keep it on. */
function hasAnkiSetup(): boolean {
  try {
    return Boolean(localStorage.getItem("mangaAnkiConfig.v1"));
  } catch {
    return false;
  }
}

/**
 * Saved settings, or the v1 ones migrated. v1 wrote its whole settings object
 * on every visit, defaults included, so only values a reader had to change on
 * purpose are carried over - its fit-to-width default (a page taller than the
 * screen) and always-on tooltip are exactly what this version replaces.
 */
export function loadSettings(): ReaderSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const v2 = localStorage.getItem(SETTINGS_KEY);
    if (v2) {
      const saved = JSON.parse(v2) as Partial<ReaderSettings>;
      return { ...DEFAULT_SETTINGS, anki: hasAnkiSetup(), ...saved };
    }
    const v1 = JSON.parse(localStorage.getItem(LEGACY_SETTINGS_KEY) || "{}") as Record<string, unknown>;
    const migrated: Partial<ReaderSettings> = {};
    if (typeof v1.rtlMode === "boolean") migrated.rtl = v1.rtlMode;
    if (v1.spreadMode === true) migrated.spread = "double";
    if (typeof v1.showIPlusOne === "boolean") migrated.iPlusOne = v1.showIPlusOne;
    if (typeof v1.autoOcr === "boolean") migrated.autoOcr = v1.autoOcr;
    if (typeof v1.highlightTheme === "string") migrated.highlight = v1.highlightTheme as ReaderSettings["highlight"];
    return { ...DEFAULT_SETTINGS, anki: hasAnkiSetup(), ...migrated };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveSettings(settings: ReaderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // storage blocked - settings just won't persist
  }
}

export interface VolumeMeta {
  /** IndexedDB key of the volume record. */
  id: string;
  title: string;
  titleLocked: boolean;
  series?: string;
  contentKey: string;
  coverPage: number;
  fileNames: string[];
  totalBytes: number;
  dirHandle?: FileSystemDirectoryHandle;
  cached: boolean;
  isSample: boolean;
}

export interface Selection {
  page: number;
  block: OcrBlock;
}

/** A card being made. `wordForm` is always the dictionary form. */
export interface MiningDraft {
  word: string;
  reading: string;
  meaning: string;
  sentence: string;
  sentenceTranslation: string;
  image: string | null;
  page: number | null;
  block: OcrBlock | null;
  context: number;
  saved: boolean;
}

export interface CoverageView {
  /** Share of word occurrences known (0-100). */
  pct: number;
  seenPct: number;
  pages: number;
  kanjiKnown?: number;
  kanjiTotal?: number;
  /** Computed from a declared JLPT level, not an account - shown as an estimate. */
  estimated?: boolean;
}

export type PanelTab = "bubble" | "words";

export interface ReaderState {
  auth: { loggedIn: boolean; userId: string; idToken: string; resolved: boolean };
  settings: ReaderSettings;
  viewport: { w: number; h: number; touch: boolean };

  library: MangaVolumeRecord[];
  shelfCoverage: Record<string, number>;
  sessionList: { id: string; title: string }[];

  pages: PageEntry[];
  volume: VolumeMeta | null;
  epoch: number;
  current: number;
  ocr: OcrCache;
  pageHashes: string[];

  selection: Selection | null;
  panel: { open: boolean; tab: PanelTab };
  sheetFull: boolean;
  zoom: number;
  chrome: boolean;

  singleOcr: number[] | null;
  job: OcrJobView | null;
  ocrNotice: string;

  readiness: Map<OcrBlock, BlockReadiness>;
  coverage: CoverageView | null;
  volumeChars: number;
  volumeMs: number;
  /** Lifetime page turns in this volume (leaderboard + shelf totals). */
  volumePagesRead: number;

  vocab: RawVocabEntry[];
  vocabNotes: VocabNotes;
  vocabPagesCount: number;
  analysing: { done: number; total: number; phase: "pages" | "dictionary" } | null;
  explaining: boolean;
  batchSaving: { done: number; total: number } | null;
  savedWords: Set<string>;
  mined: MinedWord[];

  lexStates: Record<string, LexemeStatus>;
  pageTranslations: Record<number, string>;
  pageTranslating: boolean;

  searchOpen: boolean;
  settingsOpen: boolean;
  shortcutsOpen: boolean;
  mining: MiningDraft | null;
  preview: { title: string; entries: RawVocabEntry[]; notes: VocabNotes } | null;
  refresher: { title: string; words: MinedWord[] } | null;
}

interface ReaderActions {
  set: (patch: Partial<ReaderState>) => void;
  updateSettings: (patch: Partial<ReaderSettings>) => void;
  goTo: (index: number) => void;
  turn: (dir: 1 | -1) => void;
  select: (page: number, block: OcrBlock) => void;
  clearSelection: () => void;
  openPanel: (tab?: PanelTab) => void;
  closePanel: () => void;
  setPageOcr: (entries: { index: number; blocks: OcrBlock[] }[]) => void;
  showChrome: (visible: boolean) => void;
}

export type ReaderStore = ReaderState & ReaderActions;

/** Empty per-volume state, applied whenever a volume opens or closes. */
export function volumeReset(): Partial<ReaderState> {
  return {
    selection: null,
    panel: { open: false, tab: "bubble" },
    sheetFull: false,
    zoom: 1,
    singleOcr: null,
    ocrNotice: "",
    readiness: new Map(),
    coverage: null,
    volumeChars: 0,
    volumeMs: 0,
    volumePagesRead: 0,
    vocab: [],
    vocabNotes: {},
    vocabPagesCount: 0,
    analysing: null,
    explaining: false,
    batchSaving: null,
    mined: [],
    pageTranslations: {},
    pageTranslating: false,
    searchOpen: false,
    mining: null,
  };
}

// ── Spreads ─────────────────────────────────────────────────────────────────

/** Two pages side by side? "auto" means a wide landscape screen with a mouse. */
export function isDoubleLayout(settings: ReaderSettings, viewport: { w: number; h: number; touch: boolean }): boolean {
  if (settings.spread === "double") return true;
  if (settings.spread === "single") return false;
  return !viewport.touch && viewport.w >= 1024 && viewport.w / Math.max(1, viewport.h) >= 1.25;
}

/** First page of the spread `index` belongs to. */
export function spreadStart(index: number, coverAlone: boolean): number {
  if (coverAlone) return index === 0 ? 0 : index % 2 === 1 ? index : index - 1;
  return index % 2 === 0 ? index : index - 1;
}

/**
 * Pages shown for `current`, in page order (the view flips them for RTL). A
 * landscape page is already a two-page spread, so it is always shown alone.
 */
export function visiblePages(
  current: number,
  count: number,
  double: boolean,
  coverAlone: boolean,
  isWide: (index: number) => boolean
): number[] {
  if (count <= 0) return [];
  const clamp = Math.max(0, Math.min(current, count - 1));
  if (!double || isWide(clamp)) return [clamp];
  const start = spreadStart(clamp, coverAlone);
  if (coverAlone && start === 0) return [0];
  const pair = [start, start + 1].filter((i) => i >= 0 && i < count);
  if (pair.some(isWide)) return [clamp];
  return pair;
}

const isWideOf = (pages: PageEntry[]) => (i: number) => {
  const p = pages[i];
  return Boolean(p && p.naturalWidth > p.naturalHeight * 1.05);
};

export function currentVisible(s: ReaderState): number[] {
  return visiblePages(s.current, s.pages.length, isDoubleLayout(s.settings, s.viewport), s.settings.coverAlone, isWideOf(s.pages));
}

export const useReader = create<ReaderStore>()((set, get) => ({
  auth: { loggedIn: false, userId: "", idToken: "", resolved: false },
  settings: DEFAULT_SETTINGS,
  viewport: { w: 1280, h: 800, touch: false },

  library: [],
  shelfCoverage: {},
  sessionList: [],

  pages: [],
  volume: null,
  epoch: 0,
  current: 0,
  ocr: {},
  pageHashes: [],

  selection: null,
  panel: { open: false, tab: "bubble" },
  sheetFull: false,
  zoom: 1,
  chrome: true,

  singleOcr: null,
  job: null,
  ocrNotice: "",

  readiness: new Map(),
  coverage: null,
  volumeChars: 0,
  volumeMs: 0,
  volumePagesRead: 0,

  vocab: [],
  vocabNotes: {},
  vocabPagesCount: 0,
  analysing: null,
  explaining: false,
  batchSaving: null,
  savedWords: new Set(),
  mined: [],

  lexStates: {},
  pageTranslations: {},
  pageTranslating: false,

  searchOpen: false,
  settingsOpen: false,
  shortcutsOpen: false,
  mining: null,
  preview: null,
  refresher: null,

  set: (patch) => set(patch),

  updateSettings: (patch) => {
    const settings = { ...get().settings, ...patch };
    saveSettings(settings);
    set({ settings });
  },

  goTo: (index) => {
    const s = get();
    if (!s.pages.length) return;
    const next = Math.max(0, Math.min(index, s.pages.length - 1));
    if (next === s.current) return;
    set({ current: next, selection: null, zoom: 1 });
  },

  turn: (dir) => {
    const s = get();
    const shown = currentVisible(s);
    if (!shown.length) return;
    const target = dir > 0 ? shown[shown.length - 1] + 1 : shown[0] - 1;
    if (target < 0 || target >= s.pages.length) return;
    const double = isDoubleLayout(s.settings, s.viewport);
    const landing = double && !isWideOf(s.pages)(target) ? spreadStart(target, s.settings.coverAlone) : target;
    get().goTo(dir < 0 ? landing : Math.max(landing, target));
  },

  select: (page, block) =>
    set((s) => ({
      selection: { page, block },
      panel: { open: true, tab: "bubble" },
      sheetFull: s.viewport.touch ? false : s.sheetFull,
    })),

  clearSelection: () => set({ selection: null }),

  openPanel: (tab = "bubble") => set({ panel: { open: true, tab } }),

  closePanel: () => set({ panel: { open: false, tab: get().panel.tab }, selection: null, sheetFull: false }),

  setPageOcr: (entries) => {
    if (!entries.length) return;
    set((s) => {
      const ocr = { ...s.ocr };
      for (const { index, blocks } of entries) ocr[index] = blocks;
      return { ocr };
    });
  },

  showChrome: (visible) => {
    if (get().chrome !== visible) set({ chrome: visible });
  },
}));
