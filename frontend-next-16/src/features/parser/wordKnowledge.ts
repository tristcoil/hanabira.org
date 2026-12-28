"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getKnownWords, type KnownWords, type KnownWordsLang } from "@/features/coverage/knownWords";
import { localKnownWords } from "@/features/familiarity/localFamiliarity";
import { getTokensCached } from "@/features/parser/auth";
import { pickBestToken } from "@/utils/api";
import { isStudyWorthy } from "@/features/parser/studyWorthy";
import type { LineStatus } from "@/features/parser/jp-color-schemes";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

/*
 * What the learner knows, for coloring subtitle words - one source for every
 * word engine. Only the Quick engine used to get server statuses (its parse
 * is "enhanced"); Precise and AI saw nothing but the learner's local
 * marks, so a word known on the server looked brand new there. This is the
 * same known / learning / seen union the "% known" chip measures with
 * (/f-api/v1/known-words, cached), or the local fallback when signed out.
 * One shared snapshot per language; refreshed when a status is written in
 * any tab (the same BroadcastChannel the known-words cache listens on).
 */

const snapshots: Record<KnownWordsLang, KnownWords | null> = { jp: null };
const loading: Record<KnownWordsLang, boolean> = { jp: false };
const listeners = new Set<() => void>();
let channelHooked = false;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

async function load(lang: KnownWordsLang) {
  if (loading[lang]) return;
  loading[lang] = true;
  try {
    let token = "";
    try {
      token = pickBestToken(await getTokensCached()) || "";
    } catch {
      /* anonymous */
    }
    let known: KnownWords | null = null;
    if (token) {
      try {
        known = await getKnownWords(token, lang);
      } catch {
        known = null;
      }
    }
    snapshots[lang] = known ?? localKnownWords(lang);
    listeners.forEach((l) => l());
  } finally {
    loading[lang] = false;
  }
}

function hookStatusChannel() {
  if (channelHooked || typeof BroadcastChannel === "undefined") return;
  channelHooked = true;
  try {
    const channel = new BroadcastChannel("hanabira-word-status");
    channel.onmessage = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      // Let the write land and the known-words cache drop first
      refreshTimer = setTimeout(() => {
        (["jp"] as const).forEach((l) => {
          if (snapshots[l]) load(l);
        });
      }, 1200);
    };
  } catch {
    /* no channel - statuses the learner sets still show via their local marks */
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** The learner's known / learning / seen words (null until loaded). */
export function useWordKnowledge(lang: StudyLang): KnownWords | null {
  const key: KnownWordsLang = API_LANG[lang];
  const value = useSyncExternalStore(subscribe, () => snapshots[key], () => null);
  useEffect(() => {
    hookStatusChannel();
    if (!snapshots[key]) load(key);
  }, [key]);
  return value;
}

/**
 * One word's status on the line, the same way in every engine: the learner's
 * own mark wins, then the server knowledge (or the Quick parse's status when
 * knowledge has not loaded). A word declared unknown on another device
 * (known-words "flagged") reads like this device's own "unknown" mark, unless
 * it is known anyway (a mature SRS card outranks the declaration). Words the learner has no record of are "new" -
 * unless they are grammar glue (particles, です, ます...), which stay plain.
 */
export function resolveLineStatus(o: {
  surface: string;
  dictionary?: string | null;
  userStatus?: string | null;
  backendStatus?: string | null;
  knowledge: KnownWords | null;
  lang: StudyLang;
}): LineStatus {
  if (o.userStatus === "known") return "known";
  if (o.userStatus === "unknown") return "learning";
  if (o.userStatus === "seen") return "seen";
  if (o.backendStatus === "known") return "known";
  const worthy = isStudyWorthy(o.dictionary || o.surface, o.lang);
  const k = o.knowledge;
  if (k) {
    const has = (set: Set<string>) => (!!o.dictionary && set.has(o.dictionary)) || set.has(o.surface);
    if (has(k.known)) return "known";
    if (k.flagged && has(k.flagged)) return "learning";
    if (has(k.learning)) return "learning";
    if (has(k.seen)) return "seen";
    return worthy ? "new" : "";
  }
  if (o.backendStatus === "seen") return "seen";
  if (o.backendStatus === "unknown") return worthy ? "new" : "";
  return "";
}
