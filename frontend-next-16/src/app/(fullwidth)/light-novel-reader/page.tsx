"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowLeftIcon,
  ArrowDownTrayIcon,
  BookOpenIcon,
  BoltIcon,
  CameraIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardDocumentIcon,
  CloudArrowUpIcon,
  PencilIcon,
  PencilSquareIcon,
  SparklesIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { useUser } from "@/lib/localUser";

// Parser engine + shared word panels (store-driven, same wiring as the EPUB reader)
import { useParserStore } from "@/features/parser/store";
import WordAnalysisModal from "@/components-parser/WordAnalysisModal";
import WordAnalysisSidebar from "@/components-parser/WordAnalysisSidebar";
import WordBottomSheet from "@/components-parser/WordBottomSheet";
import JapaneseTextParser from "@/components-parser/JapaneseTextParser";
import "@/styles/text-parser.css";

import { getTokensCached, makeAuthedRequest } from "@/features/parser/auth";
import { useToast } from "@/components/ui/ToastProvider";
import { useKnownKanji } from "@/features/coverage/useKnownKanji";
import { extractKanji } from "@/features/coverage/knownKanji";
import LearnKanjiHere from "@/features/coverage/LearnKanjiHere";
import {
  BookRecord,
  type BookWordScan,
  bookFingerprint,
  bookTextHash,
  deleteBook,
  getAllBooks,
  getBook,
  getBookScan,
  guessBookTitle,
  putBook,
  putBookScan,
} from "@/features/books/db";
import BookAiTools from "@/features/books/BookAiTools";
import { tokenizeSubtitleText, summarizeVideoCoverage } from "@/features/coverage/videoCoverage";
import { useWordKnowledge } from "@/features/parser/wordKnowledge";
import CoverageChipWithGap from "@/components/coverage/CoverageChipWithGap";
import { CONTENT_ID, isEncounterSyncEnabled, sendLexemeEncounters } from "@/features/knowledge/encounterSync";
import { statDate } from "@/features/epub/db";

const IMAGE_FILE_RE = /\.(png|jpe?g|webp|bmp|gif|avif)$/i;
const ARCHIVE_FILE_RE = /\.(zip|cbz)$/i;
const AUTO_AI_LS_KEY = "lightNovelReader.autoAi.v1";
/** Word scan waits this long after the text last changed (page edits, OCR). */
const SCAN_DEBOUNCE_MS = 2000;
/** Encounters: the EPUB reader's bar - 5 minutes with this book open today. */
const ENCOUNTER_READ_MS = 5 * 60_000;
const ENCOUNTER_TICK_MS = 30_000;
/** Muted meta text, not a tinted chip: the page text stays the hero.
 *  #6b7280 = gray-500 spelled out - text-parser.css brightens .text-gray-500
 *  inside .text-parser-page in dark mode. */
const QUIET_CHIP =
  "text-[#6b7280] dark:text-[#81a1c1] font-normal hover:bg-gray-100 dark:hover:bg-[#434c5e] hover:text-gray-800 dark:hover:text-[#d8dee9]";

function levelDotClass(pct: number): string {
  return pct >= 95
    ? "bg-green-500 dark:bg-[#a3be8c]"
    : pct >= 85
      ? "bg-blue-500 dark:bg-[#88c0d0]"
      : pct >= 70
        ? "bg-yellow-400 dark:bg-[#ebcb8b]"
        : "bg-orange-400 dark:bg-[#d08770]";
}

/** Today's reading time for a book and whether its encounter batch went out -
 *  one localStorage record per book, replaced each day, so keys never pile up. */
interface EncounterDay {
  day: string;
  ms: number;
  sent: boolean;
}

function readEncounterDay(key: string): EncounterDay {
  const day = statDate();
  try {
    const r = JSON.parse(localStorage.getItem(key) || "null");
    if (r && r.day === day && typeof r.ms === "number") return { day, ms: r.ms, sent: Boolean(r.sent) };
  } catch {
    /* unreadable - start today's record over */
  }
  return { day, ms: 0, sent: false };
}

function naturalSort(a: File, b: File): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
}

/** Encode a page image for OCR, capped at 1800px. JPEG re-encoding of crisp
 *  rendered text measurably hurts the OCR engine (0.00% → 2.00% CER on the
 *  eval set - see scripts/novel-ocr-eval), so originals pass through
 *  untouched and resizes keep PNG for screenshot sources; only camera-photo
 *  sources (already JPEG-soft) re-encode as JPEG. */
