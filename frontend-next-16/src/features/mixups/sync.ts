// Cross-device sync for Mix-ups: mastery ("mixup:<slug>") and the local
// confusion counts ride the generic /f-api/v1/quiz-progress blob, same
// pattern as conversation progress - localStorage stays the source of truth,
// the server copy is merged in once per page load (max per key), and pushes
// are debounced and never happen before that first merge.

import { useEffect } from "react";
import { fetchTokensCached, makeAuthenticatedRequest, pickBestToken } from "@/utils/api";
import { readQuizStats, type QuizSlice, type QuizStoreApi } from "@/components/quiz/useQuizStore";

const QUIZ_ID = "mixups-jp";
const PUSH_DEBOUNCE_MS = 2500;

let pulled = false;
let pullInFlight: Promise<QuizSlice | null> | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;

/** The part of the shared quiz store Mix-ups owns. */
export function mixupSlice(): QuizSlice {
  const s = readQuizStats();
  return {
    mastery: Object.fromEntries(Object.entries(s.mastery).filter(([k]) => k.startsWith("mixup:"))),
    confusions: s.confusions ?? {},
  };
}

async function token(): Promise<string | null> {
  try {
    return pickBestToken(await fetchTokensCached()) || null;
  } catch {
    return null; // anonymous
  }
}

/** The server copy, once per page load. Null for anonymous users or on failure. */
export function pullMixups(): Promise<QuizSlice | null> {
  if (pullInFlight) return pullInFlight;
  pullInFlight = (async () => {
    const t = await token();
    if (!t) return null;
    try {
      const res = await makeAuthenticatedRequest("GET", `/f-api/v1/quiz-progress?quizId=${QUIZ_ID}`, t);
      pulled = true;
      return (res?.data ?? {}) as QuizSlice;
    } catch {
      return null;
    }
  })();
  return pullInFlight;
}

/** Debounced push of the local slice (no-op for anonymous users). */
export function schedulePushMixups(): void {
  if (typeof window === "undefined") return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    // Never clobber the server with a local-only blob.
    if (!pulled) await pullMixups();
    if (!pulled) return;
    const t = await token();
    if (!t) return;
    try {
      await makeAuthenticatedRequest("POST", "/f-api/v1/quiz-progress", t, { quizId: QUIZ_ID, data: mixupSlice() });
    } catch {
      /* the next round retries */
    }
  }, PUSH_DEBOUNCE_MS);
}

/** Merge the server copy into the store once it has loaded (Mix-ups pages). */
export function useMixupSync(store: QuizStoreApi) {
  const { mounted, mergeRemote } = store;
  useEffect(() => {
    if (!mounted) return;
    let cancelled = false;
    void pullMixups().then((remote) => {
      if (cancelled || !remote) return;
      mergeRemote(remote);
      // Anything this device had that the server lacked goes up once.
      schedulePushMixups();
    });
    return () => {
      cancelled = true;
    };
  }, [mounted, mergeRemote]);
}
