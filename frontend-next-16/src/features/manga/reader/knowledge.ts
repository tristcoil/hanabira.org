"use client";

// What reading a volume tells the rest of Hanabira, and what Hanabira tells
// the reader back: word encounters (the exposure log), how much of the volume
// the reader knows, which bubbles are one word away (i+1), characters read,
// page turns for the leaderboard, and the daily reading credit.
//
// Kept from the original reader, each for a reason that cost a bug:
// - the first page turn of a volume counts (the counter starts from the page
//   the volume opened on, not from nothing);
// - days are local days (a UTC key rolled "today" over at 09:00 in Japan);
// - every async result checks the volume epoch before it writes.
//
// New: a visitor with no account who says "I'm around N4" gets i+1 marks and
// an estimated coverage figure from the JLPT lists. On the sample both come
// from a pre-built word list, but a page joins the estimate only once the
// parser has counted it as read - so the i+1 marks work offline, the figure
// does not.

import { useEffect } from "react";
import { makeAuthenticatedRequest } from "@/utils/api";
import { computeCoverage } from "@/features/coverage/coverage";
import { getKnownWords } from "@/features/coverage/knownWords";
import { extractKanji, getKnownKanji } from "@/features/coverage/knownKanji";
import { tokenizeSubtitleText } from "@/features/coverage/videoCoverage";
import { sendLexemeEncounters } from "@/features/knowledge/encounterSync";
import { getLexemeStates, type LexState } from "@/features/knowledge/lexemeStates";
import { patchVolume } from "../db";
import { isIPlusOne, readinessOf, tokenizeBlocks, type BlockReadiness } from "../iPlusOne";
import { knownAtLevel, statesFromLevels } from "../levelKnowledge";
import { countCharacters, getTodayStats, recordReading } from "../readingStats";
import { loadSamplePrebuilt } from "../sampleManga";
import { tokenizePageVocabulary } from "../vocabTokenize";
import { fetchJlptLevels } from "../volumeVocab";
import type { OcrBlock } from "../types";
import { currentVisible, useReader } from "./store";
import { onVolumeClosing } from "./volume";

const ENCOUNTER_DWELL_MS = 2000;
const ENCOUNTER_FLUSH_PAGES = 25;
const COVERAGE_MIN_PAGES = 10;
const ACTIVITY_IDLE_CAP_MS = 60_000;
const READING_CREDIT_MIN = 5;

const get = () => useReader.getState();

function localDay(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ── Per-volume accumulators ─────────────────────────────────────────────────

const acc = {
  epoch: -1,
  words: new Map<string, number>(),
  pending: new Map<string, number>(),
  counted: new Set<number>(),
  totalTokens: 0,
  sinceFlush: 0,
  /** Content words with their JLPT list, for the estimate without an account. */
  content: new Map<string, number>(),
  meta: null as { id: string; title: string } | null,
  pagesPending: 0,
  prevPage: null as number | null,
  lastActivity: 0,
  readinessDone: new Map<number, OcrBlock[]>(),
};

/** JLPT list per word, shared across volumes (a word's list never changes). */
const levelCache = new Map<string, string | null>();

async function levelsFor(words: string[]): Promise<Record<string, string | null>> {
  const missing = words.filter((w) => !levelCache.has(w));
  if (missing.length) {
    const fetched = await fetchJlptLevels(missing);
    for (const w of missing) levelCache.set(w, w in fetched ? fetched[w] : null);
  }
  return Object.fromEntries(words.map((w) => [w, levelCache.get(w) ?? null]));
}

function resetFor(epoch: number): void {
  const s = get();
  acc.epoch = epoch;
  acc.words = new Map();
  acc.pending = new Map();
  acc.counted = new Set();
  acc.totalTokens = 0;
  acc.sinceFlush = 0;
  acc.content = new Map();
  acc.readinessDone = new Map();
  acc.prevPage = s.pages.length ? s.current : null;
  const stem = s.pages[0]?.file.name.replace(/\.[^.]+$/, "") ?? "";
  // The exposure log's content id - unchanged from the first reader, so a
  // volume's encounters keep adding up across versions.
  acc.meta = s.pages.length ? { id: `mokuro:${stem}:${s.pages.length}p`, title: stem } : null;
}

export function flushEncounters(): void {
  const meta = acc.meta;
  if (!meta || acc.pending.size === 0) return;
  const words = Array.from(acc.pending.entries());
  acc.pending = new Map();
  acc.sinceFlush = 0;
  sendLexemeEncounters({ source: "manga", contentId: meta.id, contentTitle: meta.title, words }).catch(() => {});
}

export function flushPagesRead(keepalive = false): void {
  const count = Math.min(acc.pagesPending, 500); // the server caps a call at 500
  const token = get().auth.idToken;
  if (count === 0 || !token) return;
  acc.pagesPending -= count;
  if (keepalive) {
    void fetch("/f-api/v1/manga/pages-read", {
      method: "POST",
      keepalive: true,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ count }),
    }).catch(() => { acc.pagesPending += count; });
    return;
  }
  makeAuthenticatedRequest("POST", "/f-api/v1/manga/pages-read", token, { count }).catch(() => {
    acc.pagesPending += count; // retried on the next flush
  });
}

