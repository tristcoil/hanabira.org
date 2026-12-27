// IndexedDB for the light-novel photo reader. OCR pages are quota-debited
// server-side and the extracted TEXT is the durable product - pages persist
// here forever (unlike images, which stay session-only object URLs; re-drop
// the same files to see them again - same fingerprint, same book).
// Same hand-rolled pattern as features/manga/db.ts.

const DB_NAME = "hanabira-books";
const DB_VERSION = 2;
const STORE_BOOKS = "books";
/** v2: the book's word list (dictionary form -> count), cached by text hash. */
const STORE_SCANS = "scans";

/** Keep at most this many books; oldest (by updatedAt) are pruned on save. */
const MAX_BOOKS = 30;

export interface NovelOcrLine {
  text: string;
  /** [x, y, w, h] in natural-image pixels. */
  box: [number, number, number, number];
  vertical: boolean;
  confidence: number;
  /** NDL layout class (line_main, line_title, line_caption, …). */
  type: string;
  /** Whether the line is part of the reading text (vs furniture/rubi). */
  in_text: boolean;
}

export interface BookPage {
  text: string;
  lines?: NovelOcrLine[];
}

export interface BookRecord {
  /** Fingerprint of the loaded file set (names + sizes). */
  id: string;
  title: string;
  pageCount: number;
  /** OCR result per page index. */
  pages: Record<number, BookPage>;
  /** Cached AI tool results: pageIndex -> toolId -> markdown. */
  aiCache: Record<number, Record<string, string>>;
  lastPage: number;
  updatedAt: number;
}

/** A book's word frequencies, as the coverage chip and encounters read them.
 *  Words and counts only - computed on the device from the OCR'd text. */
export interface BookWordScan {
  /** The book id. */
  id: string;
  /** bookTextHash of the text the words were counted in. */
  hash: string;
  words: [string, number][];
  totalTokens: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_SCANS)) {
        db.createObjectStore(STORE_SCANS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // A newer tab upgrading the schema must never wait on this one.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest,
  store: string = STORE_BOOKS
): Promise<T> {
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

export async function getBook(id: string): Promise<BookRecord | undefined> {
  return tx<BookRecord | undefined>("readonly", (s) => s.get(id));
}

export async function getAllBooks(): Promise<BookRecord[]> {
  const all = await tx<BookRecord[]>("readonly", (s) => s.getAll());
  return (all || []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteBook(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
  await deleteBookScan(id);
}

export async function putBook(record: BookRecord): Promise<void> {
  await tx("readwrite", (s) => s.put(record));
  try {
    const all = await tx<BookRecord[]>("readonly", (s) => s.getAll());
    if (all && all.length > MAX_BOOKS) {
      const excess = all.sort((a, b) => b.updatedAt - a.updatedAt).slice(MAX_BOOKS);
      for (const v of excess) {
        await tx("readwrite", (s) => s.delete(v.id));
        await deleteBookScan(v.id);
      }
    }
  } catch {
    // pruning is best-effort
  }
}

/** The cached word list of a book (any text version - compare its hash). */
export async function getBookScan(id: string): Promise<BookWordScan | undefined> {
  return tx<BookWordScan | undefined>("readonly", (s) => s.get(id), STORE_SCANS);
}

export async function putBookScan(scan: BookWordScan): Promise<void> {
  await tx("readwrite", (s) => s.put(scan), STORE_SCANS);
}

async function deleteBookScan(id: string): Promise<void> {
  try {
    await tx("readwrite", (s) => s.delete(id), STORE_SCANS);
  } catch {
    // the scan is a cache - a stale one is replaced on the next open
  }
}

/** Identifies one version of a book's text (a re-OCR'd or corrected page
 *  changes it): length plus djb2. Never leaves the device. */
export function bookTextHash(text: string): string {
  return `${text.length}:${hashString(text)}`;
}

/** djb2 over a string - stable, tiny, good enough for a file-set fingerprint. */
function hashString(str: string): string {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

/** Book fingerprint from the loaded files (order-sensitive: files arrive
 *  natural-sorted, so the same book always produces the same id). */
export function bookFingerprint(files: { name: string; size: number }[]): string {
  const sig = files.map((f) => `${f.name}:${f.size}`).join("|");
  return `b1:${files.length}:${hashString(sig)}`;
}

/** Human title guess from the dropped files: shared filename prefix if any. */
export function guessBookTitle(files: { name: string }[]): string {
  if (!files.length) return "Untitled book";
  const stems = files.map((f) => f.name.replace(/\.[^.]+$/, ""));
  let prefix = stems[0];
  for (const s of stems.slice(1)) {
    while (prefix && !s.startsWith(prefix)) prefix = prefix.slice(0, -1);
    if (!prefix) break;
  }
  const cleaned = prefix.replace(/[\s_\-–0-9()\[\]]+$/g, "").trim();
  return cleaned || stems[0] || "Untitled book";
}
