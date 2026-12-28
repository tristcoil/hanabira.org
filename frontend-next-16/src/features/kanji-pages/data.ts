// Server-side access to the per-kanji study content (src/data/kanjiPages.json,
// built by scripts/kanji/build-kanji-pages.mts).

import pages from "@/data/kanjiPages.json";
import type { KpEntry, KpReading, KpWord } from "./types";

const PAGES = pages as unknown as Record<string, KpEntry>;

export const getKanjiPage = (ch: string): KpEntry | undefined => PAGES[ch];

/** "かた.る" → ["かた", "る"]; on'yomi have no okurigana. */
export const splitReading = (v: string): [string, string] => {
  const [stem, okuri = ""] = v.split(".");
  return [stem, okuri];
};

/** "かた.る" → "かた(る)" for plain-text places (titles, descriptions). */
export const plainReading = (v: string) => {
  const [stem, okuri] = splitReading(v);
  return okuri ? `${stem}(${okuri})` : stem;
};

export interface ReadingGroup {
  reading: KpReading;
  words: KpWord[];
}

/**
 * Readings in the order a learner needs them: the ones common words use,
 * most-used first; words read as a whole (今日 きょう) apart; and readings no
 * listed word uses, which the page folds away as dictionary-only.
 */
export function readingGroups(e: KpEntry): { used: ReadingGroup[]; special: KpWord[]; rare: KpReading[] } {
  const used = e.rd
    .map((reading, i) => ({ reading, words: e.w.filter((w) => w.ri === i) }))
    .filter((g) => g.words.length > 0)
    .sort((a, b) => b.words.length - a.words.length);
  // KANJIDIC splits one reading several ways (う.まれる, うま.れる): list each
  // spelling once, and never one a used reading already shows.
  const shown = new Set(used.map((g) => g.reading.v.replace(".", "")));
  const rare = e.rd.filter((r) => {
    const key = r.v.replace(".", "");
    if (r.n > 0 || shown.has(key)) return false;
    shown.add(key);
    return true;
  });
  return { used, special: e.w.filter((w) => w.ri < 0), rare };
}

/** "Usually read ゴ, as in 日本語 and 英語." - or both readings when a second
 *  one carries a real share of the words. */
export function readingSummary(e: KpEntry): string | null {
  const { used } = readingGroups(e);
  if (!used.length) return null;
  const ex = (g: ReadingGroup) => g.words.filter((w) => w.w.length > 1).slice(0, 2).map((w) => w.w);
  const [a, b] = used;
  const aEx = ex(a);
  const aPart = `${plainReading(a.reading.v)}${aEx.length ? ` (${aEx.join(", ")})` : ""}`;
  if (b && b.words.length >= Math.max(2, a.words.length * 0.3)) {
    const bEx = b.words.slice(0, 2).map((w) => w.w);
    return `Read ${aPart} or ${plainReading(b.reading.v)} (${bEx.join(", ")}).`;
  }
  if (!aEx.length) return `Usually read ${plainReading(a.reading.v)}.`;
  return `Usually read ${plainReading(a.reading.v)}, as in ${aEx.join(" and ")}.`;
}
