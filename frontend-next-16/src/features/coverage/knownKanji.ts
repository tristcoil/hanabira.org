/**
 * Known-kanji client cache - the kanji-plane counterpart of knownWords.
 *
 * Fetches GET /f-api/v1/known-kanji (kanji flashcard decks + drawing
 * declarations) with an in-memory 12h cache and shared
 * in-flight fetch. Invalidated cross-tab on the same channel word-status
 * writers already use.
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import { tokenSubject } from "@/features/today/tokenSubject";

export interface KnownKanji {
  known: Set<string>;
  learning: Set<string>;
  /** New kanji flashcards waiting at the front of the learn queue. */
  queued: Set<string>;
  /** Studied kanji flashcards on a 1-9 SRS stage scale, for stage-aware badges. */
  fcStages: Record<string, number>;
  /** Kanji cards due for review now (empty when the server omits it). */
  due: Set<string>;
  /** Kanji cards lapsed into leeches, not burned. */
  leech: Set<string>;
  /** Kanji under 60% accuracy over 3+ drill attempts. */
  weak: Set<string>;
  /** False when the server predates due/leech/weak (the sets are empty). */
  hasFlags?: boolean;
  generatedAt: number;
}

const TTL_MS = 12 * 60 * 60 * 1000;

let memory: KnownKanji | null = null;
// The account the cached plane and the running fetch belong to - a second
// login in the same tab must never read the first account's kanji.
let ownerSub = "";
let inflight: Promise<KnownKanji> | null = null;

/** Drop the cached plane (the next getKnownKanji refetches). */
export function invalidateKnownKanji(): void {
  memory = null;
  inflight = null;
}

if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
  const wordStatusChannel = new BroadcastChannel("hanabira-word-status");
  wordStatusChannel.onmessage = invalidateKnownKanji;
  // Node (unit tests) keeps the process alive for an open channel; browsers have no unref.
  (wordStatusChannel as BroadcastChannel & { unref?: () => void }).unref?.();
}

export async function getKnownKanji(idToken: string): Promise<KnownKanji> {
  const sub = tokenSubject(idToken);
  if (sub !== ownerSub) {
    invalidateKnownKanji();
    ownerSub = sub;
  }
  if (memory && Date.now() - memory.generatedAt < TTL_MS) return memory;
  if (inflight) return inflight;
  const p = (async () => {
    const res = await makeAuthenticatedRequest("GET", "/f-api/v1/known-kanji", idToken);
    const plane: KnownKanji = {
      known: new Set<string>(res?.known ?? []),
      learning: new Set<string>(res?.learning ?? []),
      queued: new Set<string>(res?.queued ?? []),
      fcStages: res?.fcStages ?? {},
      due: new Set<string>(res?.due ?? []),
      leech: new Set<string>(res?.leech ?? []),
      weak: new Set<string>(res?.weak ?? []),
      hasFlags: Array.isArray(res?.leech),
      generatedAt: Date.now(),
    };
    // Only cache when nothing invalidated this fetch (a write or another
    // account) while it ran.
    if (inflight === p) memory = plane;
    return plane;
  })();
  inflight = p;
  p.then(
    () => {
      if (inflight === p) inflight = null;
    },
    () => {
      if (inflight === p) inflight = null;
    }
  );
  return p;
}

/** A kanji's stage on the 1-9 scale in the kanji flashcards. 0 = not started. */
export function kanjiStage(kk: KnownKanji | null, c: string): number {
  if (!kk) return 0;
  return kk.fcStages?.[c] ?? 0;
}

const KANJI_RE = /[㐀-䶿一-鿿]/g;

/** Unique kanji characters appearing in a text. */
export function extractKanji(text: string): string[] {
  return Array.from(new Set(text.match(KANJI_RE) ?? []));
}
