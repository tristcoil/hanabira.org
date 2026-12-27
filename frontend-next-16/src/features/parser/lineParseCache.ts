"use client";

import * as cfg from "@/features/parser/config";
import { makeAuthedRequest } from "@/features/parser/auth";
import type { StudyLang } from "@/lib/studyLang";

/*
 * Per-line parse cache for the Quick engines (MeCab). Each cue
 * used to be parsed when it appeared, so every new line flashed as plain
 * text before its words became tappable. The player now prefetches the next
 * few cues into this cache, and the line components read a finished parse
 * synchronously (peek*) - the words are tappable on the first frame.
 */

const MAX_ENTRIES = 400;

class LineCache<T> {
  private pending = new Map<string, Promise<T>>();
  private done = new Map<string, T>();

  get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.pending.get(key);
    if (hit) return hit;
    const req = load().then((value) => {
      if (this.done.size >= MAX_ENTRIES) this.done.delete(this.done.keys().next().value as string);
      this.done.set(key, value);
      return value;
    });
    // Failures are not cached - the next attempt retries.
    req.catch(() => this.pending.delete(key));
    if (this.pending.size >= MAX_ENTRIES) this.pending.delete(this.pending.keys().next().value as string);
    this.pending.set(key, req);
    return req;
  }

  peek(key: string): T | undefined {
    return this.done.get(key);
  }
}

const mecab = new LineCache<any[] | null>();
const mecabEnhanced = new LineCache<any[] | null>();

export function parseMecabLine(text: string, mode: string): Promise<any[] | null> {
  return mecab.get(`${mode}|${text}`, () =>
    fetch(cfg.mecabApiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, mode }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((parsed) => (Array.isArray(parsed) ? parsed : null)),
  );
}

export function peekMecabLine(text: string, mode: string): any[] | null | undefined {
  return mecab.peek(`${mode}|${text}`);
}

/** Parse + the user's word statuses (logged in only). */
export function enhanceMecabLine(text: string, mode: string, userId: string): Promise<any[] | null> {
  return mecabEnhanced.get(`${userId}|${mode}|${text}`, async () => {
    const parsed = await parseMecabLine(text, mode);
    if (!parsed) return null;
    const enhanced = await makeAuthedRequest("POST", "/f-api/v1/enhance-vocabulary", { userId, data: parsed });
    return Array.isArray(enhanced) ? enhanced : parsed;
  });
}

export function peekEnhancedMecabLine(text: string, mode: string, userId: string): any[] | null | undefined {
  return mecabEnhanced.peek(`${userId}|${mode}|${text}`);
}

/** Warm the cache for upcoming cues (fire-and-forget). */
export function prefetchLines(texts: string[], lang: StudyLang, userId?: string) {
  for (const text of texts) {
    if (!text.trim()) continue;
    const p: Promise<unknown> = userId ? enhanceMecabLine(text, "lyrics", userId) : parseMecabLine(text, "lyrics");
    p.catch(() => { /* the line parses on display instead */ });
  }
}
