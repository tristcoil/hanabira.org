"use client";

// Reading progress shared between the story reader and the story index.
// localStorage is the source of truth for guests; for logged-in users the map
// is merged (per-story max) with a server blob stored via the generic
// /f-api/v1/quiz-progress endpoint (quizId "reading-progress-jp"), so progress
// follows the account across devices.

import { useCallback, useEffect, useRef, useState } from "react";
import { useUser } from "@/lib/localUser";
import { fetchTokensCached, makeAuthenticatedRequest, Tokens } from "@/utils/api";

const STORAGE_KEY = "readingProgress";
const QUIZ_ID = "reading-progress-jp";
const POST_DEBOUNCE_MS = 3000;

type ProgressMap = Record<string, number>;

function readLocal(): ProgressMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ProgressMap) : {};
  } catch {
    return {};
  }
}

function writeLocal(map: ProgressMap) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage full/blocked - progress still lives in state for this session.
  }
}

// Per-story maximum of two progress maps.
function mergeMaps(a: ProgressMap, b: ProgressMap): ProgressMap {
  const merged: ProgressMap = { ...a };
  for (const [key, pct] of Object.entries(b)) {
    if (typeof pct === "number" && pct > (merged[key] ?? 0)) merged[key] = pct;
  }
  return merged;
}

export function useReadingProgress() {
  const { user } = useUser();
  const [progress, setProgress] = useState<ProgressMap>({});
  const tokensRef = useRef<Tokens | null>(null);
  const postTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load local progress immediately (also for guests).
  useEffect(() => {
    setProgress(readLocal());
  }, []);

  // Debounced upload of the full merged map.
  const schedulePost = useCallback((map: ProgressMap) => {
    const token = tokensRef.current?.idToken;
    if (!token) return;
    if (postTimer.current) clearTimeout(postTimer.current);
    postTimer.current = setTimeout(() => {
      makeAuthenticatedRequest("POST", "/f-api/v1/quiz-progress", token, {
        quizId: QUIZ_ID,
        data: map,
      }).catch(() => {
        // Sync is best-effort; localStorage still has the data.
      });
    }, POST_DEBOUNCE_MS);
  }, []);

  // Once logged in: pull the server map, merge with local, push back if local
  // had anything the server was missing.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const tokens: Tokens = await fetchTokensCached();
        if (cancelled || !tokens?.idToken) return;
        tokensRef.current = tokens;
        const res = await makeAuthenticatedRequest(
          "GET",
          `/f-api/v1/quiz-progress?quizId=${QUIZ_ID}`,
          tokens.idToken
        );
        if (cancelled) return;
        const remote: ProgressMap =
          res && typeof res.data === "object" && res.data ? res.data : {};
        const local = readLocal();
        const merged = mergeMaps(local, remote);
        writeLocal(merged);
        setProgress(merged);
        // Upload only when local knew something the server didn't.
        const serverBehind = Object.entries(merged).some(
          ([k, v]) => (remote[k] ?? 0) < v
        );
        if (serverBehind) schedulePost(merged);
      } catch {
        // Not fatal - reader keeps working from localStorage.
      }
    })();
    return () => {
      cancelled = true;
      if (postTimer.current) clearTimeout(postTimer.current);
    };
  }, [user, schedulePost]);

  // Record progress for one story; only ever increases. Side effects run
  // outside the setState updater (React may re-invoke updaters), reading the
  // latest value from a ref rather than relying on updater execution timing.
  const progressRef = useRef(progress);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  const updateProgress = useCallback(
    (storyKey: string, pct: number) => {
      const rounded = Math.max(0, Math.min(100, Math.round(pct)));
      const prev = progressRef.current;
      if (rounded <= (prev[storyKey] ?? 0)) return;
      const next = { ...prev, [storyKey]: rounded };
      progressRef.current = next;
      setProgress(next);
      writeLocal(next);
      schedulePost(next);
    },
    [schedulePost]
  );

  return { progress, updateProgress };
}
