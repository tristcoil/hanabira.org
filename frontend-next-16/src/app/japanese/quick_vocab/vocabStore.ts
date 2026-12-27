"use client";

import { useSyncExternalStore } from "react";
import { setItemWithEviction } from "@/lib/storageJanitor";
import { liteKey, readLocalCopy, toLite } from "./localCopy";

// Store for the quick_vocab flip blobs. The blob used to be JSON.parsed
// hundreds of times per set render (5x per card + every keypress); here it is
// parsed once, mutated in memory, and persisted on a short debounce (plus
// pagehide/hidden so nothing is lost on navigation).
//
// Persistence (2026-11): a heavy learner's blob is ~1.2M characters, and
// re-serialising it into localStorage 400ms after every flip was the single
// biggest per-flip cost on phones - while sharing the origin's ~5M-character
// budget with every other feature. Now:
//   - IndexedDB is the working store, one record per word, so a flip writes
//     only the cards it changed.
//   - The localStorage key keeps the full blob in the exact historical format
//     (old app versions, a release rollback and the synchronous readers in
//     localFamiliarity all read it), but it is only rewritten when the tab is
//     hidden or closed, and only if something changed.
//   - On load the localStorage copy paints synchronously; IndexedDB merges in
//     right after with the same rules as the cloud merge (max counters, newer
//     isKnown wins), so whichever copy is newer, nothing is lost.
//   - If the full copy no longer fits even after evicting cached videos, it is
//     swapped for a compact {word: [flips, known]} mirror (see localCopy.ts).
//   - Without IndexedDB (blocked, private modes, node tests) the store behaves
//     exactly as before: debounced full-blob localStorage writes.
//
// The Japanese store keeps the original localStorage key and all the
// historical named exports (many importers).

export interface CardData {
  flipCount?: number;
  streak?: number;
  lastFlipDate?: string | null;
  achievements?: string[];
  isKnown?: boolean;
  /** Level tag: JLPT_N5..N1. */
  jlptLevel?: string;
  sTag?: string;
  lastModified?: number;
}
export type VocabData = Record<string, CardData>;

const FLUSH_DELAY_MS = 400;

// ---------------------------------------------------------------------------
// IndexedDB (shared by the three language stores: one object store per blob)
// ---------------------------------------------------------------------------

const IDB_NAME = "hanabira-vocab";
const IDB_VERSION = 2;
const IDB_STORES = ["vocabularyData", "vocabularyDataKo", "vocabularyDataZh"];
// A hung open (blocked upgrade, broken profile) must not hold writes forever.
const IDB_OPEN_TIMEOUT_MS = 3000;
// After this many failed write transactions in a row the tab falls back to
// localStorage-only persistence.
const IDB_MAX_FAILURES = 3;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    let settled = false;
    const done = (db: IDBDatabase | null) => {
      if (settled) {
        db?.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    const timer = setTimeout(() => done(null), IDB_OPEN_TIMEOUT_MS);
    try {
      // v2: v1 could exist without our stores (an open() without a version
      // creates an empty v1); the upgrade below is idempotent either way.
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        for (const name of IDB_STORES) {
          if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name);
        }
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        const db = req.result;
        db.onversionchange = () => db.close();
        done(db);
      };
      req.onerror = () => {
        clearTimeout(timer);
        done(null);
      };
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });
  return dbPromise;
}

function readAll(db: IDBDatabase, storeName: string): Promise<VocabData> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const os = tx.objectStore(storeName);
    const keysReq = os.getAllKeys();
    const valsReq = os.getAll();
    tx.oncomplete = () => {
      const out: VocabData = {};
      keysReq.result.forEach((k, i) => {
        out[String(k)] = valsReq.result[i] as CardData;
      });
      resolve(out);
    };
    tx.onabort = () => reject(tx.error);
  });
}

const FIELDS = ["flipCount", "streak", "lastFlipDate", "isKnown", "jlptLevel", "sTag", "lastModified"] as const;

