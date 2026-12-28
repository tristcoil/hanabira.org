// Progress for Conversation Practice. localStorage is the source of truth
// (anonymous-friendly); for signed-in users the map is merged with a server
// blob via the generic /f-api/v1/quiz-progress endpoint so endings follow
// the account across devices. Shape: { [slug]: { endings, completions } }.

import {
  fetchTokensCached,
  pickBestToken,
  makeAuthenticatedRequest,
} from "@/utils/api";

export interface ScenarioProgress {
  endings: string[];
  completions: number;
  lastRegister?: string;
  started?: boolean;
}

export type ConversationProgressMap = Record<string, ScenarioProgress>;

const STORAGE_KEY = "hanabira_conversations_v1";

export function loadConversationProgress(): ConversationProgressMap {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

export function markStarted(slug: string): void {
  const all = loadConversationProgress();
  const cur: ScenarioProgress = all[slug] || { endings: [], completions: 0 };
  if (cur.started) return;
  cur.started = true;
  all[slug] = cur;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // storage full/blocked - progress just won't persist
  }
}

export function recordCompletion(
  slug: string,
  endingId: string,
  register: string
): ConversationProgressMap {
  const all = loadConversationProgress();
  const cur: ScenarioProgress = all[slug] || { endings: [], completions: 0 };
  if (!cur.endings.includes(endingId)) cur.endings.push(endingId);
  cur.completions += 1;
  cur.lastRegister = register;
  all[slug] = cur;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // storage full/blocked - progress just won't persist
  }
  schedulePushConversationProgress();
  return all;
}

/* ------------------------- account sync (additive) ------------------------ */

const QUIZ_ID = "conversations-jp";
const PUSH_DEBOUNCE_MS = 3000;

function mergeMaps(
  local: ConversationProgressMap,
  remote: ConversationProgressMap
): ConversationProgressMap {
  const merged: ConversationProgressMap = { ...remote };
  for (const [slug, loc] of Object.entries(local)) {
    const rem = merged[slug];
    if (!rem) {
      merged[slug] = loc;
      continue;
    }
    merged[slug] = {
      endings: Array.from(new Set([...(rem.endings || []), ...(loc.endings || [])])),
      completions: Math.max(rem.completions || 0, loc.completions || 0),
      // The local device reflects the most recent activity here.
      lastRegister: loc.lastRegister ?? rem.lastRegister,
      started: Boolean(rem.started || loc.started),
    };
  }
  return merged;
}

// Set only after a successful GET+merge; pushes are gated on it so a fresh
// device can never overwrite the server copy with an unmerged local blob.
let pulledThisLoad = false;

/**
 * Merge the server copy into localStorage (once per page load) and return the
 * merged map. Null for anonymous users or on failure - localStorage stands.
 */
export async function pullConversationProgress(): Promise<ConversationProgressMap | null> {
  if (typeof window === "undefined") return null;
  if (pulledThisLoad) return loadConversationProgress();
  try {
    const token = pickBestToken(await fetchTokensCached());
    if (!token) return null;
    const res = await makeAuthenticatedRequest(
      "GET",
      `/f-api/v1/quiz-progress?quizId=${QUIZ_ID}`,
      token
    );
    const remote = (res?.data ?? {}) as ConversationProgressMap;
    const merged = mergeMaps(loadConversationProgress(), remote);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    pulledThisLoad = true;
    return merged;
  } catch {
    return null; // anonymous or transient failure - keep local
  }
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounced push of the current local map (no-op for anonymous users). */
export function schedulePushConversationProgress(): void {
  if (typeof window === "undefined") return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    try {
      // Merge before the first push of this load - never clobber the server
      // with a local-only blob.
      if (!pulledThisLoad) await pullConversationProgress();
      if (!pulledThisLoad) return;
      const token = pickBestToken(await fetchTokensCached());
      if (!token) return;
      await makeAuthenticatedRequest("POST", "/f-api/v1/quiz-progress", token, {
        quizId: QUIZ_ID,
        data: loadConversationProgress(),
      });
    } catch {
      // next completion retries
    }
  }, PUSH_DEBOUNCE_MS);
}