// ── Coverage ────────────────────────────────────────────────────────────────

async function refreshCoverage(epoch: number): Promise<void> {
  const s = get();
  if (s.epoch !== epoch || !acc.counted.size) return;
  if (s.auth.loggedIn && s.auth.idToken) {
    if (acc.counted.size < COVERAGE_MIN_PAGES && acc.counted.size < s.pages.length) return;
    try {
      const kw = await getKnownWords(s.auth.idToken);
      const cov = computeCoverage(Array.from(acc.words.entries()), acc.totalTokens, kw);
      let kanjiKnown: number | undefined;
      let kanjiTotal: number | undefined;
      try {
        const kk = await getKnownKanji(s.auth.idToken);
        const chars = extractKanji(Array.from(acc.words.keys()).join(""));
        if (chars.length) {
          kanjiTotal = chars.length;
          kanjiKnown = chars.filter((ch) => kk.known.has(ch)).length;
        }
      } catch {
        /* kanji figure simply stays off */
      }
      if (get().epoch !== epoch) return;
      get().set({
        coverage: { pct: Math.round(cov.tokenPct), seenPct: Math.round(cov.seenPct), pages: acc.counted.size, kanjiKnown, kanjiTotal },
      });
      // Kept on the record so /comprehensible can rank this volume.
      const id = get().volume?.id;
      if (id) {
        patchVolume(id, {
          words: Array.from(acc.words.entries()),
          totalTokens: acc.totalTokens,
          countedPages: acc.counted.size,
        }).catch(() => {});
      }
    } catch {
      /* anonymous or transient - the figure stays as it was */
    }
    return;
  }
  const level = s.settings.level;
  if (!level || !acc.content.size) {
    if (s.coverage?.estimated) get().set({ coverage: null });
    return;
  }
  try {
    const levels = await levelsFor(Array.from(acc.content.keys()));
    if (get().epoch !== epoch) return;
    let known = 0;
    let total = 0;
    for (const [word, count] of acc.content) {
      total += count;
      if (knownAtLevel(levels[word], level)) known += count;
    }
    if (total) get().set({ coverage: { pct: Math.round((known / total) * 100), seenPct: 0, pages: acc.counted.size, estimated: true } });
  } catch {
    /* no levels service: no estimate */
  }
}

// ── Counting a page as read ─────────────────────────────────────────────────

async function countPage(pageIdx: number, epoch: number): Promise<boolean> {
  const s = get();
  const blocks = s.ocr[pageIdx] ?? [];
  const text = blocks.map((b) => b.text).join("\n");
  if (!text.trim() || acc.counted.has(pageIdx)) return false;
  acc.counted.add(pageIdx);
  try {
    const { words, totalTokens } = await tokenizeSubtitleText(text);
    if (get().epoch !== epoch) return false;
    for (const [w, c] of words) {
      acc.words.set(w, (acc.words.get(w) || 0) + c);
      acc.pending.set(w, (acc.pending.get(w) || 0) + c);
    }
    acc.totalTokens += totalTokens;
    // Characters read (文字数): counted where a page is read AND parsed, so a
    // parse failure can never inflate it.
    const chars = countCharacters(text);
    get().set({ volumeChars: get().volumeChars + chars });
    recordReading({ chars });
    acc.sinceFlush += 1;
    if (acc.sinceFlush >= ENCOUNTER_FLUSH_PAGES) flushEncounters();
    if (!get().auth.loggedIn && get().settings.level) await addContentWords(pageIdx, text, epoch);
    return true;
  } catch {
    if (get().epoch === epoch) acc.counted.delete(pageIdx); // retry on the next visit
    return false;
  }
}

