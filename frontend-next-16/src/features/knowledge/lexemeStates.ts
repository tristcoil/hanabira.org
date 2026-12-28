/**
 * Unified Lexeme Profile client (blueprint §4.4).
 *
 * Bulk knowledge states via POST /f-api/v1/lexeme-status, cached per word in
 * memory and in a small standalone IndexedDB database with a 12h TTL.
 * getLexemeStates only fetches cache-misses (batched, chunked at 2000).
 *
 * Cache keys are `${sub}:${lang}:${word}` with the account read from the
 * idToken, so a shared browser never serves one learner's states to the
 * next; a token without a readable subject is fetched and never cached.
 * Components read states through features/knowledge/useLexemeStates (the
 * one read path, which batches the words of every mounted caller).
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import { tokenSubject } from "@/features/today/tokenSubject";

export type LexState = 0 | 1 | 2 | 3 | 4 | 5;

export interface LexemeStatus {
  s: LexState;
  leech: boolean;
  /** An SRS card for the word is due (cached up to the 12h TTL). Always set
   *  by getLexemeStates; optional so locally built records stay valid. */
  due?: boolean;
}

/** Exposure summary from the encounters log (lexeme-profile evidence). */
export interface LexemeEncounterSummary {
  total: number;
  sources: number;
  lastAt: string | null;
}

export interface LexemeProfile {
  word: string;
  state: LexState;
  leech: boolean;
  /** An SRS card for the word is due now (absent from older servers). */
  due?: boolean;
  userDeclared: "known" | "seen" | "unknown" | null;
  evidence: {
    srs: {
      stage: number | null;
      lapses: number;
      nextReview: string | null;
      deck: string | null;
    } | null;
    flips: number;
    /** null when the word was never met in content (older servers omit it). */
    encounters?: LexemeEncounterSummary | null;
    mined: { count: number; sentence: string | null } | null;
    /** Answers produced from memory (drawing recall, conjugation typing). */
    production?: { correct: number; wrong: number } | null;
    /** First-try quiz answers (added with the one-tier-rule backend). */
    quiz?: { correct: number; wrong: number } | null;
    /** Dictionary lookups of the word (absent from older servers). */
    lookups?: number;
    firstSeen: string | null;
    declaredAt: string | null;
  };
  enrichment: {
    jlpt: string | null;
    /** null where there is no per-word clip. */
    audio: string | null;
  };
  generatedAt: string;
}

const TTL_MS = 12 * 60 * 60 * 1000;
const DB_NAME = "hanabira-knowledge";
const STORE = "lexemeStates";
const LANG = "jp";
const CHUNK_SIZE = 2000;

interface StoredStatus {
  s: LexState;
  leech: boolean;
  /** Optional: records cached before due was stored read as not due. */
  due?: boolean;
  cachedAt: number;
}

const toStatus = (r: StoredStatus): LexemeStatus => ({ s: r.s, leech: r.leech, due: Boolean(r.due) });

const memory = new Map<string, StoredStatus>();
// Bumped by every invalidation. A read that started before a write must not
// cache what it fetched (the pre-write states) after the write dropped them.
let generation = 0;

// Cross-tab coherence: status writers post on this channel (via
// features/familiarity/statusWrites notifyWordStatusWritten) - drop the
// in-memory states when another tab declares a word status. The IDB clear
// repeats the writer's (idempotent) - it narrows the window where a fetch
// in this tab could re-cache pre-write records.
if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
  const wordStatusChannel = new BroadcastChannel("hanabira-word-status");
  wordStatusChannel.onmessage = () => {
    generation += 1;
    memory.clear();
    idbClear().catch(() => {});
  };
  // Node (unit tests) keeps the process alive for an open channel; browsers have no unref.
  (wordStatusChannel as BroadcastChannel & { unref?: () => void }).unref?.();
}