function sameEntry(a: CardData | undefined, b: CardData | undefined): boolean {
  if (!a || !b) return a === b;
  for (const f of FIELDS) if (a[f] !== b[f]) return false;
  return (a.achievements ?? []).join("\u0000") === (b.achievements ?? []).join("\u0000");
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export interface VocabStore {
  getVocabData(): VocabData;
  getCard(word: string): CardData | undefined;
  updateCard(word: string, patch: Partial<CardData>): void;
  updateCards(words: string[], patch: Partial<CardData>): void;
  replaceAll(next: VocabData): void;
  mergeServerData(server: VocabData): boolean;
  computeKnownCounts(): Record<string, number>;
  useVocabVersion(): number;
  useCard(word: string): CardData | undefined;
  flush(): void;
}

function createVocabStore(storageKey: string, levelKeys: string[]): VocabStore {
  let data: VocabData | null = null;
  let version = 1;
  const listeners = new Set<() => void>();
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let flushListenersBound = false;

  /** "pending" until IndexedDB has been read (writes wait for it - writing the
   *  partial in-memory copy first would overwrite newer records). */
  let mode: "pending" | "idb" | "ls" = "pending";
  let db: IDBDatabase | null = null;
  let idbFailures = 0;
  /** Words changed since their last IndexedDB write. */
  const dirty = new Set<string>();
  /** replaceAll (restore from cloud) since the last IndexedDB write. */
  let replacePending = false;
  /** Memory differs from the localStorage copy. */
  let localDirty = false;
  let channel: BroadcastChannel | null = null;
  const tabId = Math.random().toString(36).slice(2);

  function markDirty(words: string[]) {
    for (const w of words) dirty.add(w);
    localDirty = true;
  }

  /** The full copy in localStorage (historical format), or - when it cannot
   *  fit even after evicting cached videos and IndexedDB holds the data - the
   *  compact mirror. Never throws. */
  function writeLocalCopy() {
    if (data === null || typeof window === "undefined") return;
    let json: string;
    try {
      json = JSON.stringify(data);
    } catch {
      return;
    }
    if (setItemWithEviction(storageKey, json)) {
      localDirty = false;
      try {
        window.localStorage.removeItem(liteKey(storageKey));
      } catch {
        /* storage blocked */
      }
      return;
    }
    if (mode === "idb") {
      try {
        window.localStorage.removeItem(storageKey); // stale and taking the space
      } catch {
        /* storage blocked */
      }
      if (setItemWithEviction(liteKey(storageKey), JSON.stringify(toLite(data)))) localDirty = false;
    }
  }

  function onIdbFailure(words: string[], full: boolean) {
    for (const w of words) dirty.add(w);
    if (full) replacePending = true;
    idbFailures++;
    if (idbFailures >= IDB_MAX_FAILURES) {
      mode = "ls";
      localDirty = true;
    }
    scheduleFlush();
  }

  function writeIdb() {
    if (!db || data === null || (dirty.size === 0 && !replacePending)) return;
    const full = replacePending;
    replacePending = false;
    const words = full ? Object.keys(data) : [...dirty];
    dirty.clear();
    const entries: VocabData = {};
    let tx: IDBTransaction;
    try {
      tx = db.transaction(storageKey, "readwrite");
      const os = tx.objectStore(storageKey);
      if (full) os.clear();
      for (const w of words) {
        const e = data[w];
        if (!e) continue;
        os.put(e, w);
        entries[w] = e;
      }
    } catch {
      onIdbFailure(words, full);
      return;
    }
    tx.oncomplete = () => {
      idbFailures = 0;
      try {
        channel?.postMessage({ from: tabId, entries });
      } catch {
        /* channel closed */
      }
    };
    tx.onabort = () => onIdbFailure(words, full);
  }

  /** Debounced persistence after a change. */
  function persistSoon() {
    flushTimer = null;
    if (mode === "pending") return; // hydration reschedules once IndexedDB is read
    if (mode === "idb") writeIdb();
    else if (localDirty) writeLocalCopy();
  }

  /** Immediate persistence (hide/pagehide, before a cloud push, tests): the
   *  synchronous localStorage copy is the one guaranteed to land on unload. */
  function flush() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    if (data === null || typeof window === "undefined") return;
    if (mode === "idb") writeIdb();
    if (localDirty) writeLocalCopy();
  }

  function bindChannel() {
    if (channel || typeof BroadcastChannel === "undefined") return;
    try {
      channel = new BroadcastChannel(`hanabira-vocab:${storageKey}`);
    } catch {
      return;
    }
    // Another tab committed these entries to IndexedDB - merge them in.
    // Entries that come out identical are already stored; only words where
    // our copy won the merge need writing back, so tabs converge.
    channel.onmessage = (e: MessageEvent) => {
      const msg = e.data as { from?: string; entries?: VocabData } | null;
      if (!msg || msg.from === tabId || !msg.entries || data === null) return;
      const changed = mergeEntries(msg.entries);
      if (changed.length === 0) return;
      const writeBack = changed.filter((w) => !sameEntry(data![w], msg.entries![w]));
      for (const w of writeBack) dirty.add(w);
      localDirty = true;
      if (writeBack.length) scheduleFlush();
      notify();
    };
  }

  function startHydration() {
    if (typeof indexedDB === "undefined") {
      mode = "ls";
      return;
    }
    const useLocalStorageOnly = () => {
      mode = "ls";
      dirty.clear();
      if (localDirty) scheduleFlush();
    };
    void openDb().then(async (opened) => {
      if (!opened) return useLocalStorageOnly();
      let records: VocabData;
      try {
        records = await readAll(opened, storageKey);
      } catch {
        return useLocalStorageOnly();
      }
      db = opened;
      mode = "idb";
      // A restore-from-cloud while we were reading must not be undone by the
      // old IndexedDB copy.
      if (!replacePending) {
        const changed = mergeEntries(records);
        if (changed.length) {
          localDirty = true;
          notify();
        }
      }
      // First run (migration from localStorage), or the localStorage copy was
      // newer for some words (written by another tab or an older app version).
      for (const [w, e] of Object.entries(data!)) {
        if (!sameEntry(e, records[w])) dirty.add(w);
      }
      bindChannel();
      if (dirty.size || replacePending) scheduleFlush();
    });
  }

  function bindFlushListeners() {
    if (flushListenersBound || typeof window === "undefined") return;
    flushListenersBound = true;
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
    // Cross-tab: the localStorage copy is rewritten on hide by tabs of this
    // version and continuously by tabs still running an older one - merge
    // those writes instead of clobbering them on this tab's next flush.
    // mergeServerData only re-flushes when something actually changed, so
    // two tabs converge instead of ping-ponging.
    window.addEventListener("storage", (e) => {
      if (e.key !== storageKey || !e.newValue || data === null) return;
      try {
        mergeServerData(JSON.parse(e.newValue) as VocabData);
      } catch {
        /* unreadable write from the other tab - keep ours */
      }
    });
  }

  function load(): VocabData {
    if (data === null) {
      if (typeof window === "undefined") return {};
      data = (readLocalCopy<CardData>(storageKey) ?? {}) as VocabData;
      bindFlushListeners();
      startHydration();
    }
    return data;
  }

  function scheduleFlush() {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(persistSoon, FLUSH_DELAY_MS);
  }

  function notify() {
    version++;
    listeners.forEach((l) => l());
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /** Field-wise merge of another copy into memory (cloud blob, IndexedDB,
   *  another tab). Returns the words whose entry changed. */
  function mergeEntries(server: VocabData): string[] {
    const d = load();
    const changedWords: string[] = [];
    for (const [word, sEntry] of Object.entries(server || {})) {
      if (!sEntry || typeof sEntry !== "object") continue;
      const local = d[word];
      if (!local) {
        d[word] = { ...sEntry };
        changedWords.push(word);
        continue;
      }
      const merged: CardData = { ...local };
      const serverNewer = (sEntry.lastModified || 0) > (local.lastModified || 0);
      let wordChanged = false;
      if ((sEntry.flipCount || 0) > (merged.flipCount || 0)) {
        merged.flipCount = sEntry.flipCount;
        wordChanged = true;
      }
      if ((sEntry.streak || 0) > (merged.streak || 0)) {
        merged.streak = sEntry.streak;
        wordChanged = true;
      }
      if (sEntry.achievements?.length) {
        const union = Array.from(new Set([...(merged.achievements || []), ...sEntry.achievements]));
        if (union.length !== (merged.achievements || []).length) {
          merged.achievements = union;
          wordChanged = true;
        }
      }
      if (serverNewer && sEntry.isKnown !== undefined && sEntry.isKnown !== merged.isKnown) {
        merged.isKnown = sEntry.isKnown;
        wordChanged = true;
      }
      if (merged.jlptLevel === undefined && sEntry.jlptLevel) {
        merged.jlptLevel = sEntry.jlptLevel;
        wordChanged = true;
      }
      if (merged.sTag === undefined && sEntry.sTag) {
        merged.sTag = sEntry.sTag;
        wordChanged = true;
      }
      if (!merged.lastFlipDate && sEntry.lastFlipDate) {
        merged.lastFlipDate = sEntry.lastFlipDate;
        wordChanged = true;
      }
      if (wordChanged && (sEntry.lastModified || 0) > (merged.lastModified || 0)) {
        merged.lastModified = sEntry.lastModified;
      }
      // Only replace the entry (a new object identity useCard would re-render
      // on) when this word's merge actually changed a field.
      if (wordChanged) {
        d[word] = merged;
        changedWords.push(word);
      }
    }
    return changedWords;
  }

  function mergeServerData(server: VocabData): boolean {
    const changed = mergeEntries(server);
    if (changed.length) {
      markDirty(changed);
      scheduleFlush();
      notify();
    }
    return changed.length > 0;
  }

  return {
    getVocabData: () => load(),
    getCard: (word) => load()[word],
    updateCard(word, patch) {
      const d = load();
      d[word] = { ...d[word], ...patch, lastModified: Date.now() };
      markDirty([word]);
      scheduleFlush();
      notify();
    },
    updateCards(words, patch) {
      const d = load();
      const now = Date.now();
      for (const word of words) {
        d[word] = { ...d[word], ...patch, lastModified: now };
      }
      markDirty(words);
      scheduleFlush();
      notify();
    },
    replaceAll(next) {
      load(); // bind listeners + start hydration if this is the first touch
      data = next && typeof next === "object" ? next : {};
      dirty.clear();
      replacePending = true;
      localDirty = true;
      flush();
      notify();
    },
    mergeServerData,
    computeKnownCounts() {
      const counts: Record<string, number> = {};
      for (const key of levelKeys) counts[key] = 0;
      for (const entry of Object.values(load())) {
        if (entry?.isKnown && entry.jlptLevel && counts[entry.jlptLevel] !== undefined) {
          counts[entry.jlptLevel]++;
        }
      }
      return counts;
    },
    useVocabVersion() {
      return useSyncExternalStore(subscribe, () => version, () => 0);
    },
    useCard(word) {
      return useSyncExternalStore(
        subscribe,
        () => load()[word],
        () => undefined
      );
    },
    flush,
  };
}

// ---------------------------------------------------------------------------
// Instances
// ---------------------------------------------------------------------------

/** Japanese store - the original blob, synced via /f-api/v1/save-vocabulary. */
export const jpVocabStore = createVocabStore("vocabularyData", [
  "JLPT_N5",
  "JLPT_N4",
  "JLPT_N3",
  "JLPT_N2",
  "JLPT_N1",
]);

// Historical named exports = the Japanese instance (many importers:
// quick_vocab page, ReviewMode, MiniFlipCard, blobSync, localFamiliarity…).
export const getVocabData = jpVocabStore.getVocabData;
export const getCard = jpVocabStore.getCard;
export const updateCard = jpVocabStore.updateCard;
export const updateCards = jpVocabStore.updateCards;
export const replaceAll = jpVocabStore.replaceAll;
export const mergeServerData = jpVocabStore.mergeServerData;
export const computeKnownCounts = jpVocabStore.computeKnownCounts;
export const useVocabVersion = jpVocabStore.useVocabVersion;
export const useCard = jpVocabStore.useCard;
export const flush = jpVocabStore.flush;
