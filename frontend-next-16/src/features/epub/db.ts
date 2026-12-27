// Minimal IndexedDB wrapper for the client-only EPUB library. Stores the raw
// EPUB file (so books survive reloads) plus lightweight metadata and per-book
// reading progress. No external dependency.

const DB_NAME = "hanabira-epub";
const DB_VERSION = 3;
const STORE_BOOKS = "books";
const STORE_PROGRESS = "progress";
const STORE_BOOKMARKS = "bookmarks";
const STORE_STATS = "stats"; // per-day, per-book reading activity
const STORE_SCAN = "scan"; // cached whole-book text analysis

/** Where a book came from. "own" = a file the reader added (needs an
 *  account); "sample" = books Hanabira provides; "aozora" = imported by an
 *  older version (both open to all). */
export type BookSource = "own" | "sample" | "aozora";

export interface BookMeta {
  id: string;
  title: string;
  author: string;
  language: string;
  coverDataUrl: string | null;
  size: number;
  addedAt: number;
  /** True for the bundled showcase book seeded into a fresh library. */
  isExample?: boolean;
  /** Missing on books added before own files needed an account
   *  (2026-11-15): those stay free to open, nothing already there is taken away. */
  source?: BookSource;
}

export interface BookRecord extends BookMeta {
  /** The original .epub bytes. */
  file: ArrayBuffer;
}

export interface ProgressRecord {
  id: string;
  chapterIndex: number;
  page: number;
  scrollPct: number;
  updatedAt: number;
  /** Whole-book completion, 0–100 (char-weighted once the book scan exists). */
  pct?: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PROGRESS)) {
        db.createObjectStore(STORE_PROGRESS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_BOOKMARKS)) {
        const bm = db.createObjectStore(STORE_BOOKMARKS, { keyPath: "id", autoIncrement: true });
        bm.createIndex("bookId", "bookId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_STATS)) {
        db.createObjectStore(STORE_STATS, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(STORE_SCAN)) {
        db.createObjectStore(STORE_SCAN, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const req = fn(transaction.objectStore(store));
        req.onsuccess = () => resolve(req.result as T);
        req.onerror = () => reject(req.error);
        transaction.oncomplete = () => db.close();
      })
  );
}

export async function putBook(record: BookRecord): Promise<void> {
  await tx(STORE_BOOKS, "readwrite", (s) => s.put(record));
}

export async function getBook(id: string): Promise<BookRecord | undefined> {
  return tx<BookRecord | undefined>(STORE_BOOKS, "readonly", (s) => s.get(id));
}

export async function deleteBook(id: string): Promise<void> {
  await tx(STORE_BOOKS, "readwrite", (s) => s.delete(id));
  await tx(STORE_PROGRESS, "readwrite", (s) => s.delete(id));
  await tx(STORE_SCAN, "readwrite", (s) => s.delete(id)).catch(() => {});
  // Reading stats are intentionally kept - they are the user's history.
}

/** All books, metadata only (file bytes stripped to keep the list light). */
export async function getAllBookMeta(): Promise<BookMeta[]> {
  const all = await tx<BookRecord[]>(STORE_BOOKS, "readonly", (s) => s.getAll());
  return (all || [])
    .map(({ file, ...meta }) => meta)
    .sort((a, b) => b.addedAt - a.addedAt);
}

export async function getProgress(id: string): Promise<ProgressRecord | undefined> {
  return tx<ProgressRecord | undefined>(STORE_PROGRESS, "readonly", (s) => s.get(id));
}

export async function putProgress(record: ProgressRecord): Promise<void> {
  await tx(STORE_PROGRESS, "readwrite", (s) => s.put(record));
}

/** Progress for every book - powers the library's progress bars / continue strip. */
export async function getAllProgress(): Promise<ProgressRecord[]> {
  const all = await tx<ProgressRecord[]>(STORE_PROGRESS, "readonly", (s) => s.getAll());
  return all || [];
}

// ---------- Reading stats (per day, per book) ----------

export interface ReadingStat {
  /** `${date}|${bookId}` */
  key: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  bookId: string;
  /** Characters read (whitespace excluded). */
  chars: number;
  /** Active reading time in milliseconds. */
  ms: number;
}

/** Local calendar day as YYYY-MM-DD. */
export function statDate(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Accumulate reading activity into today's record for the book. */
export async function addReadingStat(bookId: string, chars: number, ms: number): Promise<void> {
  if (chars <= 0 && ms <= 0) return;
  const date = statDate();
  const key = `${date}|${bookId}`;
  const existing = await tx<ReadingStat | undefined>(STORE_STATS, "readonly", (s) => s.get(key));
  await tx(STORE_STATS, "readwrite", (s) =>
    s.put({
      key,
      date,
      bookId,
      chars: (existing?.chars || 0) + chars,
      ms: (existing?.ms || 0) + ms,
    })
  );
}

/** Every stat record - the dataset is tiny (one row per book per day). */
export async function getAllReadingStats(): Promise<ReadingStat[]> {
  const all = await tx<ReadingStat[]>(STORE_STATS, "readonly", (s) => s.getAll());
  return all || [];
}

// ---------- Whole-book scan cache ----------

export interface BookScan {
  id: string;
  /** Characters per spine index (whitespace excluded). */
  chapterChars: Record<number, number>;
  totalChars: number;
  uniqueKanji: number;
  /** Most frequent kanji, descending: [kanji, count]. */
  topKanji: [string, number][];
  scannedAt: number;
  /** 2 = word frequencies included. Absent/other = kanji-only scan (v1),
   *  treated as a cache miss so tokenization is retried on the next open. */
  scanVersion?: number;
  /** Total counted word occurrences across the book (scan v2). */
  totalTokens?: number;
  /** Dictionary-form word frequencies, descending: [word, count] (scan v2, capped). */
  words?: [string, number][];
  /** Every distinct kanji in the book as one compact string (newer scans only;
   *  older cached scans fall back to kanji derived from `words`). */
  kanjiChars?: string;
}

export async function getScan(id: string): Promise<BookScan | undefined> {
  return tx<BookScan | undefined>(STORE_SCAN, "readonly", (s) => s.get(id));
}

export async function putScan(record: BookScan): Promise<void> {
  await tx(STORE_SCAN, "readwrite", (s) => s.put(record));
}

export interface Bookmark {
  id?: number;
  bookId: string;
  chapterIndex: number;
  chapterLabel: string;
  page: number;
  note: string;
  excerpt: string;
  createdAt: number;
}

export async function addBookmark(record: Bookmark): Promise<void> {
  await tx(STORE_BOOKMARKS, "readwrite", (s) => s.add(record));
}

export async function getBookmarks(bookId: string): Promise<Bookmark[]> {
  const all = await openDb().then(
    (db) =>
      new Promise<Bookmark[]>((resolve, reject) => {
        const t = db.transaction(STORE_BOOKMARKS, "readonly");
        const idx = t.objectStore(STORE_BOOKMARKS).index("bookId");
        const req = idx.getAll(bookId);
        req.onsuccess = () => resolve(req.result as Bookmark[]);
        req.onerror = () => reject(req.error);
        t.oncomplete = () => db.close();
      })
  );
  return (all || []).sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteBookmark(id: number): Promise<void> {
  await tx(STORE_BOOKMARKS, "readwrite", (s) => s.delete(id));
}
