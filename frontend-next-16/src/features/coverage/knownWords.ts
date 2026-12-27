/**
 * Known-words client cache for the coverage engine.
 *
 * Fetches GET /f-api/v1/known-words and caches the result in memory and in
 * a small standalone IndexedDB database with a 12h TTL, one record per
 * account and language (`${sub}:${lang}`, the sub read from the idToken).
 * The database outlives a sign-out, so a record is served only to the
 * account that stored it. Concurrent callers share a single in-flight fetch
 * per account and language.
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import { tokenSubject } from "@/features/today/tokenSubject";

export type KnownWordsLang = "jp";

export interface KnownWords {
  known: Set<string>;
  learning: Set<string>;
  /** Flip-exposed tier from the quick_vocab blob - in neither set above. */
  seen: Set<string>;
  /** 1-9 log-bucketed flip heat per word (same curve as the card tint). */
  heat: Record<string, number>;
  /** Words the learner declared unknown (server "flagged", local "unknown"
   *  marks). Optional: older servers and cached records carry none. A word
   *  can sit here and in known - a mature SRS card outranks the declaration. */
  flagged?: Set<string>;
  /** Per-JLPT-level {known,total} from the live Tanos lists, server-computed.
   *  null when unavailable (the lists could not be read) - render
   *  nothing rather than zeros. */
  jlptCoverage: JlptCoverage | null;
  generatedAt: number; // epoch ms when this snapshot was cached
}

export type JlptCoverage = Record<string, { known: number; total: number }>;

const TTL_MS = 12 * 60 * 60 * 1000;
const DB_NAME = "hanabira-coverage";
const STORE = "knownWords";
const LANGS: KnownWordsLang[] = ["jp"];

interface StoredKnownWords {
  /** The account that stored the record; a record without one (or another's) is never served. */
  sub?: string;
  known: string[];
  learning: string[];
  // Optional: records written before the seen/heat tiers stay valid till TTL.
  seen?: string[];
  heat?: Record<string, number>;
  flagged?: string[];
  jlptCoverage?: JlptCoverage | null;
  generatedAt: number;
}

/** Memory, in-flight and IndexedDB key of one account's list in one language. */
const keyOf = (sub: string, lang: KnownWordsLang) => `${sub}:${lang}`;

const memory = new Map<string, KnownWords>();
const inflight = new Map<string, Promise<KnownWords>>();
// Bumped by every invalidation: a load that started before a write must not
// cache the pre-write lists it read or fetched after the write dropped them.
let generation = 0;

// Cross-tab coherence: status writers post on this channel (via
// features/familiarity/statusWrites notifyWordStatusWritten) - every tab
// that uses this cache drops it when another tab declares a word status.
// The IDB delete repeats the writer's (idempotent) - it narrows the window
// where a load in this tab could re-cache the pre-write record.
if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
  const wordStatusChannel = new BroadcastChannel("hanabira-word-status");
  wordStatusChannel.onmessage = () => invalidateKnownWords();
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

async function idbGet(key: string): Promise<StoredKnownWords | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet(key: string, value: StoredKnownWords): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Deletes every record whose key `match`es (every account's, so another tab's write reaches them all). */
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

// Records from before per-account keys ("jp", "kr", "zh") are never read
// again; they hold a previous learner's lists, so they go on the first load.
let legacyPurged = false;
const isLegacyKey = (key: string) => ["jp", "kr", "zh"].includes(key);

// --- public API -------------------------------------------------------------

async function fetchKnownWords(idToken: string, lang: KnownWordsLang): Promise<{ words: KnownWords; stored: StoredKnownWords }> {
  const res = await makeAuthenticatedRequest(
    "GET",
    `/f-api/v1/known-words?lang=${lang}`,
    idToken
  );
  const known: string[] = res?.known ?? [];
  const learning: string[] = res?.learning ?? [];
  const seen: string[] = res?.seen ?? [];
  const heat: Record<string, number> = res?.heat ?? {};
  const flagged: string[] = Array.isArray(res?.flagged) ? res.flagged : [];
  const jlptCoverage: JlptCoverage | null = res?.jlptCoverage ?? null;
  const generatedAt = Date.now();
  return {
    words: {
      known: new Set(known),
      learning: new Set(learning),
      seen: new Set(seen),
      heat,
      flagged: new Set(flagged),
      jlptCoverage,
      generatedAt,
    },
    stored: { known, learning, seen, heat, flagged, jlptCoverage, generatedAt },
  };
}

async function load(idToken: string, sub: string, lang: KnownWordsLang): Promise<KnownWords> {
  const key = keyOf(sub, lang);
  if (!legacyPurged) {
    legacyPurged = true;
    idbDeleteWhere(isLegacyKey).catch(() => {});
  }
  const gen = generation;
  const stored = await idbGet(key);
  // A record written before jlptCoverage existed is refetched rather than
  // served: the key is absent, and honouring
  // the 12h TTL would leave the milestone widgets blank for half a day after
  // this shipped.
  if (
    stored &&
    gen === generation &&
    stored.sub === sub &&
    Date.now() - stored.generatedAt < TTL_MS &&
    "jlptCoverage" in stored
  ) {
    const words: KnownWords = {
      known: new Set(stored.known),
      learning: new Set(stored.learning),
      seen: new Set(stored.seen ?? []),
      heat: stored.heat ?? {},
      flagged: new Set(stored.flagged ?? []),
      jlptCoverage: stored.jlptCoverage ?? null,
      generatedAt: stored.generatedAt,
    };
    memory.set(key, words);
    return words;
  }

  const { words, stored: record } = await fetchKnownWords(idToken, lang);
  if (gen === generation) {
    memory.set(key, words);
    idbSet(key, { sub, ...record }).catch(() => {});
  }
  return words;
}

export async function getKnownWords(
  idToken: string,
  lang: KnownWordsLang = "jp"
): Promise<KnownWords> {
  const sub = tokenSubject(idToken);
  // A token we cannot read cannot own a cached record: fetch, keep nothing.
  if (!sub) return (await fetchKnownWords(idToken, lang)).words;
  const key = keyOf(sub, lang);
  const cached = memory.get(key);
  if (cached && Date.now() - cached.generatedAt < TTL_MS) return cached;
  const running = inflight.get(key);
  if (running) return running;
  const p = load(idToken, sub, lang);
  inflight.set(key, p);
  const settle = () => {
    if (inflight.get(key) === p) inflight.delete(key);
  };
  p.then(settle, settle);
  return p;
}

/** Drops the cached lists (one language, or all) of every account, here and in IndexedDB. */
export function invalidateKnownWords(lang?: KnownWordsLang): void {
  generation += 1;
  const langs: string[] = lang ? [lang] : LANGS;
  const hit = (key: string) => langs.some((l) => key === l || key.endsWith(`:${l}`));
  for (const key of Array.from(memory.keys())) if (hit(key)) memory.delete(key);
  for (const key of Array.from(inflight.keys())) if (hit(key)) inflight.delete(key);
  idbDeleteWhere(hit).catch(() => {});
}
