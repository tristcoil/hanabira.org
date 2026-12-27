import { getKanjiPage } from "@/features/kanji-pages/data";

/**
 * Which /kanji/[character] pages are worth indexing (2026-09-27 SEO audit,
 * widened 2026-10-28 when the pages gained words, sentences and mnemonics).
 *
 * Every kanji page carries kanjidic fields (meanings, readings, strokes) - the
 * same data every dictionary site shows. A page earns its place in the index
 * when it offers more than that, or when learners actually search for it:
 *
 *   - JLPT N5-N3 kanji (the levels learners look up; 性, N3, is the one kanji
 *     page in the Search Console top pages), or
 *   - a kanji with a mnemonic, or
 *   - a kanji whose page lists at least MIN_WORDS words grouped by reading
 *     and at least one example sentence.
 *
 * The rest - rare N1 kanji with a handful of words - stay live for users and
 * internal links but are noindexed and left out of the sitemap.
 *
 * Used by app/kanji/[character]/page.tsx (robots) and app/sitemap.ts.
 */

const INDEXED_LEVELS = new Set(["N5", "N4", "N3"]);
const MIN_WORDS = 6;

export function isKanjiIndexable(kanji: { literal: string; jlptLevelTanos: string }): boolean {
  if (INDEXED_LEVELS.has(kanji.jlptLevelTanos)) return true;
  const page = getKanjiPage(kanji.literal);
  if (!page) return false;
  return !!page.mn || (page.w.filter((w) => w.ri >= 0).length >= MIN_WORDS && !!page.ss?.length);
}
