// Minimal IndexedDB wrapper for the manga reader. Mokuro OCR pages are
// quota-debited server-side, so results must survive reloads: we persist the
// per-volume OCR block cache plus the last-read page, keyed by a fingerprint
// of the loaded files. Same hand-rolled pattern as features/epub/db.ts -
// no external dependency.

import { djb2 } from "./pageHash";

const DB_NAME = "hanabira-manga";
const DB_VERSION = 3;
const STORE_VOLUMES = "volumes";
/**
 * Per-page OCR, keyed by a hash of the page's bytes (features/manga/pageHash).
 * The volume record keeps its own copy for the volume it belongs to; this store
 * is the one that survives the volume being renamed, re-zipped or regrouped,
 * so quota is never spent twice on the same image.
 */
const STORE_PAGE_OCR = "pageOcr";

/** Roughly 100 volumes' worth of pages; a page's blocks are a few KB of text. */
const MAX_PAGE_OCR = 20_000;

/**
 * Opt-in copies of a volume's page images, keyed `${volumeId}:${index}`. This is
 * the ONLY place bytes are ever kept, it happens per volume on an explicit
 * "keep on this device", and it stays on the user's own machine - the server
 * still never sees a page (docs/MANGA_LIBRARY_PLAN.md §1, §5). It exists because
 * Firefox, Safari and mobile have no directory handles, so without it those
 * users must re-pick a volume every session.
 */
const STORE_PAGE_BLOBS = "pageBlobs";

/**
 * Keep at most this many volumes; oldest (by updatedAt) are pruned on save.
 * Raised from 20 once these records became a user-visible shelf, then to 150
 * once one folder import could add a whole series at once. A volume costs a
 * ~40 KB cover plus its OCR blocks, and pruning a record no longer loses the
 * OCR itself - that lives in `pageOcr`, keyed by image.
 */
const MAX_VOLUMES = 150;

export interface StoredOcrBlock {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  vertical?: boolean;
  lines?: string[];
  /** Font size in natural-image pixels (from mokuro), when known. */
  fontSize?: number;
}

export interface MangaVolumeRecord {
  /** Fingerprint of the loaded file set (names + sizes). */
  id: string;
  title: string;
  pageCount: number;
  /** OCR blocks per page index, natural-image pixel coordinates. */
  ocr: Record<number, StoredOcrBlock[]>;
  lastPage: number;
  updatedAt: number;
  /**
   * Frequency list of the words OCR'd so far in this volume, and their token
   * total (BEST_ON_MARKET_INSIGHTS §2). Previously these lived only in a
   * session ref, so a volume's comprehensibility vanished on reload and could
   * never be ranked against the rest of the library. Optional: volumes stored
   * before this field exists simply do not appear in the ranking.
   */
  words?: [string, number][];
  totalTokens?: number;
  /** Pages counted into `words` - a partial read is a weaker signal. */
  countedPages?: number;
  /**
   * Downscaled first page as a WebP data URL (roughly 30-50 KB), so the shelf can show
   * the volume without holding a single full-size page. See features/manga/cover.ts.
   */
  cover?: string;
  /** File names of the volume, in reading order - shown when relinking. */
  fileNames?: string[];
  /** Total size of the source files, for the "re-pick these files" hint. */
  totalBytes?: number;
  /** Per-page content hashes, in reading order - the key into `pageOcr`. */
  pageHashes?: string[];
  /** Identity by contents, so a renamed or re-zipped volume finds this record. */
  contentKey?: string;
  /** The user renamed this volume: never overwrite the title on re-import. */
  titleLocked?: boolean;
  /** Page the cover was made from (default 0). */
  coverPage?: number;
  /** Series this volume belongs to, so the shelf can show one card per series. */
  seriesTitle?: string;
  /**
   * Ranked vocabulary of this volume (features/manga/volumeVocab.ts): the
   * dictionary forms the analysis pass found, how often each appears and on
   * which pages. Capped at MAX_STORED_WORDS - the tail is noise and bytes.
   */
  vocab?: {
    w: string;
    n: number;
    p: number[];
    r?: string;
    g?: string;
    j?: string | null;
    f?: boolean;
    s?: number;
    sf?: string[];
  }[];
  /** Page indices already folded into `vocab`, so a re-run only does the rest. */
  vocabPages?: number[];
  /** Extraction-rule version of `vocab`; an older one is discarded on load. */
  vocabV?: number;
  /**
   * What the explainer said about the strings a dictionary could not handle
   * (contractions, dialect, SFX, names, OCR noise). Kept here so the paid call
   * happens once per volume, ever.
   */
  vocabNotes?: Record<string, { kind: string; base?: string; note?: string; gloss?: string }>;
  vocabAt?: number;
  /**
   * Reading totals for this volume (features/manga/readingStats.ts): characters
   * of OCR'd text actually read, pages turned, and active reading time.
   */
  charsRead?: number;
  pagesRead?: number;
  activeMs?: number;
  /** The user asked for this volume's pages to be kept on the device. */
  cached?: boolean;
  /** Bytes those pages take, so the UI can be honest about the cost. */
  cachedBytes?: number;
  /**
   * Handle of the folder this volume lives in (File System Access API, Chrome
   * and Edge). Structured-cloneable, so it survives in IndexedDB: with it, a
   * shelf card opens directly instead of asking for the files again. Nothing is
   * copied - the pages stay on the user's disk, which is the point.
   */
  dirHandle?: FileSystemDirectoryHandle;
  /** The bundled sample manga: reopens from the site, never asks for files. */
  isSample?: boolean;
  /** When the title and the reading position last changed (sync merges by these). */
  titleAt?: number;
  posAt?: number;
  /** Words mined from this volume - what the shelf offers to review before the next one. */
  mined?: { w: string; r?: string; g?: string; s?: string; p?: number; at: number }[];
  /** Reading totals across every device, from the last sync. */
  remoteTotals?: { chars: number; pages: number; ms: number };
  /** Known only from another device: this browser has neither its files nor its text yet. */
  remoteOnly?: boolean;
}