async function fileToOcrB64(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target?.result as string);
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
  return new Promise<string>((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      const MAX = 1800;
      let w = img.naturalWidth,
        h = img.naturalHeight;
      if (w <= MAX && h <= MAX) {
        resolve(dataUrl.split(",")[1]);
        return;
      }
      if (w >= h) {
        h = Math.round((h * MAX) / w);
        w = MAX;
      } else {
        w = Math.round((w * MAX) / h);
        h = MAX;
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
      const isPng = file.type === "image/png" || /\.png$/i.test(file.name);
      resolve(
        (isPng ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.92)).split(",")[1]
      );
    };
    img.onerror = () => reject(new Error("Failed to decode image"));
    img.src = dataUrl;
  });
}

interface OcrProgress {
  submitted: number;
  completed: number;
  total: number;
  phase: "uploading" | "processing";
  tasksAhead?: number;
}

function LightNovelReaderPage() {
  const { user } = useUser();
  const userId = user?.sub || "";
  const { showToast } = useToast();

  // Parser store wiring
  const setStoreUserId = useParserStore((s) => s.setUserId);
  const setTargetLanguage = useParserStore((s) => s.setTargetLanguage);
  const selectWord = useParserStore((s) => s.selectWord);
  const resetWordPanel = useParserStore((s) => s.resetWordPanel);
  const showWordModal = useParserStore((s) => s.showWordModal);
  const closeWordPanel = useParserStore((s) => s.closeWordPanel);
  const wordDetailsDisplay = useParserStore((s) => s.wordDetailsDisplay);
  const isSidebarPinned = useParserStore((s) => s.isSidebarPinned);
  const toggleSidebarPin = useParserStore((s) => s.toggleSidebarPin);

  // Library + open book
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [book, setBook] = useState<BookRecord | null>(null);
  // Kanji coverage of everything OCR'd so far in this book (portal-wide
  // knowledge: flashcards + drawing). Null until both sides exist.
  const knownKanji = useKnownKanji();
  const kanjiCoverage = useMemo(() => {
    if (!knownKanji || !book) return null;
    const chars = extractKanji(
      Object.values(book.pages)
        .map((p) => p?.text ?? "")
        .join("")
    );
    if (chars.length === 0) return null;
    let known = 0;
    for (const ch of chars) if (knownKanji.known.has(ch)) known += 1;
    return { known, total: chars.length, pct: Math.round((known / chars.length) * 100) };
  }, [knownKanji, book]);
  const [pageIdx, setPageIdx] = useState(0);
  // Images live only for this session (object URLs by page index); text persists.
  const [sessionImages, setSessionImages] = useState<Record<number, string>>({});
  const sessionFilesRef = useRef<Record<number, File>>({});
  const bookRef = useRef<BookRecord | null>(null);
  bookRef.current = book;

  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null);
  const [ocrError, setOcrError] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [aiOcrBusy, setAiOcrBusy] = useState(false);
  const [titleEditing, setTitleEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [autoAi, setAutoAi] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const stopRef = useRef(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setTargetLanguage("ja");
    resetWordPanel();
    getAllBooks().then(setBooks).catch(() => {});
    try {
      setAutoAi(localStorage.getItem(AUTO_AI_LS_KEY) === "1");
    } catch {}
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      stopRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (userId) setStoreUserId(userId);
  }, [userId, setStoreUserId]);

  const persistBook = useCallback((record: BookRecord) => {
    record.updatedAt = Date.now();
    putBook(record).catch(() => {});
  }, []);

  /** Update the open book immutably + persist (throttled by caller where hot). */
  const updateBook = useCallback(
    (fn: (b: BookRecord) => BookRecord) => {
      setBook((prev) => {
        if (!prev) return prev;
        const next = fn(prev);
        persistBook(next);
        return next;
      });
    },
    [persistBook]
  );

  // ── Import ────────────────────────────────────────────────────────────────

  const loadFiles = useCallback(
    async (all: File[]) => {
      const images: File[] = all.filter((f) => f.type.startsWith("image/") || IMAGE_FILE_RE.test(f.name));
      const archives = all.filter((f) => ARCHIVE_FILE_RE.test(f.name));
      for (const arch of archives) {
        try {
          const JSZip = (await import("jszip")).default;
          const zip = await JSZip.loadAsync(arch);
          for (const entry of Object.values(zip.files)) {
            if (entry.dir) continue;
            const base = entry.name.split("/").pop()!;
            if (base.startsWith(".")) continue;
            if (IMAGE_FILE_RE.test(base)) {
              const blob = await entry.async("blob");
              images.push(new File([blob], base, { type: "image/png" }));
            }
          }
        } catch {
          showToast({ type: "error", message: `Could not open ${arch.name}`, description: "The archive appears to be corrupt or unsupported.", duration: 6000 });
        }
      }
      if (!images.length) {
        showToast({ type: "error", message: "No images found", description: "Drop page screenshots (PNG/JPG) or a ZIP of them.", duration: 6000 });
        return;
      }
      images.sort(naturalSort);

      const fingerprint = bookFingerprint(images.map((f) => ({ name: f.name, size: f.size })));
      let record = await getBook(fingerprint).catch(() => undefined);
      if (!record) {
        record = {
          id: fingerprint,
          title: guessBookTitle(images),
          pageCount: images.length,
          pages: {},
          aiCache: {},
          lastPage: 0,
          updatedAt: Date.now(),
        };
      }

      // Session images for the verify view
      const urls: Record<number, string> = {};
      sessionFilesRef.current = {};
      images.forEach((f, i) => {
        urls[i] = URL.createObjectURL(f);
        sessionFilesRef.current[i] = f;
      });
      setSessionImages(urls);

      setBook(record);
      persistBook(record);
      setPageIdx(record.lastPage > 0 && record.lastPage < record.pageCount ? record.lastPage : 0);
      setOcrError("");
      const restored = Object.keys(record.pages).length;
      if (restored > 0) {
        showToast({ type: "success", message: `Restored ${restored} OCR'd page${restored !== 1 ? "s" : ""}`, description: "Previously extracted text loaded from this browser.", duration: 6000 });
      }
      getAllBooks().then(setBooks).catch(() => {});
    },
    [persistBook, showToast]
  );

  const openSavedBook = useCallback(
    (record: BookRecord) => {
      setSessionImages({});
      sessionFilesRef.current = {};
      setBook(record);
      setPageIdx(record.lastPage > 0 && record.lastPage < record.pageCount ? record.lastPage : 0);
      setOcrError("");
    },
    []
  );

  // ── OCR queue (whole book) ────────────────────────────────────────────────

  const uncachedWithImages = useMemo(() => {
    if (!book) return [];
    return Array.from({ length: book.pageCount }, (_, i) => i).filter(
      (i) => !book.pages[i] && sessionFilesRef.current[i]
    );
    // sessionImages in deps: files ref fills together with the urls state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, sessionImages]);

  const stopOcr = useCallback(() => {
    stopRef.current = true;
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    setOcrProgress(null);
  }, []);

  // The reader's Stop: the server drops the queued pages and refunds every
  // page not read (stopping used to leave the job running on the full charge).
  const ocrJobRef = useRef<string | null>(null);
  const cancelOcr = useCallback(() => {
    const jobId = ocrJobRef.current;
    ocrJobRef.current = null;
    if (jobId) void makeAuthedRequest("POST", `/f-api/v1/novel-queue/cancel/${jobId}`).catch(() => {});
    stopOcr();
  }, [stopOcr]);

  const runBookOcr = useCallback(async () => {
    if (!bookRef.current) return;
    if (ocrProgress) return;
    let indices = [...uncachedWithImages];
    if (!indices.length) return;
    setOcrError("");
    stopRef.current = false;
    setOcrProgress({ submitted: 0, completed: 0, total: indices.length, phase: "uploading" });

    try {
      let jobId: string | null = null;
      for (let n = 0; n < indices.length; n++) {
        if (stopRef.current) return;
        const idx = indices[n];
        const image_b64 = await fileToOcrB64(sessionFilesRef.current[idx]);
        const res = (await makeAuthedRequest("POST", "/f-api/v1/novel-queue/add-page", {
          image_b64,
          job_id: jobId,
          page_index: idx,
          total: indices.length,
        })) as any;
        if (!jobId) {
          jobId = res.job_id;
          ocrJobRef.current = jobId;
        }
        setOcrProgress({ submitted: n + 1, completed: 0, total: indices.length, phase: "uploading" });
      }

      const poll = async () => {
        if (stopRef.current || !jobId) return stopOcr();
        try {
          const s = (await makeAuthedRequest("GET", `/f-api/v1/novel-queue/status/${jobId}`)) as any;
          setOcrProgress({
            submitted: s.total,
            completed: s.completed,
            total: s.total,
            phase: "processing",
            tasksAhead: s.tasks_ahead,
          });
          const fresh = (s.results ?? []).filter((r: any) => !r.error);
          if (fresh.length) {
            updateBook((b) => {
              const pages = { ...b.pages };
              for (const r of fresh) {
                if (pages[r.page_index]) continue;
                pages[r.page_index] = { text: r.text ?? "", lines: r.lines ?? [] };
              }
              return { ...b, pages };
            });
          }
          if (s.status === "done") {
            ocrJobRef.current = null;
            stopOcr();
            const failed = (s.results ?? []).filter((r: any) => r.error).length;
            if (failed) {
              setOcrError(`${failed} page${failed !== 1 ? "s" : ""} failed (${(s.results ?? []).find((r: any) => r.error)?.error_reason ?? "OCR error"}). Re-run OCR to retry them.`);
            } else {
              showToast({ type: "success", message: "Book OCR complete", description: "All pages extracted - tap any word while you read.", duration: 7000 });
            }
          }
        } catch {
          // transient poll errors: keep trying until stopped
        }
      };
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(poll, 2500);
      poll();
    } catch (err) {
      stopOcr();
      setOcrError((err as Error)?.message || "OCR submission failed");
    }
  }, [ocrProgress, uncachedWithImages, stopOcr, updateBook, showToast]);

  /** Single-page OCR (for a page added later or a failed one). */
  const ocrCurrentPage = useCallback(async () => {
    const file = sessionFilesRef.current[pageIdx];
    if (!file) return;
    setOcrError("");
    setOcrProgress({ submitted: 1, completed: 0, total: 1, phase: "processing" });
    try {
      const image_b64 = await fileToOcrB64(file);
      const r = (await makeAuthedRequest("POST", "/f-api/v1/novel-ocr", { image_b64 })) as any;
      updateBook((b) => ({ ...b, pages: { ...b.pages, [pageIdx]: { text: r.text ?? "", lines: r.lines ?? [] } } }));
    } catch (err) {
      setOcrError((err as Error)?.message || "OCR failed");
    } finally {
      setOcrProgress(null);
    }
  }, [pageIdx, updateBook]);

  // ── Reading state ─────────────────────────────────────────────────────────

  const currentPage = book?.pages[pageIdx];
  const pageText = currentPage?.text ?? "";

  // ── Words in this book (coverage chip + encounters) ───────────────────────
  // The OCR'd text in page order, counted by dictionary form with the shared
  // MeCab tokenizer (stateless d-api parse, as the EPUB book scan) and cached
  // per book by text hash, so a reopened book shows its chip without parsing
  // again. Logged-in only: a signed-out reader sees the page as before. The
  // text stays on the device; only words + counts are ever stored server-side.
  const bookId = book?.id ?? "";
  const bookPages = book?.pages;
  const bookText = useMemo(() => {
    if (!bookPages) return "";
    return Object.keys(bookPages)
      .map(Number)
      .sort((a, b) => a - b)
      .map((i) => bookPages[i]?.text ?? "")
      .filter((t) => t.trim())
      .join("\n");
  }, [bookPages]);
  const [wordScanState, setWordScan] = useState<BookWordScan | null>(null);
  const wordScan = wordScanState && wordScanState.id === bookId ? wordScanState : null;
  const ocrRunning = Boolean(ocrProgress);

  useEffect(() => {
    if (!bookId || !bookText.trim() || ocrRunning) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const hash = bookTextHash(bookText);
    (async () => {
      try {
        const cached = await getBookScan(bookId);
        if (cancelled) return;
        // A stale scan (pages added or fixed since) still beats an empty slot.
        if (cached) setWordScan(cached);
        if (cached?.hash === hash) return;
      } catch {
        /* no cache - parse below */
      }
      timer = setTimeout(async () => {
        try {
          const freq = await tokenizeSubtitleText(bookText);
          if (cancelled || freq.totalTokens === 0) return;
          const scan: BookWordScan = { id: bookId, hash, words: freq.words, totalTokens: freq.totalTokens };
          setWordScan(scan);
          putBookScan(scan).catch(() => {});
        } catch {
          /* tokenizer unreachable - no chip this visit */
        }
      }, SCAN_DEBOUNCE_MS);
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [bookId, bookText, ocrRunning]);

  const wordKnowledge = useWordKnowledge("ja");
  const wordSummary = useMemo(
    () => wordScan && wordKnowledge ? summarizeVideoCoverage(wordScan, wordKnowledge) : null,
    [wordScan, wordKnowledge]
  );

  // Encounters (blueprint §5.2), behind the EPUB reader's guard: once per
  // book per local day, after 5 minutes with this book open and visible.
  // Words + counts only; the "Sync word encounters" toggle opts out.
  useEffect(() => {
    if (!wordScan) return;
    const id = wordScan.id;
    const words = wordScan.words;
    const key = `lnEnc:${id}`;
    let cancelled = false;
    let sending = false;
    let last = Date.now();
    const tick = async () => {
      const now = Date.now();
      const elapsed = Math.min(now - last, 2 * ENCOUNTER_TICK_MS);
      last = now;
      if (sending) return;
      try {
        if (!isEncounterSyncEnabled()) return;
        const rec = readEncounterDay(key);
        if (rec.sent) return;
        if (document.visibilityState === "visible") rec.ms += elapsed;
        localStorage.setItem(key, JSON.stringify(rec));
        if (rec.ms < ENCOUNTER_READ_MS) return;
        sending = true;
        const sent = await sendLexemeEncounters({
          source: "book",
          contentId: CONTENT_ID.lightNovel(id),
          contentTitle: bookRef.current?.title ?? "",
          words,
        });
        if (sent && !cancelled) localStorage.setItem(key, JSON.stringify({ ...readEncounterDay(key), sent: true }));
      } catch {
        // storage blocked or a transient failure - try again next tick
      } finally {
        sending = false;
      }
    };
    const timer = setInterval(tick, ENCOUNTER_TICK_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [wordScan]);

  // Remember reading position (throttled)
  useEffect(() => {
    if (!book) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const b = bookRef.current;
      if (b && b.lastPage !== pageIdx) {
        persistBook({ ...b, lastPage: pageIdx });
        setBook((prev) => prev ? { ...prev, lastPage: pageIdx } : prev);
      }
    }, 800);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageIdx]);

  useEffect(() => {
    setDraftText(pageText);
    setEditMode(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageIdx, book?.id]);

  const goPrev = useCallback(() => setPageIdx((p) => Math.max(0, p - 1)), []);
  const goNext = useCallback(
    () => setPageIdx((p) => Math.min((bookRef.current?.pageCount ?? 1) - 1, p + 1)),
    []
  );

  useEffect(() => {
    if (!book) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target?.tagName === "TEXTAREA" || target?.tagName === "INPUT" || target?.isContentEditable) return;
      if (e.key === "ArrowRight") goNext();
      else if (e.key === "ArrowLeft") goPrev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [book, goNext, goPrev]);

  const handleRecentWordClick = useCallback(
    (word: string, dictionary: string, furigana: string) => {
      selectWord({ original: word, dictionary, furigana, status: "unknown" } as any, [] as any);
    },
    [selectWord]
  );

  const saveDraft = useCallback(() => {
    updateBook((b) => ({ ...b, pages: { ...b.pages, [pageIdx]: { ...(b.pages[pageIdx] ?? {}), text: draftText } } }));
    setEditMode(false);
  }, [draftText, pageIdx, updateBook]);

  const saveTitle = useCallback(() => {
    const t = titleDraft.trim();
    if (t) {
      updateBook((b) => ({ ...b, title: t }));
      getAllBooks().then(setBooks).catch(() => {});
    }
    setTitleEditing(false);
  }, [titleDraft, updateBook]);

  /** Escape hatch: re-OCR the current page with the GPT vision
   *  endpoint for the rare page the local engine mangles.
   *  Fills the edit draft - the user reviews, then saves. */
  const reOcrWithAi = useCallback(async () => {
    const file = sessionFilesRef.current[pageIdx];
    if (!file || aiOcrBusy) return;
    setAiOcrBusy(true);
    setOcrError("");
    try {
      const tokens = await getTokensCached();
      if (!tokens.idToken) throw new Error("Not ready yet. Please try again.");
      const formData = new FormData();
      formData.append("image", file);
      const resp = await fetch("/llm-api/v1/light-novel-ocr", {
        method: "POST",
        headers: { Authorization: `Bearer ${tokens.idToken}` },
        body: formData,
      });
      const data = await resp.json().catch(() => ({} as any));
      if (!resp.ok) {
        throw new Error(data?.error || `AI OCR failed (status ${resp.status})`);
      }
      const text = typeof data?.text === "string" ? data.text : "";
      if (!text.trim()) throw new Error("AI OCR returned no text for this page.");
      setDraftText(text);
      showToast({ type: "success", message: "AI re-OCR complete", description: "Review the result, then press Save.", duration: 7000 });
    } catch (err) {
      setOcrError((err as Error).message || "AI OCR failed");
    } finally {
      setAiOcrBusy(false);
    }
  }, [pageIdx, aiOcrBusy, showToast]);

  const onAiCache = useCallback(
    (forPage: number, toolId: string, content: string) => {
      updateBook((b) => ({
        ...b,
        aiCache: { ...b.aiCache, [forPage]: { ...(b.aiCache[forPage] ?? {}), [toolId]: content } },
      }));
    },
    [updateBook]
  );

  const toggleAutoAi = useCallback(() => {
    setAutoAi((v) => {
      const next = !v;
      try {
        localStorage.setItem(AUTO_AI_LS_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const copyPage = useCallback(() => {
    if (!pageText) return;
    navigator.clipboard?.writeText(pageText).then(() =>
      showToast({ type: "success", message: "Page text copied", duration: 4000 })
    );
  }, [pageText, showToast]);

  const downloadBook = useCallback(() => {
    const b = bookRef.current;
    if (!b) return;
    const all = Array.from({ length: b.pageCount }, (_, i) => b.pages[i]?.text ?? "")
      .join("\n\n")
      .trim();
    const blob = new Blob([all], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${b.title || "book"}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  }, []);

  const removeSavedBook = useCallback(
    async (id: string) => {
      await deleteBook(id).catch(() => {});
      setBooks((prev) => prev.filter((b) => b.id !== id));
      if (bookRef.current?.id === id) setBook(null);
    },
    []
  );

  const ocredCount = book ? Object.keys(book.pages).length : 0;

  // ── Library view ──────────────────────────────────────────────────────────

  if (!book) {
    return (
      <div className="text-parser-page w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-[#eceff4] flex items-center gap-2">
            <BookOpenIcon className="w-7 h-7 text-indigo-600 dark:text-[#88c0d0]" />
            Light Novel Reader
          </h1>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            loadFiles(Array.from(e.dataTransfer.files));
          }}
          className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
            dragOver
              ? "border-indigo-500 dark:border-[#88c0d0] bg-indigo-50 dark:bg-[#5e81ac]/20"
              : "border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#3b4252]"
          }`}
        >
          <CameraIcon className="w-10 h-10 mx-auto text-gray-400 dark:text-[#81a1c1] mb-3" />
          <p className="text-base font-semibold text-gray-900 dark:text-[#eceff4] mb-1">
            Drop your novel page screenshots
          </p>
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] mb-4 max-w-xl mx-auto">
            Screenshot each page of an e-book you own (vertical Japanese text works great), drop the
            images or a ZIP here, and Hanabira turns them into a readable, tappable text book -
            words link to dictionary, SRS and per-page AI analysis.
          </p>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] cursor-pointer shadow-sm">
            <CloudArrowUpIcon className="w-4 h-4" />
            Choose images / ZIP
            <input
              type="file"
              multiple
              accept="image/*,.zip,.cbz"
              className="sr-only"
              onChange={(e) => e.target.files && loadFiles(Array.from(e.target.files))}
            />
          </label>
          <p className="text-xs text-gray-400 dark:text-[#81a1c1] mt-4">
            Pages are OCR'd on your own Hanabira server,
            the text is stored only in your browser, and images never leave your device except for OCR.
          </p>
        </div>

        {/* Saved books */}
        {books.length > 0 && (
          <div className="mt-8">
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-3">Your books</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {books.map((b) => {
                const done = Object.keys(b.pages).length;
                return (
                  <div
                    key={b.id}
                    className="rounded-xl shadow-lg hover:shadow-xl hover:-translate-y-1 transition-all bg-white dark:bg-[#3b4252] dark:border dark:border-[#4c566a] overflow-hidden"
                  >
                    <button onClick={() => openSavedBook(b)} className="w-full text-left p-4">
                      <h3 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] line-clamp-2 mb-1">
                        {b.title}
                      </h3>
                      <p className="text-xs text-gray-500 dark:text-[#81a1c1]">
                        {done}/{b.pageCount} pages extracted · last at page {b.lastPage + 1}
                      </p>
                      <div className="mt-2 h-1.5 rounded-full bg-gray-100 dark:bg-[#2e3440] overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 dark:bg-[#88c0d0]"
                          style={{ width: `${Math.round((done / Math.max(1, b.pageCount)) * 100)}%` }}
                        />
                      </div>
                    </button>
                    <div className="px-4 pb-3 flex justify-end">
                      <button
                        onClick={() => removeSavedBook(b.id)}
                        aria-label={`Delete ${b.title}`}
                        className="text-gray-400 dark:text-[#81a1c1] hover:text-red-500 dark:hover:text-[#bf616a] transition-colors"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-gray-400 dark:text-[#81a1c1] mt-3">
              Extracted text is saved in this browser. Page images are not stored - re-drop the same
              files to see them side-by-side again.
            </p>
          </div>
        )}

        {/* Cluster link: the OCR hub lists every reading tool we ship. */}
      </div>
    );
  }

  // ── Reader view ───────────────────────────────────────────────────────────

  return (
    <div className={`text-parser-page w-full px-4 sm:px-6 lg:px-8 py-6 transition-[padding] duration-300 ${isSidebarPinned ? "lg:pr-[500px]" : ""}`}>
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => setBook(null)}
            className="flex-shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm text-gray-600 dark:text-[#d8dee9] hover:bg-gray-100 dark:hover:bg-[#3b4252] transition-colors"
          >
            <ArrowLeftIcon className="h-4 w-4" /> Books
          </button>
          <span className="text-gray-300 dark:text-[#4c566a] flex-shrink-0">/</span>
          {titleEditing ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveTitle();
                if (e.key === "Escape") setTitleEditing(false);
              }}
              aria-label="Book title"
              className="text-base font-semibold rounded-md px-2 py-0.5 border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
            />
          ) : (
            <>
              <h1 className="text-base font-semibold text-gray-900 dark:text-[#eceff4] truncate leading-tight">
                {book.title}
              </h1>
              <button
                onClick={() => {
                  setTitleDraft(book.title);
                  setTitleEditing(true);
                }}
                aria-label="Rename book"
                className="flex-shrink-0 p-1 text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
              >
                <PencilIcon className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          {book && wordScan && wordSummary && (
            <CoverageChipWithGap
              chipTint={QUIET_CHIP}
              leading={
                <span
                  aria-hidden="true"
                  className={`mr-1.5 inline-block w-1.5 h-1.5 rounded-full ${levelDotClass(wordSummary.pct)}`}
                />
              }
              title={`Share of the words OCR'd so far in this book that you already know${
                (wordSummary.seenPct ?? 0) >= 1 ? ` (+${wordSummary.seenPct}% warming up)` : ""
              }`}
              label={`${wordSummary.pct}% known · ${wordSummary.newWords} new`}
              words={wordScan.words}
              totalTokens={wordScan.totalTokens}
              contentLabel="this book"
              contentId={CONTENT_ID.lightNovel(book.id)}
              contentType="book"
              contentTitle={book.title}
              pct={wordSummary.pct}
              seenPct={wordSummary.seenPct}
              lang="ja"
            />
          )}
          {kanjiCoverage && (
            <span
              className="hidden sm:inline-flex text-xs px-2 py-1 rounded-md bg-purple-50 dark:bg-[#b48ead]/30 text-purple-700 dark:text-[#b48ead] tabular-nums"
              title={`You know ${kanjiCoverage.known} of the ${kanjiCoverage.total} distinct kanji OCR'd so far in this book - flashcards and drawing combined`}
            >
              {kanjiCoverage.pct}% kanji
            </span>
          )}
          {book && (
            <LearnKanjiHere
              className="hidden sm:inline-flex"
              label="in this book"
              compact
              text={Object.values(book.pages).map((p) => p?.text ?? "").join("")}
            />
          )}
          <button
            onClick={toggleAutoAi}
            title="Automatically run Idioms + Vocab List when you open a page"
            aria-pressed={autoAi}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              autoAi
                ? "bg-blue-50 dark:bg-[#5e81ac]/30 border-blue-400 dark:border-[#5e81ac] text-blue-700 dark:text-[#88c0d0]"
                : "bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
            }`}
          >
            <BoltIcon className="w-3.5 h-3.5" /> Auto-AI
          </button>
          <button
            onClick={copyPage}
            aria-label="Copy page text"
            title="Copy page text"
            className="p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            <ClipboardDocumentIcon className="w-4 h-4" />
          </button>
          <button
            onClick={downloadBook}
            aria-label="Download book text"
            title="Download whole book as .txt"
            className="p-1.5 rounded-md text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            <ArrowDownTrayIcon className="w-4 h-4" />
          </button>
          <button
            onClick={() => editMode ? saveDraft() : setEditMode(true)}
            aria-pressed={editMode}
            title={editMode ? "Save corrections" : "Fix OCR text for this page"}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              editMode
                ? "bg-green-50 dark:bg-[#a3be8c]/30 border-green-400 dark:border-[#a3be8c] text-green-700 dark:text-[#a3be8c]"
                : "bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
            }`}
          >
            <PencilSquareIcon className="w-3.5 h-3.5" /> {editMode ? "Save" : "Edit"}
          </button>
        </div>
      </div>

      {/* OCR banner */}
      {uncachedWithImages.length > 0 && !ocrProgress && (
        <div className="mb-4 rounded-md p-4 bg-blue-50 dark:bg-[#5e81ac]/30 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
            <span className="font-semibold">{uncachedWithImages.length}</span> page
            {uncachedWithImages.length !== 1 ? "s" : ""} ready to OCR
            .
          </p>
          <button
            onClick={runBookOcr}
            className={`inline-flex items-center px-3 py-1.5 text-sm font-medium rounded shadow-sm text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]`}
          >
            Extract text
          </button>
        </div>
      )}
      {ocrProgress && (
        <div className="mb-4 rounded-md p-4 bg-blue-50 dark:bg-[#5e81ac]/30">
          <div className="flex justify-between items-center mb-2">
            <p className="text-sm text-gray-700 dark:text-[#d8dee9]">
              {ocrProgress.phase === "uploading"
                ? `Uploading pages… ${ocrProgress.submitted}/${ocrProgress.total}`
                : `Extracting text… ${ocrProgress.completed}/${ocrProgress.total}${ocrProgress.tasksAhead ? ` (${ocrProgress.tasksAhead} pages ahead in queue)` : ""}`}
            </p>
            <button onClick={cancelOcr} className="text-xs text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
              Stop
            </button>
          </div>
          <div className="h-1.5 rounded-full bg-white/60 dark:bg-[#2e3440] overflow-hidden">
            <div
              className="h-full bg-indigo-500 dark:bg-[#88c0d0] transition-all"
              style={{
                width: `${Math.round(((ocrProgress.phase === "uploading" ? ocrProgress.submitted * 0.3 : ocrProgress.total * 0.3 + ocrProgress.completed * 0.7) / Math.max(1, ocrProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}
      {ocrError && (
        <div className="mb-4 rounded-md p-3 bg-red-50 dark:bg-[#bf616a]/20 text-sm text-red-600 dark:text-[#bf616a]">
          {ocrError}
        </div>
      )}

      {/* Page content */}
      <div className="bg-white dark:bg-[#3b4252] shadow dark:shadow-lg rounded-lg overflow-hidden">
        <div className="px-4 py-5 sm:p-6">
          {editMode ? (
            <div className={`grid gap-4 ${sessionImages[pageIdx] ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"}`}>
              {sessionImages[pageIdx] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={sessionImages[pageIdx]}
                  alt={`Page ${pageIdx + 1} original`}
                  className="w-full rounded-md border border-gray-200 dark:border-[#4c566a]"
                />
              )}
              <div>
                <textarea
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  rows={18}
                  aria-label="Corrected page text"
                  className="block w-full rounded-md py-2 px-3 text-sm leading-7 border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
                />
                {sessionImages[pageIdx] && (
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <p className="text-xs text-gray-400 dark:text-[#81a1c1]">
                      Engine missed something? Try the AI vision model instead.
                    </p>
                    <button
                      onClick={reOcrWithAi}
                      disabled={aiOcrBusy}
                      title="Re-read this page with the AI vision model (uses your OpenAI key)"
                      className={`flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        aiOcrBusy
                          ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] border-gray-200 dark:border-[#4c566a] cursor-not-allowed"
                          : "bg-white dark:bg-[#434c5e] border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                      }`}
                    >
                      <SparklesIcon className="w-3.5 h-3.5" />
                      {aiOcrBusy ? "Re-reading…" : "Re-OCR with AI"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : pageText ? (
            <JapaneseTextParser inputText={pageText} inputMode="book" hideColorPicker standalone />
          ) : (
            <div className="text-center py-10">
              <p className="text-gray-500 dark:text-[#81a1c1] italic mb-4">
                This page hasn't been extracted yet.
              </p>
              {sessionImages[pageIdx] ? (
                <button
                  onClick={ocrCurrentPage}
                  disabled={Boolean(ocrProgress)}
                  className={`inline-flex items-center px-3 py-1.5 text-sm font-medium rounded shadow-sm ${
                    !ocrProgress
                      ? "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                      : "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                  }`}
                >
                  OCR this page
                </button>
              ) : (
                <p className="text-xs text-gray-400 dark:text-[#81a1c1]">
                  Re-drop the book's image files on the Books screen to OCR it (same files; finished pages are kept).
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Page nav */}
      <div className="mt-4 flex items-center justify-center gap-3">
        <button
          onClick={goPrev}
          disabled={pageIdx === 0}
          aria-label="Previous page"
          className={`p-2 rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] ${
            pageIdx === 0 ? "text-gray-300 dark:text-[#4c566a] cursor-not-allowed" : "text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          }`}
        >
          <ChevronLeftIcon className="w-4 h-4" />
        </button>
        <select
          value={pageIdx}
          onChange={(e) => setPageIdx(Number(e.target.value))}
          aria-label="Jump to page"
          className="px-2 py-1.5 rounded-md border text-xs bg-white dark:bg-[#2e3440] border-gray-300 dark:border-[#4c566a] text-gray-700 dark:text-[#eceff4] focus:border-blue-500 dark:focus:border-[#88c0d0]"
        >
          {Array.from({ length: book.pageCount }, (_, i) => (
            <option key={i} value={i}>
              Page {i + 1}{book.pages[i] ? "" : " ·"}
            </option>
          ))}
        </select>
        <span className="text-xs text-gray-400 dark:text-[#81a1c1]">
          {ocredCount}/{book.pageCount} extracted
        </span>
        <button
          onClick={goNext}
          disabled={pageIdx >= book.pageCount - 1}
          aria-label="Next page"
          className={`p-2 rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] ${
            pageIdx >= book.pageCount - 1 ? "text-gray-300 dark:text-[#4c566a] cursor-not-allowed" : "text-gray-600 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
          }`}
        >
          <ChevronRightIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Per-page AI tools */}
      {pageText && !editMode && (
        <BookAiTools
          text={pageText}
          pageIndex={pageIdx}
          cache={book.aiCache[pageIdx] ?? {}}
          onCache={onAiCache}
          autoRun={autoAi}
        />
      )}

      {/* Word detail panels - store-driven, shared with the text parser */}
      <WordBottomSheet isOpen={showWordModal} onClose={() => closeWordPanel()} onRecentWordClick={handleRecentWordClick} />
      {wordDetailsDisplay === "modal" ? (
        <WordAnalysisModal isOpen={showWordModal} onClose={() => closeWordPanel()} onRecentWordClick={handleRecentWordClick} />
      ) : (
        <WordAnalysisSidebar
          isOpen={showWordModal}
          onClose={() => closeWordPanel()}
          isPinned={isSidebarPinned}
          dockWhenPinned
          onTogglePin={toggleSidebarPin}
          onRecentWordClick={handleRecentWordClick}
        />
      )}
    </div>
  );
}

// Browser-only APIs (IndexedDB, object URLs) - render client-side.
export default dynamic(() => Promise.resolve(LightNovelReaderPage), { ssr: false });
