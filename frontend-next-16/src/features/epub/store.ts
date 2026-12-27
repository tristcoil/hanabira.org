import { create } from "zustand";
import {
  openEpub,
  getChapterPages,
  coverThumbnailDataUrl,
  hashBytes,
  DrmProtectedError,
  type EpubBook,
  type ChapterPage,
} from "./parseEpub";
import {
  getAllBookMeta,
  getBook,
  putBook,
  deleteBook,
  getProgress,
  putProgress,
  getAllProgress,
  type BookMeta,
  type BookScan,
  type BookSource,
  type ProgressRecord,
} from "./db";
import { scanBook, charsBefore } from "./bookScan";

export type ReaderEngine = "mecab" | "ichiran" | "furigana";

/** Bundled showcase book, seeded into a fresh library so new users have
 *  something to open. Lives in public/sample and is dismissable. */
const EXAMPLE_BOOK_URL = "/sample/hoshi-no-ko.epub";
const EXAMPLE_DISMISS_KEY = "epubExampleDismissed";
// Guards against the seed running twice (e.g. React strict-mode double effect).
let exampleSeedInFlight = false;

export type ReaderTheme =
  | "auto"
  | "light"
  | "sepia"
  | "night"
  | "nord"
  | "tokyo"
  | "dracula"
  | "mocha"
  | "latte"
  | "gruvbox"
  | "rosepine"
  | "solarized";

/** Theme catalogue - drives both the picker swatches and CSS class names.
 *  `bg`/`fg`/`accent` are only used for the picker preview; the actual
 *  reading-surface colours live in styles/epub-reader.css (.theme-<value>).
 *  Keep the two in sync. `auto` has no fixed colours (follows app mode). */
export interface ReaderThemeMeta {
  value: ReaderTheme;
  label: string;
  bg: string;
  fg: string;
  accent: string;
}

export const READER_THEMES: ReaderThemeMeta[] = [
  { value: "auto", label: "Auto", bg: "", fg: "", accent: "" },
  { value: "light", label: "Light", bg: "#fbfaf8", fg: "#33312e", accent: "#5e81ac" },
  { value: "sepia", label: "Sepia", bg: "#f4ecd8", fg: "#5b4636", accent: "#a07e5a" },
  { value: "night", label: "Night", bg: "#1f2430", fg: "#c8cdd6", accent: "#73d0ff" },
  { value: "nord", label: "Nord", bg: "#2e3440", fg: "#d8dee9", accent: "#88c0d0" },
  { value: "tokyo", label: "Tokyo Night", bg: "#1a1b26", fg: "#a9b1d6", accent: "#7aa2f7" },
  { value: "dracula", label: "Dracula", bg: "#282a36", fg: "#f8f8f2", accent: "#bd93f9" },
  { value: "mocha", label: "Catppuccin", bg: "#1e1e2e", fg: "#cdd6f4", accent: "#cba6f7" },
  { value: "latte", label: "Latte", bg: "#eff1f5", fg: "#4c4f69", accent: "#8839ef" },
  { value: "gruvbox", label: "Gruvbox", bg: "#282828", fg: "#ebdbb2", accent: "#fabd2f" },
  { value: "rosepine", label: "Rosé Pine", bg: "#191724", fg: "#e0def4", accent: "#ebbcba" },
  { value: "solarized", label: "Solarized", bg: "#fdf6e3", fg: "#586e75", accent: "#268bd2" },
];

export interface ReaderSettings {
  engine: ReaderEngine;
  fontSize: "small" | "medium" | "large" | "xlarge";
  fontFamily: "default" | "mincho" | "gothic";
  theme: ReaderTheme;
  lineHeight: "normal" | "relaxed" | "loose";
  proseFlow: boolean; // left-aligned flowing prose (mecab)
  layout: "paged" | "scroll";
  pageWidth: "a4" | "wide" | "full"; // reading column measure
  vertical: boolean; // tategaki (furigana mode)
  showFurigana: boolean; // furigana mode: readings visible
  ttsRate: number; // narration speed, 0.6–1.4
  ttsVoice: string; // preferred SpeechSynthesisVoice.voiceURI ("" = auto)
  ttsAutoAdvance: boolean; // keep narrating across page turns (paged mode)
}

const DEFAULT_SETTINGS: ReaderSettings = {
  engine: "mecab",
  fontSize: "large",
  fontFamily: "default",
  theme: "auto",
  lineHeight: "relaxed",
  proseFlow: true,
  layout: "paged",
  pageWidth: "a4",
  vertical: false,
  showFurigana: true,
  ttsRate: 0.95,
  ttsVoice: "",
  ttsAutoAdvance: true,
};

function loadSettings(): ReaderSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem("epubReaderSettings");
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return DEFAULT_SETTINGS;
}

