import { cleanTanosRow } from "@/lib/tanosFixes";

// Data layer for the kanji quiz: level pools from the bundled kanjidic set,
// part chunking (mirrors the e-api kanji part convention), and the Tanos word
// pool fetched per level from e-api.

export type JlptLevel = "N5" | "N4" | "N3" | "N2" | "N1";

export interface KanjiInfo {
  literal: string;
  meanings: string[];
  onReadings: string[]; // katakana, as in kanjidic
  kunReadings: string[]; // may contain "." (okurigana) and "-" markers
  strokeCount: number | null;
  radicals: string[]; // classical radical numbers
  frequency: number | null; // newspaper rank, lower = more common
  grade: string | null;
  level: JlptLevel;
}

export interface WordInfo {
  word: string;
  /** Primary reading (hiragana). */
  kana: string;
  /** Every accepted reading, primary first (Tanos lists 九 as きゅう / く). */
  readings: string[];
  english: string;
  audioSrc?: string;
  /** Source Tanos batch tag (e.g. "300") - the flashcard deck join key. */
  sTag?: string;
  /** Generated example sentence (vocab-examples), when the batch has one. */
  example?: { jp: string; en?: string };
}

interface RawKanjiEntry {
  literal: string;
  readings: { type: string; value: string }[];
  meanings: string[];
  radicals: { type: string; value: string }[];
  strokeCount: string | null;
  grade: string | null;
  frequency: string | null;
  jlptLevelTanos: string;
}

export const LEVELS: JlptLevel[] = ["N5", "N4", "N3", "N2", "N1"];

// Same part convention as GET /e-api/v1/kanji (N5=1, N4=3, N3=6 parts).
export const PART_COUNT: Record<JlptLevel, number> = { N5: 1, N4: 3, N3: 6, N2: 6, N1: 12 };

export const kataToHira = (s: string) =>
  s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Kun reading cleaned for matching: drop okurigana dot and affix dashes. */
export const cleanKun = (r: string) => r.replace(/[.\-]/g, "");

const toInfo = (e: RawKanjiEntry): KanjiInfo => ({
  literal: e.literal,
  meanings: e.meanings,
  onReadings: e.readings.filter((r) => r.type === "ja_on").map((r) => r.value),
  kunReadings: e.readings.filter((r) => r.type === "ja_kun").map((r) => r.value),
  strokeCount: e.strokeCount ? parseInt(e.strokeCount, 10) : null,
  radicals: e.radicals.filter((r) => r.type === "classical").map((r) => r.value),
  frequency: e.frequency ? parseInt(e.frequency, 10) : null,
  grade: e.grade,
  level: e.jlptLevelTanos as JlptLevel,
});

export interface KanjiDataset {
  /** All 2,211 kanjidic entries - the confusable-distractor pool. */
  all: KanjiInfo[];
  /** Per selected level, sorted by frequency (most common first). */
  byLevel: Record<JlptLevel, KanjiInfo[]>;
}

let datasetPromise: Promise<KanjiDataset> | null = null;

/** literal → visual look-alikes, best first (kanjiSimilarity.json, filled by loadKanjiDataset). */
let visualNeighbours: Record<string, string> = {};
export const visualNeighboursOf = (literal: string): string => visualNeighbours[literal] ?? "";

/** Lazily code-split the 1.3 MB kanjidic JSON (+ the 100 KB visual-neighbour table) out of the page chunk. */
export function loadKanjiDataset(): Promise<KanjiDataset> {
  if (!datasetPromise) {
    datasetPromise = Promise.all([
      import("@/data/kanjiDataComplete.json"),
      import("@/data/kanjiSimilarity.json"),
    ]).then(([mod, sim]) => {
      visualNeighbours = sim.default as Record<string, string>;
      const all = (mod.default as RawKanjiEntry[]).map(toInfo);
      const byLevel = { N5: [], N4: [], N3: [], N2: [], N1: [] } as Record<JlptLevel, KanjiInfo[]>;
      for (const k of all) {
        if (k.level in byLevel) byLevel[k.level as JlptLevel].push(k);
      }
      for (const lvl of LEVELS) {
        byLevel[lvl].sort(
          (a, b) => (a.frequency ?? 99999) - (b.frequency ?? 99999)
        );
      }
      return { all, byLevel };
    });
    // A failed chunk load must not stick - Retry calls this again.
    datasetPromise.catch(() => {
      datasetPromise = null;
    });
  }
  return datasetPromise;
}

/** Chunk a level's kanji into PART_COUNT even parts (frequency order). */
export function partsFor(level: JlptLevel, byLevel: KanjiDataset["byLevel"]): KanjiInfo[][] {
  const pool = byLevel[level];
  const n = PART_COUNT[level];
  const size = Math.ceil(pool.length / n);
  return Array.from({ length: n }, (_, i) =>
    pool.slice(i * size, (i + 1) * size)
  ).filter((p) => p.length > 0);
}

// ---- Tanos word pool ----------------------------------------------------

// tanos_words requires BOTH p_tag and s_tag to filter (p_tag alone returns
// every level), so fetch the level batch-by-batch.
const S_TAG_BATCHES: Record<JlptLevel, number> = { N5: 7, N4: 7, N3: 19, N2: 19, N1: 35 };