export interface PageOcrRecord {
  hash: string;
  blocks: StoredOcrBlock[];
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VOLUMES)) {
        db.createObjectStore(STORE_VOLUMES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PAGE_OCR)) {
        const pages = db.createObjectStore(STORE_PAGE_OCR, { keyPath: "hash" });
        pages.createIndex("updatedAt", "updatedAt");
      }
      if (!db.objectStoreNames.contains(STORE_PAGE_BLOBS)) {
        const blobs = db.createObjectStore(STORE_PAGE_BLOBS, { keyPath: "key" });
        blobs.createIndex("volumeId", "volumeId");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txOn<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest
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

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return txOn<T>(STORE_VOLUMES, mode, fn);
}

export async function getVolume(id: string): Promise<MangaVolumeRecord | undefined> {
  return tx<MangaVolumeRecord | undefined>("readonly", (s) => s.get(id));
}

/**
 * Every stored volume, newest first. Used by /comprehensible to rank the
 * reader's own manga alongside video and prose - the server never sees these
 * files, so the ranking has to happen on the device that holds them.
 */
export async function getAllVolumes(): Promise<MangaVolumeRecord[]> {
  try {
    const all = await tx<MangaVolumeRecord[]>("readonly", (s) => s.getAll());
    return (all ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

/**
 * Merge `patch` into the stored record (creating it if absent) and save.
 *
 * Every writer must go through this rather than `putVolume`: the reader has two
 * independent writers - the debounced OCR/position save and the encounter flush
 * that adds `words`/`totalTokens`/`countedPages` - and whole-record puts made
 * them erase each other's fields on alternate writes.
 */
export async function patchVolume(
  id: string,
  patch: Partial<MangaVolumeRecord>
): Promise<void> {
  const existing = await getVolume(id).catch(() => undefined);
  await putVolume({
    id,
    title: "",
    pageCount: 0,
    ocr: {},
    lastPage: 0,
    ...(existing ?? {}),
    ...patch,
    updatedAt: patch.updatedAt ?? Date.now(),
  });
}

/** Remove a volume from the library, including any pages kept on the device. */
export async function deleteVolume(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
  await deleteVolumeBlobs(id).catch(() => {});
}

export async function putVolume(record: MangaVolumeRecord): Promise<void> {
  await tx("readwrite", (s) => s.put(record));
  // Prune oldest volumes beyond the cap - fire and forget.
  try {
    const all = await tx<MangaVolumeRecord[]>("readonly", (s) => s.getAll());
    if (all && all.length > MAX_VOLUMES) {
      const excess = all
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(MAX_VOLUMES);
      for (const v of excess) {
        await tx("readwrite", (s) => s.delete(v.id));
        // Pruning a record must not leave its megabytes behind.
        if (v.cached) await deleteVolumeBlobs(v.id).catch(() => {});
      }
    }
  } catch {
    // pruning is best-effort
  }
}

/** Volume fingerprint from the loaded files (order-sensitive: files arrive
 *  natural-sorted, so the same volume always produces the same id). */
export function volumeFingerprint(files: { name: string; size: number }[]): string {
  const sig = files.map((f) => `${f.name}:${f.size}`).join("|");
  return `v1:${files.length}:${djb2(sig)}`;
}

/**
 * Find a stored volume by its contents. Used when the file-name fingerprint
 * misses: the same pages inside a renamed folder or a rebuilt archive are the
 * same volume to a reader, and should resume its position and OCR rather than
 * appear on the shelf a second time.
 */
export async function findVolumeByContentKey(
  contentKey: string
): Promise<MangaVolumeRecord | undefined> {
  if (!contentKey) return undefined;
  try {
    const all = await tx<MangaVolumeRecord[]>("readonly", (s) => s.getAll());
    return (all ?? []).find((v) => v.contentKey === contentKey);
  } catch {
    return undefined;
  }
}

/** OCR blocks already held for these page hashes, in one transaction. */
export async function getPageOcrMany(
  hashes: string[]
): Promise<Map<string, StoredOcrBlock[]>> {
  const found = new Map<string, StoredOcrBlock[]>();
  const unique = Array.from(new Set(hashes.filter(Boolean)));
  if (!unique.length) return found;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_PAGE_OCR, "readonly");
      const store = transaction.objectStore(STORE_PAGE_OCR);
      for (const hash of unique) {
        const req = store.get(hash);
        req.onsuccess = () => {
          const rec = req.result as PageOcrRecord | undefined;
          if (rec?.blocks) found.set(hash, rec.blocks);
        };
      }
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    });
  } catch {
    // Store missing (older DB) or IDB unavailable - callers fall back to the
    // volume record's own copy.
  }
  return found;
}