async function addContentWords(pageIdx: number, text: string, epoch: number): Promise<void> {
  const s = get();
  if (s.volume?.isSample) {
    const pre = await loadSamplePrebuilt();
    for (const block of pre?.blocks[pageIdx] ?? []) {
      for (const word of block) {
        acc.content.set(word.w, (acc.content.get(word.w) || 0) + 1);
        levelCache.set(word.w, word.j);
      }
    }
    return;
  }
  try {
    const words = await tokenizePageVocabulary(text);
    if (get().epoch !== epoch) return;
    for (const w of words) acc.content.set(w.base, (acc.content.get(w.base) || 0) + w.count);
  } catch {
    /* no estimate from this page */
  }
}

// ── i+1 ─────────────────────────────────────────────────────────────────────

async function readinessForPage(pageIdx: number, blocks: OcrBlock[], epoch: number): Promise<Map<OcrBlock, BlockReadiness> | null> {
  const s = get();
  if (s.auth.loggedIn && s.auth.idToken) {
    const perBlock = await tokenizeBlocks(blocks.map((b) => b.text));
    const words = Array.from(new Set(perBlock.flat()));
    const stateMap = await getLexemeStates(words, s.auth.idToken);
    if (get().epoch !== epoch) return null;
    const states: Record<string, LexState | undefined> = {};
    for (const [w, v] of Object.entries(stateMap)) states[w] = v.s;
    for (const [w, v] of Object.entries(get().lexStates)) states[w] = v.s;
    return new Map(blocks.map((block, i) => [block, readinessOf(perBlock[i], states)]));
  }
  const level = s.settings.level;
  if (!level) return null;
  let perBlock: string[][];
  let levels: Record<string, string | null>;
  const pre = s.volume?.isSample ? await loadSamplePrebuilt() : null;
  if (pre?.blocks[pageIdx] && pre.blocks[pageIdx].length === blocks.length) {
    perBlock = pre.blocks[pageIdx].map((b) => b.map((w) => w.w));
    levels = Object.fromEntries(pre.blocks[pageIdx].flat().map((w) => [w.w, w.j]));
  } else {
    perBlock = await tokenizeBlocks(blocks.map((b) => b.text));
    levels = await levelsFor(Array.from(new Set(perBlock.flat())));
  }
  if (get().epoch !== epoch) return null;
  const states = statesFromLevels(levels, level);
  return new Map(blocks.map((block, i) => [block, readinessOf(perBlock[i], states)]));
}

/** The words read so far in this volume, run together - for the "learn these kanji" offer. */
export function volumeWordText(): string {
  return Array.from(acc.words.keys()).join("");
}

/** Forget every i+1 verdict (what the reader knows just changed). */
export function invalidateReadiness(): void {
  acc.readinessDone = new Map();
  get().set({ readiness: new Map() });
}

export function iPlusOneOnVisible(): OcrBlock[] {
  const s = get();
  return currentVisible(s)
    .flatMap((i) => s.ocr[i] ?? [])
    .filter((b) => {
      const r = s.readiness.get(b);
      return r ? isIPlusOne(r) : false;
    });
}

// ── The effects ─────────────────────────────────────────────────────────────

let closingWired = false;