interface RawTanosWord {
  vocabulary_original: string;
  vocabulary_simplified: string;
  vocabulary_english: string;
  vocabulary_audio?: string;
}

const KANJI_CHAR_RE = /[一-龯㐀-䶿々]/;
export const hasKanji = (s: string) => KANJI_CHAR_RE.test(s);
export const kanjiChars = (s: string) => {
  const seen = new Set<string>();
  return [...s].filter((ch) => {
    if (!KANJI_CHAR_RE.test(ch) || seen.has(ch)) return false;
    seen.add(ch);
    return true;
  });
};

const wordPoolCache = new Map<JlptLevel, Promise<WordInfo[]>>();

interface RawExample {
  vocabulary_original: string;
  example_jp: string;
  example_en?: string;
}

export function fetchWordPool(level: JlptLevel): Promise<WordInfo[]> {
  const cached = wordPoolCache.get(level);
  if (cached) return cached;
  const tags = Array.from({ length: S_TAG_BATCHES[level] }, (_, i) => `${(i + 1) * 100}`);
  const promise = Promise.all(
    tags.map(async (tag) => {
      try {
        const [res, examples] = await Promise.all([
          fetch(`/e-api/v1/tanos_words?p_tag=JLPT_${level}&s_tag=${tag}`),
          // Optional: sentences for reading-in-context questions and feedback.
          fetch(`/e-api/v1/vocab-examples?p_tag=JLPT_${level}&s_tag=${tag}`)
            .then((r) => (r.ok ? r.json() : { examples: [] }))
            .then((d): RawExample[] => d.examples || [])
            .catch((): RawExample[] => []),
        ]);
        if (!res.ok) return null;
        const data = await res.json();
        return {
          tag,
          words: (data.words || []) as RawTanosWord[],
          examples: new Map<string, { jp: string; en?: string }>(
            examples.map((e) => [e.vocabulary_original, { jp: e.example_jp, en: e.example_en }])
          ),
        };
      } catch {
        return null;
      }
    })
  ).then((batches) => {
    // Every batch failed: reject so callers can show an error instead of
    // silently degrading to modes that need no word pool.
    if (batches.every((b) => b === null)) {
      throw new Error(`word pool unavailable for ${level}`);
    }
    // Tanos repeats a headword once per reading (頬: ほほ, ほお) - merge
    // them, so a second valid reading can never be offered as a wrong answer.
    const byWord = new Map<string, WordInfo>();
    for (const batch of batches) {
      if (!batch) continue;
      for (const raw of batch.words) {
        const row = cleanTanosRow(raw.vocabulary_original || "", raw.vocabulary_simplified || "", raw.vocabulary_english || "");
        if (!row || row.readings.length === 0 || !hasKanji(row.word)) continue;
        const hira = row.readings.map(kataToHira);
        const prev = byWord.get(row.word);
        if (prev) {
          for (const r of hira) if (!prev.readings.includes(r)) prev.readings.push(r);
          continue;
        }
        byWord.set(row.word, {
          word: row.word,
          kana: hira[0],
          readings: hira,
          english: row.english,
          audioSrc: raw.vocabulary_audio || undefined,
          sTag: batch.tag,
          example: batch.examples.get(row.corpusWord),
        });
      }
    }
    return [...byWord.values()];
  });
  // Don't memoize a failed pool - allow retry without a reload.
  promise.catch(() => wordPoolCache.delete(level));
  wordPoolCache.set(level, promise);
  return promise;
}

// ---- e-api kanji part tags -----------------------------------------------

// The f-api flashcards system joins user cards to static content by
// (kanji, p_tag, s_tag) from GET /e-api/v1/kanji - those parts differ from
// this quiz's client-side frequency chunks, so map before writing cards.
export interface KanjiTag {
  p_tag: string;
  s_tag: string;
}

const tagMapCache = new Map<JlptLevel, Promise<Map<string, KanjiTag>>>();

export function fetchKanjiTagMap(level: JlptLevel): Promise<Map<string, KanjiTag>> {
  const cached = tagMapCache.get(level);
  if (cached) return cached;
  const promise = fetch(`/e-api/v1/kanji?p_tag=JLPT_${level}`)
    .then((res) => {
      if (!res.ok) throw new Error("kanji tags");
      return res.json();
    })
    .then((docs: { kanji: string; p_tag: string; s_tag: string }[]) => {
      const map = new Map<string, KanjiTag>();
      for (const d of docs) {
        if (d.kanji && !map.has(d.kanji)) {
          map.set(d.kanji, { p_tag: d.p_tag, s_tag: d.s_tag });
        }
      }
      return map;
    });
  // Don't cache failures - allow retry on next click.
  promise.catch(() => tagMapCache.delete(level));
  tagMapCache.set(level, promise);
  return promise;
}

/** Reverse index: kanji character → words containing it. */
export function buildKanjiWordIndex(words: WordInfo[]): Map<string, WordInfo[]> {
  const index = new Map<string, WordInfo[]>();
  for (const w of words) {
    for (const ch of kanjiChars(w.word)) {
      const list = index.get(ch);
      if (list) list.push(w);
      else index.set(ch, [w]);
    }
  }
  return index;
}
