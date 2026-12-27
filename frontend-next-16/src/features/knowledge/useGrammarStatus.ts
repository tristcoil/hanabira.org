"use client";

/**
 * The learner's grammar state in one language (Knowledge Everywhere P4).
 * One request per page however many dots and controls mount (fetchGrammarStatus
 * is single-flight), refreshed when the tab regains focus and after any
 * grammar write here or in another tab. Signed out: no request, ready with
 * no status (dots stay empty, controls fall back to the guest store).
 */
import { useCallback, useEffect, useState } from "react";
import { useUser } from "@/lib/localUser";
import type { StudyLang } from "@/lib/studyLang";
import {
  fetchGrammarStatus,
  subscribeGrammarStatus,
  type GrammarPointStatus,
  type GrammarStatus,
} from "./grammarStatus";

export interface GrammarStatusHook {
  status: GrammarStatus | null;
  /** A point's state by title; undefined when not in the deck or not loaded. */
  get: (title: string) => GrammarPointStatus | undefined;
  /** True once the answer (or the signed-out state) is known. */
  ready: boolean;
  /** Signed out (resolved). */
  guest: boolean;
}

/** @param lang the study language; omit only for the legacy all-language read. */
export function useGrammarStatus(lang?: StudyLang): GrammarStatusHook {
  useUser();
  const [status, setStatus] = useState<GrammarStatus | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    const load = () => {
      fetchGrammarStatus(lang).then((st) => {
        if (!live) return;
        // keep the last good answer through a transient failure
        if (st) setStatus(st);
        setReady(true);
      });
    };
    load();
    const onFocus = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const unsubscribe = subscribeGrammarStatus(load);
    return () => {
      live = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      unsubscribe();
    };
  }, [lang]);

  const get = useCallback((title: string) => status?.points[title], [status]);

  return { status, get, ready, guest: false };
}