interface EpubState {
  library: BookMeta[];
  /** Latest saved progress per book id - powers library progress bars. */
  progressById: Record<string, ProgressRecord>;
  currentBook: EpubBook | null;
  /** Whole-book char/kanji analysis; null until the background scan lands. */
  scan: BookScan | null;
  chapterIndex: number; // spine index of the open chapter
  chapterLoadId: number; // bumped on every real chapter navigation (not scroll sync)
  pages: ChapterPage[]; // paginated blocks of the open chapter
  page: number; // current page within the chapter
  /** Saved scroll position (0–100) to restore once, after opening in scroll layout. */
  pendingScrollPct: number | null;
  loadingLibrary: boolean;
  loadingBook: boolean;
  loadingChapter: boolean;
  error: string | null;

  settings: ReaderSettings;
  setSetting: <K extends keyof ReaderSettings>(key: K, value: ReaderSettings[K]) => void;

  zen: boolean; // distraction-free reading (transient, not persisted)
  setZen: (v: boolean) => void;

  loadLibrary: () => Promise<void>;
  seedExampleBook: () => Promise<void>; // add the bundled showcase book if appropriate
  addEpub: (file: File, source?: BookSource) => Promise<string | null>; // returns book id
  openBook: (id: string) => Promise<void>;
  selectChapter: (spineIndex: number) => Promise<void>;
  /** Continuous scroll settled: persist the chapter under the eyes and the
   *  position within it, without reloading pages (that would reset the stack). */
  syncScrollPosition: (spineIndex: number, scrollPct: number) => void;
  clearPendingScroll: () => void;
  setPage: (page: number) => void;
  closeBook: () => void;
  removeBook: (id: string) => Promise<void>;
}

function chapterPos(book: EpubBook | null, spineIndex: number): number {
  if (!book) return -1;
  return book.chapters.findIndex((c) => c.index === spineIndex);
}

/** Whole-book completion 0–100. Char-weighted when the scan is available,
 *  chapter-uniform otherwise. `frac` = progress within the chapter (0–1). */
function computePct(
  book: EpubBook | null,
  scan: BookScan | null,
  spineIndex: number,
  frac: number
): number {
  if (!book || !book.chapters.length) return 0;
  const pos = chapterPos(book, spineIndex);
  if (pos < 0) return 0;
  const f = Math.max(0, Math.min(1, frac));
  if (scan && scan.totalChars > 0) {
    const before = charsBefore(book, scan, spineIndex);
    const cur = scan.chapterChars[spineIndex] || 0;
    return Math.min(100, ((before + cur * f) / scan.totalChars) * 100);
  }
  return Math.min(100, ((pos + f) / book.chapters.length) * 100);
}

