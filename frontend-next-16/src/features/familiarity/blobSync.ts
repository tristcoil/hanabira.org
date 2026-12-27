"use client";

/**
 * Cloud push for flip-store writes made OUTSIDE quick_vocab (the word-panel
 * and deck MiniFlipCards). Without this, immersion-only flippers never feed
 * the server blob - so their seen/heat tier (warming-up chips, token tints,
 * extension underlines) would stay empty until they happened to open
 * /japanese/quick_vocab.
 *
 * Debounced whole-blob POST to /f-api/v1/save-vocabulary (the server merges
 * field-wise: counters max, isKnown when present, level kept when omitted),
 * flushed on pagehide, per language: jp pushes the legacy lang-less doc,
 * ko and zh push their {lang} docs from their own stores. Auth is passive
 * (fetchTokensCached) - anonymous sessions simply never push. quick_vocab's
 * own richer sync (merge-load, sync chip, restore) is untouched; concurrent
 * pushes are merge-safe.
 *
 * A plain flip keeps the debounce (scheduleBlobPush). A knowledge write - a
 * word marked known - uses flushBlobPush, which pushes now and then tells
 * every knowledge cache (notifyWordStatusWritten), so the word lights up
 * across Hanabira instead of 15 seconds later and only after a refetch.
 */
import { fetchTokensCached, pickBestToken, makeAuthenticatedRequest } from "@/utils/api";
import { notifyWordStatusWritten } from "./statusWrites";
import { jpVocabStore, type VocabStore } from "@/app/japanese/quick_vocab/vocabStore";
import type { StudyLang } from "@/lib/studyLang";

const PUSH_DEBOUNCE_MS = 15000;

export type BlobLang = StudyLang;

/** Each language's flip store; the server keys ja docs by the absence of `lang`. */
const STORES: Record<BlobLang, { store: VocabStore; lang?: string }> = {
  ja: { store: jpVocabStore },
};

const timers: Partial<Record<BlobLang, ReturnType<typeof setTimeout> | null>> = {};
let pagehideBound = false;

/** POST the language's whole blob; true once the server has it. */
async function push(lang: BlobLang): Promise<boolean> {
  let token = "";
  try {
    token = pickBestToken(await fetchTokensCached());
  } catch {
    return false; // anonymous - local-only by design
  }
  if (!token) return false;
  const { store, lang: docLang } = STORES[lang];
  try {
    store.flush();
    await makeAuthenticatedRequest("POST", "/f-api/v1/save-vocabulary", token, {
      vocabularyData: store.getVocabData(),
      ...(docLang ? { lang: docLang } : {}),
    });
    return true;
  } catch {
    /* push failed - the next flip reschedules; quick_vocab also syncs */
    return false;
  }
}

/**
 * Push the language's blob now (cancelling a pending debounced push) and,
 * once the server has it, invalidate every knowledge cache. For writes that
 * change what the learner knows; false when logged out or the push failed.
 */
export async function flushBlobPush(lang: BlobLang): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const pending = timers[lang];
  if (pending) {
    clearTimeout(pending);
    timers[lang] = null;
  }
  const ok = await push(lang);
  if (ok) notifyWordStatusWritten();
  return ok;
}

/** Schedule a debounced authenticated blob push (no-op when logged out). */
export function scheduleBlobPush(lang: BlobLang = "ja"): void {
  if (typeof window === "undefined") return;
  if (!pagehideBound) {
    pagehideBound = true;
    window.addEventListener("pagehide", () => {
      for (const l of Object.keys(timers) as BlobLang[]) {
        const t = timers[l];
        if (t) {
          clearTimeout(t);
          timers[l] = null;
          void push(l);
        }
      }
    });
  }
  const existing = timers[lang];
  if (existing) clearTimeout(existing);
  timers[lang] = setTimeout(() => {
    timers[lang] = null;
    void push(lang);
  }, PUSH_DEBOUNCE_MS);
}
