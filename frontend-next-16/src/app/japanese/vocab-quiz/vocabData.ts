// Data layer for the JLPT vocab quiz - joins Tanos words with the generated
// monolingual definitions (vocabdefinitions collection, see
// docs/VOCAB_QUIZ_PRODUCTION_PLAN.md §5).

import { cleanTanosRow } from "@/lib/tanosFixes";

export type JlptLevel = "N5" | "N4" | "N3";

export const LEVELS: JlptLevel[] = ["N5", "N4", "N3"];

// tanoswords batches per level (s_tag = 100, 200, …).
export const BATCH_COUNT: Record<JlptLevel, number> = { N5: 7, N4: 7, N3: 19 };

export interface VocabItem {
  word: string;
  /** The Tanos headword - the key for every f-api/SRS call (`word` may be a spelling fix). */
  corpusWord: string;
  kana: string;
  /** Clean readings, primary first ([] when the headword itself is marked up). */
  readings: string[];
  english: string;
  audioSrc?: string;
  /** tanoswords batch tag ("100", "200", …) - needed for f-api flashcard writes. */
  sTag: string;
  definitionJp?: string;
  definitionEn?: string;
  definitionRomaji?: string;
  /** Cloze sentence containing `word` verbatim exactly once (文脈規定 mode). */
  exampleJp?: string;
  exampleEn?: string;
  exampleRomaji?: string;
}

const KANJI_CHAR_RE = /[一-龯㐀-䶿々]/;
export const kanjiChars = (s: string) => {
  const seen = new Set<string>();
  return [...s].filter((ch) => {
    if (!KANJI_CHAR_RE.test(ch) || seen.has(ch)) return false;
    seen.add(ch);
    return true;
  });
};

export const kataToHira = (s: string) =>
  s.replace(/[ァ-ヶ]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );

interface RawTanosWord {
  vocabulary_original: string;
  vocabulary_simplified: string;
  vocabulary_english: string;
  vocabulary_audio?: string;
}

interface RawDefinition {
  vocabulary_original: string;
  definition_jp: string;
  definition_en?: string;
  definition_romaji?: string;
}

interface RawExample {
  vocabulary_original: string;
  example_jp: string;
  example_en?: string;
  example_romaji?: string;
}

const batchCache = new Map<string, Promise<VocabItem[]>>();

/** Fetch one 100-word batch (batchIdx 0-based) and join in its definitions. */
export function fetchVocabBatch(
  level: JlptLevel,
  batchIdx: number
): Promise<VocabItem[]> {
  const sTag = `${(batchIdx + 1) * 100}`;
  const key = `${level}:${sTag}`;
  const cached = batchCache.get(key);
  if (cached) return cached;

  const params = `p_tag=JLPT_${level}&s_tag=${sTag}`;
  const promise = Promise.all([
    fetch(`/e-api/v1/tanos_words?${params}`).then((r) =>
      r.ok ? r.json() : { words: [] }
    ),
    fetch(`/e-api/v1/vocab-definitions?${params}`)
      .then((r) => (r.ok ? r.json() : { definitions: [] }))
      .catch(() => ({ definitions: [] })),
    fetch(`/e-api/v1/vocab-examples?${params}`)
      .then((r) => (r.ok ? r.json() : { examples: [] }))
      .catch(() => ({ examples: [] })),
  ]).then(([wordsRes, defsRes, examplesRes]) => {
    const defsByWord = new Map<string, RawDefinition>(
      ((defsRes.definitions || []) as RawDefinition[]).map((d) => [
        d.vocabulary_original,
        d,
      ])
    );
    const examplesByWord = new Map<string, RawExample>(
      ((examplesRes.examples || []) as RawExample[]).map((e) => [
        e.vocabulary_original,
        e,
      ])
    );
    const byWord = new Map<string, VocabItem>();
    for (const raw of (wordsRes.words || []) as RawTanosWord[]) {
      const kana = raw.vocabulary_simplified?.trim() || "";
      const row = cleanTanosRow(raw.vocabulary_original || "", kana, raw.vocabulary_english || "");
      if (!row) continue; // garbled row (a POS note where the reading should be)
      const readings = row.readings.map(kataToHira);
      const prev = byWord.get(row.word);
      if (prev) {
        for (const r of readings) if (!prev.readings.includes(r)) prev.readings.push(r);
        continue;
      }
      // Definitions/examples are keyed by the corpus headword.
      const def = defsByWord.get(row.corpusWord);
      const example = examplesByWord.get(row.corpusWord);
      byWord.set(row.word, {
        word: row.word,
        corpusWord: row.corpusWord,
        kana: readings[0] ?? kataToHira(kana),
        readings,
        english: row.english,
        audioSrc: raw.vocabulary_audio || undefined,
        sTag,
        definitionJp: def?.definition_jp,
        definitionEn: def?.definition_en,
        definitionRomaji: def?.definition_romaji,
        exampleJp: example?.example_jp,
        exampleEn: example?.example_en,
        exampleRomaji: example?.example_romaji,
      });
    }
    return [...byWord.values()];
  });
  batchCache.set(key, promise);
  // Never memoize a failure: one transient network blip must not permanently
  // break this batch until a full page reload.
  promise.catch(() => batchCache.delete(key));
  return promise;
}