/** Mounted once by the reader app. */
export function useKnowledgeEffects(): void {
  const epoch = useReader((s) => s.epoch);
  const current = useReader((s) => s.current);
  const selection = useReader((s) => s.selection);
  const ocr = useReader((s) => s.ocr);
  const hasPages = useReader((s) => s.pages.length > 0);
  const idToken = useReader((s) => s.auth.idToken);
  const level = useReader((s) => s.settings.level);
  const iPlusOne = useReader((s) => s.settings.iPlusOne);
  const visibleKey = useReader((s) => currentVisible(s).join(","));

  useEffect(() => {
    if (closingWired) return;
    closingWired = true;
    onVolumeClosing(() => {
      flushEncounters();
      flushPagesRead();
    });
  }, []);

  // A new volume: fresh accumulators.
  useEffect(() => {
    resetFor(epoch);
  }, [epoch]);

  // Dwell on the visible page(s), then count them as read.
  useEffect(() => {
    if (!hasPages) return;
    const targets = visibleKey.split(",").filter(Boolean).map(Number).filter((i) => ocr[i] !== undefined && !acc.counted.has(i));
    if (!targets.length) return;
    const at = epoch;
    const timer = window.setTimeout(async () => {
      let counted = false;
      for (const i of targets) counted = (await countPage(i, at)) || counted;
      if (counted) void refreshCoverage(at);
    }, ENCOUNTER_DWELL_MS);
    return () => window.clearTimeout(timer);
  }, [visibleKey, ocr, epoch, hasPages]);

  // A declared level (or signing in) recomputes the estimate.
  useEffect(() => {
    if (!hasPages) return;
    void refreshCoverage(epoch);
  }, [level, epoch, hasPages]);

  // Page turns (the leaderboard board) - not the opening page, but the first turn.
  useEffect(() => {
    if (!hasPages) return;
    if (acc.prevPage !== null && acc.prevPage !== current) {
      acc.pagesPending += 1;
      get().set({ volumePagesRead: get().volumePagesRead + 1 });
      recordReading({ pages: 1 });
    }
    acc.prevPage = current;
  }, [current, hasPages]);

  // Active reading time: each turn or tap extends it by the gap, capped.
  useEffect(() => {
    if (!hasPages) return;
    const now = Date.now();
    if (acc.lastActivity) {
      const delta = Math.min(now - acc.lastActivity, ACTIVITY_IDLE_CAP_MS);
      get().set({ volumeMs: get().volumeMs + delta });
      recordReading({ ms: delta });
    }
    acc.lastActivity = now;
  }, [current, selection, hasPages]);

  // Leaderboard flush every 30 s, and on the way out.
  useEffect(() => {
    const id = window.setInterval(() => flushPagesRead(), 30_000);
    const onHide = () => {
      flushEncounters();
      flushPagesRead(true);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, [idToken]);

  // Five minutes of manga today credits the reading streak - once a day, shared
  // with the EPUB reader. Today's minutes, not the volume's lifetime total.
  useEffect(() => {
    if (!hasPages || !idToken) return;
    const id = window.setInterval(() => {
      try {
        const guard = `actCredit:reading:${localDay()}`;
        if (localStorage.getItem(guard)) return;
        const minutes = Math.floor(getTodayStats().ms / 60_000);
        if (minutes < READING_CREDIT_MIN) return;
        localStorage.setItem(guard, "1");
        makeAuthenticatedRequest("POST", "/f-api/v1/track-activity", idToken, { activityType: "reading", duration: minutes }).catch(() => {});
      } catch {
        /* storage blocked - never disturb the reader */
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [hasPages, idToken]);

  // i+1 marks on the visible page(s).
  useEffect(() => {
    if (!hasPages || !iPlusOne) return;
    const targets = visibleKey
      .split(",")
      .filter(Boolean)
      .map(Number)
      .filter((i) => ocr[i]?.length && acc.readinessDone.get(i) !== ocr[i]);
    if (!targets.length) return;
    const at = epoch;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      for (const i of targets) {
        const blocks = get().ocr[i] ?? [];
        try {
          const verdicts = await readinessForPage(i, blocks, at);
          if (cancelled || !verdicts || get().epoch !== at) return;
          acc.readinessDone.set(i, blocks);
          get().set({ readiness: new Map([...get().readiness, ...verdicts]) });
        } catch {
          /* parser or knowledge service down: no marks */
        }
      }
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [visibleKey, ocr, epoch, hasPages, iPlusOne, idToken, level]);

  // A new level means new verdicts.
  useEffect(() => {
    acc.readinessDone = new Map();
    get().set({ readiness: new Map() });
  }, [level]);
}