export const useEpubStore = create<EpubState>((set, get) => ({
  library: [],
  progressById: {},
  currentBook: null,
  scan: null,
  chapterIndex: -1,
  chapterLoadId: 0,
  pages: [],
  page: 0,
  pendingScrollPct: null,
  loadingLibrary: false,
  loadingBook: false,
  loadingChapter: false,
  error: null,

  settings: loadSettings(),
  setSetting: (key, value) =>
    set((s) => {
      const settings = { ...s.settings, [key]: value };
      try {
        window.localStorage.setItem("epubReaderSettings", JSON.stringify(settings));
      } catch {
        /* ignore */
      }
      return { settings };
    }),

  zen: false,
  setZen: (v) => set({ zen: v }),

  loadLibrary: async () => {
    set({ loadingLibrary: true });
    try {
      const [library, progress] = await Promise.all([getAllBookMeta(), getAllProgress()]);
      const progressById: Record<string, ProgressRecord> = {};
      for (const p of progress) progressById[p.id] = p;
      set({ library, progressById, loadingLibrary: false });
    } catch (e: any) {
      set({ error: e?.message || "Failed to load library", loadingLibrary: false });
    }
  },

  seedExampleBook: async () => {
    if (typeof window === "undefined" || exampleSeedInFlight) return;
    try {
      if (window.localStorage.getItem(EXAMPLE_DISMISS_KEY) === "true") return;
    } catch {
      /* ignore */
    }
    exampleSeedInFlight = true;
    try {
      // Already seeded (present under its content hash) → nothing to do.
      const existing = await getAllBookMeta();
      if (existing.some((b) => b.isExample)) return;

      const res = await fetch(EXAMPLE_BOOK_URL);
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      // openEpub derives id = content hash - the same id openBook will compute
      // later, so reading progress keys line up. Keep it as the stored id.
      const epub = await openEpub(buf.slice(0));
      const coverDataUrl = await coverThumbnailDataUrl(epub);
      try {
        epub._book?.destroy?.();
      } catch {
        /* ignore */
      }
      await putBook({
        id: epub.id,
        title: epub.title,
        author: epub.author,
        language: epub.language,
        coverDataUrl,
        size: buf.byteLength,
        addedAt: 0, // sorts below the user's own books once they add any
        isExample: true,
        file: buf,
      });
      await get().loadLibrary();
    } catch {
      /* offline or sample missing - just skip the example, never surface an error */
    } finally {
      exampleSeedInFlight = false;
    }
  },

  addEpub: async (file, source = "own") => {
    set({ loadingBook: true, error: null });
    try {
      const buf = await file.arrayBuffer();
      const id = await hashBytes(buf);
      const existing = await getBook(id);
      if (!existing) {
        const epub = await openEpub(buf.slice(0)); // slice: keep original bytes for storage
        const coverDataUrl = await coverThumbnailDataUrl(epub);
        await putBook({
          id,
          title: epub.title,
          author: epub.author,
          language: epub.language,
          coverDataUrl,
          size: file.size,
          addedAt: Date.now(),
          source,
          file: buf,
        });
      }
      await get().loadLibrary();
      set({ loadingBook: false });
      return id;
    } catch (e: any) {
      const msg =
        e instanceof DrmProtectedError
          ? e.message
          : e?.message || "Could not read this EPUB file.";
      set({ error: msg, loadingBook: false });
      return null;
    }
  },

  openBook: async (id) => {
    set({ loadingBook: true, error: null });
    try {
      const record = await getBook(id);
      if (!record) throw new Error("Book not found in your library.");
      const epub = await openEpub(record.file);
      const progress = await getProgress(id);
      set({ currentBook: epub, scan: null, loadingBook: false });
      const startIndex =
        progress && progress.chapterIndex >= 0
          ? progress.chapterIndex
          : epub.chapters[0]?.index ?? -1;
      await get().selectChapter(startIndex);
      if (progress?.page) set({ page: progress.page });
      set({ pendingScrollPct: progress?.scrollPct || null });
      // Background whole-book scan (chars / kanji); cached, so usually instant.
      scanBook(epub)
        .then((scan) => {
          if (get().currentBook?.id === epub.id) set({ scan });
        })
        .catch(() => {});
    } catch (e: any) {
      set({
        error: e instanceof DrmProtectedError ? e.message : e?.message || "Could not open book.",
        loadingBook: false,
      });
    }
  },

  selectChapter: async (spineIndex) => {
    const book = get().currentBook;
    if (!book) return;
    set({ loadingChapter: true, error: null });
    try {
      const pages = await getChapterPages(book, spineIndex);
      set((s) => ({
        chapterIndex: spineIndex,
        chapterLoadId: s.chapterLoadId + 1,
        pages,
        page: 0,
        loadingChapter: false,
      }));
      const record: ProgressRecord = {
        id: book.id,
        chapterIndex: spineIndex,
        page: 0,
        scrollPct: 0,
        updatedAt: Date.now(),
        pct: computePct(book, get().scan, spineIndex, pages.length ? 1 / pages.length : 0),
      };
      set((s) => ({ progressById: { ...s.progressById, [book.id]: record } }));
      await putProgress(record);
    } catch (e: any) {
      set({ error: e?.message || "Could not load chapter.", loadingChapter: false });
    }
  },

  syncScrollPosition: (spineIndex, scrollPct) => {
    const { currentBook, chapterIndex, scan } = get();
    if (!currentBook) return;
    if (spineIndex !== chapterIndex) set({ chapterIndex: spineIndex });
    const record: ProgressRecord = {
      id: currentBook.id,
      chapterIndex: spineIndex,
      page: 0,
      scrollPct,
      updatedAt: Date.now(),
      pct: computePct(currentBook, scan, spineIndex, scrollPct / 100),
    };
    set((s) => ({ progressById: { ...s.progressById, [currentBook.id]: record } }));
    putProgress(record).catch(() => {});
  },

  clearPendingScroll: () => set({ pendingScrollPct: null }),

  setPage: (page) => {
    const { currentBook, chapterIndex, pages, scan } = get();
    const clamped = Math.max(0, Math.min(page, pages.length - 1));
    set({ page: clamped });
    if (currentBook) {
      const record: ProgressRecord = {
        id: currentBook.id,
        chapterIndex,
        page: clamped,
        scrollPct: 0,
        updatedAt: Date.now(),
        pct: computePct(currentBook, scan, chapterIndex, pages.length ? (clamped + 1) / pages.length : 0),
      };
      set((s) => ({ progressById: { ...s.progressById, [currentBook.id]: record } }));
      putProgress(record).catch(() => {});
    }
  },

  closeBook: () => {
    const book = get().currentBook;
    try {
      book?._book?.destroy?.();
    } catch {
      /* ignore */
    }
    set({
      currentBook: null,
      scan: null,
      chapterIndex: -1,
      pages: [],
      page: 0,
      pendingScrollPct: null,
      zen: false,
    });
  },

  removeBook: async (id) => {
    // Deleting the seeded example is a deliberate dismissal - remember it so the
    // book doesn't reappear on the next visit.
    if (get().library.find((b) => b.id === id)?.isExample && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(EXAMPLE_DISMISS_KEY, "true");
      } catch {
        /* ignore */
      }
    }
    await deleteBook(id);
    if (get().currentBook?.id === id) get().closeBook();
    await get().loadLibrary();
  },
}));

export { chapterPos, computePct };
