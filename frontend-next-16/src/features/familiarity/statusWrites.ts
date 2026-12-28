/**
 * Single write gateway for word-status declarations + cache coherence.
 *
 * Status writers go through one of two doors:
 *  - writeWordStatus(): the POST /f-api/v1/word-inventory/status path
 *    (quick_vocab, /my-knowledge, Anki import).
 *  - notifyWordStatusWritten(): after any other successful write that changes
 *    word knowledge (parser store's /f-api/v1/user-vocabulary, knowledge map,
 *    SRS reviews, drawing declarations, harvest/bulk-add cards).
 *
 * Notification drops the 12h IDB caches (known-words + lexeme-status) in this
 * tab and posts on the "hanabira-word-status" BroadcastChannel; the cache
 * modules themselves subscribe to that channel, so every open tab that uses
 * them drops its in-memory copy too. Anything else that holds knowledge
 * (hooks, session caches) listens through subscribeKnowledgeChanged, which
 * hears this tab's writes and every other tab's, debounced so a burst of
 * writes refetches once.
 */
import { makeAuthenticatedRequest } from "@/utils/api";
import { API_LANG, type StudyLang } from "@/lib/studyLang";
import { invalidateKnownWords } from "@/features/coverage/knownWords";
import { invalidateLexemeStates } from "@/features/knowledge/lexemeStates";

export type DeclaredStatus = "known" | "seen" | "unknown" | "clear";

/** A StudyLang or an f-api spelling -> the f-api spelling. */
const WIRE_LANG: Record<StudyLang | "jp", "jp"> = { ...API_LANG, jp: "jp" };

const CHANNEL_NAME = "hanabira-word-status";
let channel: BroadcastChannel | null = null;

// subscribeKnowledgeChanged listeners. This tab's own writes reach them
// directly (a BroadcastChannel never delivers to the instance that posted);
// other tabs' writes arrive on a listening channel instance of our own.
const subscribers = new Set<() => void>();
let listener: BroadcastChannel | null = null;

function fanOut(): void {
  for (const fire of Array.from(subscribers)) fire();
}

/**
 * Call `cb` after any knowledge write in this tab or another one, debounced
 * (1.2s by default) so a burst of writes - a bulk add, a review session -
 * refetches once. Returns the unsubscribe function.
 */
export function subscribeKnowledgeChanged(
  cb: () => void,
  { debounceMs = 1200 }: { debounceMs?: number } = {}
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      cb();
    }, debounceMs);
  };
  subscribers.add(fire);
  try {
    if (!listener && typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
      listener = new BroadcastChannel(CHANNEL_NAME);
      listener.onmessage = fanOut;
      // Node (unit tests) keeps the process alive for an open channel; browsers have no unref.
      (listener as BroadcastChannel & { unref?: () => void }).unref?.();
    }
  } catch {
    /* no channel - same-tab writes still arrive through fanOut */
  }
  return () => {
    subscribers.delete(fire);
    if (timer) clearTimeout(timer);
  };
}

/** Invalidate both familiarity caches here and in other open tabs. */
export function notifyWordStatusWritten(): void {
  invalidateKnownWords();
  invalidateLexemeStates();
  fanOut();
  try {
    if (typeof window !== "undefined" && typeof BroadcastChannel !== "undefined") {
      // The cache modules' listeners are separate channel instances, so this
      // tab's listeners also receive the post - a harmless repeat of the
      // invalidation above (dropping memory is idempotent).
      if (!channel) {
        channel = new BroadcastChannel(CHANNEL_NAME);
        // Node (unit tests) keeps the process alive for an open channel; browsers have no unref.
        (channel as BroadcastChannel & { unref?: () => void }).unref?.();
      }
      channel.postMessage("written");
    }
  } catch {
    /* channel unavailable - same-tab invalidation already happened */
  }
}

export async function writeWordStatus(opts: {
  idToken: string;
  words: string[];
  status: DeclaredStatus;
  /** StudyLang (mapped through API_LANG) or the wire spelling. */
  lang?: StudyLang | "jp";
  source?: string;
}): Promise<{ updated?: number; cleared?: number; requested?: number; rejected?: number }> {
  const lang = WIRE_LANG[opts.lang ?? "ja"];
  const res = await makeAuthenticatedRequest(
    "POST",
    "/f-api/v1/word-inventory/status",
    opts.idToken,
    {
      words: opts.words,
      status: opts.status,
      lang,
      source: opts.source ?? "manage",
    }
  );
  notifyWordStatusWritten();
  return res;
}