// --- minimal raw IndexedDB helpers (self-contained) ------------------------

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetMany(words: string[]): Promise<Map<string, StoredStatus>> {
  const found = new Map<string, StoredStatus>();
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      for (const w of words) {
        const req = store.get(w);
        req.onsuccess = () => {
          if (req.result) found.set(w, req.result as StoredStatus);
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // treat IDB failures as cache misses
  }
  return found;
}

async function idbSetMany(entries: Array<[string, StoredStatus]>): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const [w, value] of entries) store.put(value, w);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Deletes every record whose key `match`es. */
async function idbDeleteWhere(match: (key: string) => boolean): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const req = store.getAllKeys();
    req.onsuccess = () => {
      for (const key of req.result) if (typeof key === "string" && match(key)) store.delete(key);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Records from before per-account keys ("jp:<word>", "kr:<word>") hold a
// previous learner's states; they go once, on the first cached read.
let legacyPurged = false;
export const isLegacyLexemeKey = (key: string) => /^(jp|kr|zh):/.test(key);

async function idbClear(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// --- public API -------------------------------------------------------------

export async function getLexemeStates(
  words: string[],
  idToken: string,
  lang: string = LANG
): Promise<Record<string, LexemeStatus>> {
  const unique = Array.from(new Set(words.filter((w) => w)));
  const result: Record<string, LexemeStatus> = {};
  const now = Date.now();
  // Account-scoped keys; no subject = nothing is read from or kept in a cache.
  const sub = tokenSubject(idToken);
  const keyOf = (w: string) => `${sub}:${lang}:${w}`;
  const gen = generation;

  let toFetch: string[] = unique;
  if (sub) {
    if (!legacyPurged) {
      legacyPurged = true;
      idbDeleteWhere(isLegacyLexemeKey).catch(() => {});
    }
    // 1. memory cache
    const missing: string[] = [];
    for (const w of unique) {
      const m = memory.get(keyOf(w));
      if (m && now - m.cachedAt < TTL_MS) {
        result[w] = toStatus(m);
      } else {
        missing.push(w);
      }
    }
    if (missing.length === 0) return result;

    // 2. IndexedDB cache
    const stored = await idbGetMany(missing.map(keyOf));
    // A write while IDB was read: its records may predate the write.
    const current = gen === generation;
    toFetch = [];
    for (const w of missing) {
      const rec = current ? stored.get(keyOf(w)) : undefined;
      if (rec && now - rec.cachedAt < TTL_MS) {
        result[w] = toStatus(rec);
        memory.set(keyOf(w), rec);
      } else {
        toFetch.push(w);
      }
    }
  }

  // 3. batched fetch of the remaining misses
  for (let i = 0; i < toFetch.length; i += CHUNK_SIZE) {
    const chunk = toFetch.slice(i, i + CHUNK_SIZE);
    const res = await makeAuthenticatedRequest(
      "POST",
      "/f-api/v1/lexeme-status",
      idToken,
      { words: chunk, lang }
    );
    const states: Record<string, Partial<LexemeStatus>> = res?.states ?? {};
    const fresh: Array<[string, StoredStatus]> = [];
    for (const w of chunk) {
      const raw = states[w];
      const rec: StoredStatus = {
        s: (raw?.s ?? 0) as LexState,
        leech: Boolean(raw?.leech),
        due: Boolean(raw?.due),
        cachedAt: now,
      };
      result[w] = toStatus(rec);
      // Not cached without an account, nor when a write landed meanwhile.
      if (!sub || gen !== generation) continue;
      memory.set(keyOf(w), rec);
      fresh.push([keyOf(w), rec]);
    }
    if (fresh.length) idbSetMany(fresh).catch(() => {});
  }

  return result;
}

/**
 * Coalesces calls made within `delayMs` into one `run` over the union of
 * their keys - every mounted dot or list asks for its own words, the server
 * sees one request. Each caller gets back the full result map (a superset of
 * its keys). A failed run rejects every caller of that batch.
 */
export function createBatcher<T>(
  run: (keys: string[]) => Promise<Record<string, T>>,
  delayMs = 25
): (keys: string[]) => Promise<Record<string, T>> {
  let queued = new Set<string>();
  let waiters: Array<{ resolve: (v: Record<string, T>) => void; reject: (e: unknown) => void }> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    const keys = Array.from(queued);
    const batch = waiters;
    queued = new Set();
    waiters = [];
    run(keys).then(
      (value) => batch.forEach((w) => w.resolve(value)),
      (err) => batch.forEach((w) => w.reject(err))
    );
  };
  return (keys) =>
    new Promise((resolve, reject) => {
      for (const k of keys) if (k) queued.add(k);
      waiters.push({ resolve, reject });
      if (!timer) timer = setTimeout(flush, delayMs);
    });
}

export async function getLexemeProfile(
  word: string,
  idToken: string,
  lang: string = LANG
): Promise<LexemeProfile> {
  return await makeAuthenticatedRequest(
    "GET",
    `/f-api/v1/lexeme-profile/${encodeURIComponent(word)}?lang=${encodeURIComponent(lang)}`,
    idToken
  );
}

export function invalidateLexemeStates(): void {
  generation += 1;
  memory.clear();
  idbClear().catch(() => {});
}