/** Store OCR blocks for pages, keyed by content hash. */
export async function putPageOcrMany(
  entries: { hash: string; blocks: StoredOcrBlock[] }[]
): Promise<void> {
  const rows = entries.filter((e) => e.hash && e.blocks);
  if (!rows.length) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_PAGE_OCR, "readwrite");
      const store = transaction.objectStore(STORE_PAGE_OCR);
      const now = Date.now();
      for (const row of rows) {
        store.put({ hash: row.hash, blocks: row.blocks, updatedAt: now });
      }
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    });
    void prunePageOcr();
  } catch {
    // Persistence is best-effort: the session's in-memory cache still works.
  }
}

/** Drop the least recently written pages once the store grows past the cap. */
async function prunePageOcr(): Promise<void> {
  try {
    const count = await txOn<number>(STORE_PAGE_OCR, "readonly", (s) => s.count());
    if (count <= MAX_PAGE_OCR) return;
    const excess = count - MAX_PAGE_OCR;
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const transaction = db.transaction(STORE_PAGE_OCR, "readwrite");
      const index = transaction.objectStore(STORE_PAGE_OCR).index("updatedAt");
      let removed = 0;
      const req = index.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || removed >= excess) return;
        cursor.delete();
        removed++;
        cursor.continue();
      };
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); resolve(); };
    });
  } catch {
    // pruning is best-effort
  }
}

interface PageBlobRecord {
  key: string;
  volumeId: string;
  index: number;
  name: string;
  type: string;
  blob: Blob;
}

/**
 * Room for `bytes` more, honestly reported. Returns null where the browser has
 * no Storage API (older Safari), which means "we cannot tell" - the caller
 * proceeds and lets the write fail loudly instead of refusing up front.
 */
export async function storageHeadroom(
  bytes: number
): Promise<{ fits: boolean; usage: number; quota: number } | null> {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est || typeof est.quota !== "number" || typeof est.usage !== "number") return null;
    // Leave a fifth of the quota alone: browsers start evicting near the top,
    // and this origin holds more than manga.
    return { fits: est.usage + bytes < est.quota * 0.8, usage: est.usage, quota: est.quota };
  } catch {
    return null;
  }
}

/** Keep a volume's pages on this device. Replaces anything already stored. */
export async function putVolumeBlobs(volumeId: string, files: File[]): Promise<void> {
  await deleteVolumeBlobs(volumeId);
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_PAGE_BLOBS, "readwrite");
    const store = transaction.objectStore(STORE_PAGE_BLOBS);
    files.forEach((file, index) => {
      const record: PageBlobRecord = {
        key: `${volumeId}:${index}`,
        volumeId,
        index,
        name: file.name,
        type: file.type || "image/jpeg",
        blob: file,
      };
      store.put(record);
    });
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error); };
    transaction.onabort = () => { db.close(); reject(transaction.error); };
  });
}

/** The kept pages of a volume, in reading order. Empty if none (or evicted). */
export async function getVolumeBlobs(volumeId: string): Promise<File[]> {
  try {
    const db = await openDb();
    const rows = await new Promise<PageBlobRecord[]>((resolve, reject) => {
      const transaction = db.transaction(STORE_PAGE_BLOBS, "readonly");
      const index = transaction.objectStore(STORE_PAGE_BLOBS).index("volumeId");
      const req = index.getAll(IDBKeyRange.only(volumeId));
      req.onsuccess = () => resolve((req.result ?? []) as PageBlobRecord[]);
      req.onerror = () => reject(req.error);
      transaction.oncomplete = () => db.close();
    });
    return rows
      .sort((a, b) => a.index - b.index)
      .map((r) => new File([r.blob], r.name, { type: r.type }));
  } catch {
    return [];
  }
}

export async function deleteVolumeBlobs(volumeId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const transaction = db.transaction(STORE_PAGE_BLOBS, "readwrite");
      const index = transaction.objectStore(STORE_PAGE_BLOBS).index("volumeId");
      const req = index.openKeyCursor(IDBKeyRange.only(volumeId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        transaction.objectStore(STORE_PAGE_BLOBS).delete(cursor.primaryKey);
        cursor.continue();
      };
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); resolve(); };
    });
  } catch {
    // nothing stored, or IDB unavailable
  }
}
