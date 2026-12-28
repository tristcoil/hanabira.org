// The vocabulary of one manga volume, ranked by what it is worth to *you*.
//
// The reader already tokenizes every OCR'd page it reads, so the raw material -
// which dictionary forms appear, how often, on which pages - is free. What was
// missing is the judgement: "difficult" is not one thing. A word can be hard
// because you do not know it, because it is rare in the language, or because it
// is everywhere in THIS book and nowhere else. The last one is the interesting
// one, and it is essentially TF-IDF against your own knowledge:
//
//     score = occurrences here  ×  rarity in the language  ×  how new it is to you
//
// That splits cleanly into three honest buckets - words worth learning before
// you read on, terms that are distinctive to this volume, and one-offs that buy
// you nothing here - which is what the section renders.

import type { LexState } from "@/features/knowledge/lexemeStates";

/** What the analysis pass stores per word on the volume record. */
export interface RawVocabEntry {
  /** Dictionary form. */
  w: string;
  /** Occurrences across the analysed pages. */
  n: number;
  /** Page indices it appears on (capped - see MAX_PAGES_PER_WORD). */
  p: number[];
  /** Hiragana reading (JMdict's, else the one MeCab produced). */
  r?: string;
  /** English gloss, first senses joined. */
  g?: string;
  /** "JLPT_N3" … "JLPT_N1", or null when the word is on no JLPT list. */
  j?: string | null;
  /** JMdict knows this word: an exact expression or reading match. */
  f?: boolean;
  /** JMdict priority score - a corpus-frequency signal. */
  s?: number;
  /** Surfaces seen on the pages (守ら for 守る), for finding the bubble to mine. */
  sf?: string[];
}

/**
 * Extraction-rule version of a stored word list. A list built under older
 * rules is discarded rather than shown (and a self-healing check backs this
 * up in case someone forgets). v2 part-of-speech filter; v3 JMdict lookups;
 * v4/v5 function-word and sound-effect rules; v6 the JUMAN layout fix; v7
 * records surfaces, so mining finds the bubble a word came from.
 *
 * BUMP THIS whenever extraction changes.
 */
export const VOCAB_VERSION = 7;

export interface VocabRow extends RawVocabEntry {
  state?: LexState;
  /** What the explainer called it, when it has been asked. */
  kind?: string;
}

export interface VocabBuckets {
  /** The list: everything worth studying, ranked. Kanji first. */
  main: VocabRow[];
  /** How many more there are past the limit asked for. */
  moreCount: number;
  /** Katakana and names, excluded unless the reader asks for them. */
  katakana: VocabRow[];
  /** Words JMdict does not have: OCR noise, contractions, dialect. */
  notInDictionary: VocabRow[];
  knownCount: number;
}

/** Page lists are for jumping, not for statistics - a dozen is plenty. */
export const MAX_PAGES_PER_WORD = 12;
/** Words kept on the record; beyond this the tail is noise and bytes. */
export const MAX_STORED_WORDS = 400;

/**
 * Rarity in the language, from the JLPT list a word sits on. A proper frequency
 * rank would be finer, but the direction is what matters here and this needs a
 * single batch call to an endpoint we already run.
 */
const RARITY: Record<string, number> = {
  JLPT_N5: 0.4,
  JLPT_N4: 0.6,
  JLPT_N3: 1.0,
  JLPT_N2: 1.4,
  JLPT_N1: 1.8,
};

export function rarityOf(entry: { j?: string | null; s?: number }): number {
  if (entry.j && RARITY[entry.j]) return RARITY[entry.j];
  const score = entry.s;
  if (typeof score === "number") {
    // JMdict priority tiers: ~2,000,000 for everyday words, -200 for words with
    // no priority tag at all. Values far below that are degenerate rows in our
    // simplified data, not evidence of rarity.
    if (score < -1000) return 1.6;
    if (score >= 1_500_000) return 0.7;
    if (score >= 500_000) return 1.1;
    if (score >= 0) return 1.5;
    return 1.9;
  }
  return 1.6;
}

/** How much a word is still worth to this reader. Known words score zero. */
export function noveltyOf(state?: LexState): number {
  switch (state) {
    case 5:
    case 4:
      return 0;
    case 3:
      return 0.35;
    case 2:
      return 0.5;
    case 1:
      return 0.7;
    default:
      return 1;
  }
}

export function scoreRow(row: VocabRow): number {
  return row.n * rarityOf(row) * noveltyOf(row.state);
}

/**
 * Katakana-only words and names. A learner reads インパクト and チルドレン at
 * sight, and シンジ is a character, so neither belongs in a list of words to
 * study - and because both are off every JLPT list, the rarity model would
 * otherwise rank them as the most distinctive vocabulary in the book. Excluded
 * outright; the panel has a switch for anyone who disagrees.
 */
const KATAKANA_ONLY = /^[ァ-ヺーヽヾ・゠]+$/;
const HAS_KANJI = /[々〆㐀-䶿一-鿿]/;

function isKatakanaOrName(row: VocabRow): boolean {
  return KATAKANA_ONLY.test(row.w) || row.kind === "name";
}

/**
 * A kanji word is the kind a reader actually has to learn; a kana-only word is
 * usually either grammar that slipped the filter or something guessable. This
 * is a nudge in the ranking, not a gate - 分かる and あかん still belong.
 */
function scriptWeight(row: VocabRow): number {
  return HAS_KANJI.test(row.w) ? 1.3 : 0.75;
}

/**
 * One ranked list, not a set of gated sections.
 *
 * The previous shape ("learn these first" for repeated mainstream words,
 * "distinctive" for repeated rare ones, everything else in a collapsed
 * one-offs pile) could show NOTHING at all on a real 37-page volume: it gated
 * on "appears at least twice", and a volume whose repeated words were all
 * katakana left both sections empty while 400 words sat behind a collapsed
 * heading. Frequency is now a ranking factor, never a gate.
 */
export function bucketRows(rows: VocabRow[], limit = 30): VocabBuckets {
  const known = rows.filter((r) => noveltyOf(r.state) === 0);
  const candidates = rows.filter((r) => noveltyOf(r.state) > 0);
  const byScore = (a: VocabRow, b: VocabRow) =>
    scoreRow(b) * scriptWeight(b) - scoreRow(a) * scriptWeight(a) || b.n - a.n;

  // What the dictionary lacks comes out first, whatever script it is in: a
  // katakana fragment like ノカラー is exactly what the explainer needs to see
  // so it can be labelled OCR noise and disappear for good.
  const notInDictionary = candidates
    .filter((r) => r.f === false)
    .sort((a, b) => b.n - a.n)
    .slice(0, 40);
  const rest = candidates.filter((r) => r.f !== false);
  const katakana = rest.filter(isKatakanaOrName).sort(byScore);
  const ranked = rest.filter((r) => !isKatakanaOrName(r)).sort(byScore);

  return {
    main: ranked.slice(0, limit),
    moreCount: Math.max(0, ranked.length - limit),
    katakana,
    notInDictionary,
    knownCount: known.length,
  };
}

/** Merge one page's vocabulary into the running map. */
export function mergePageWords(
  into: Map<string, RawVocabEntry>,
  words: { base: string; count: number; reading?: string; surfaces?: string[] }[],
  pageIndex: number
): void {
  for (const { base, count, reading, surfaces } of words) {
    const existing = into.get(base);
    if (existing) {
      existing.n += count;
      if (!existing.r && reading) existing.r = reading;
      if (existing.p.length < MAX_PAGES_PER_WORD && !existing.p.includes(pageIndex)) {
        existing.p.push(pageIndex);
      }
      for (const surface of surfaces ?? []) {
        if ((existing.sf?.length ?? 0) >= 4 || existing.sf?.includes(surface)) continue;
        existing.sf = [...(existing.sf ?? []), surface];
      }
    } else {
      into.set(base, {
        w: base,
        n: count,
        p: [pageIndex],
        ...(reading ? { r: reading } : {}),
        ...(surfaces?.length ? { sf: surfaces.slice(0, 4) } : {}),
      });
    }
  }
}

/** Heaviest words first, trimmed to what is worth storing. */
export function toStoredVocab(map: Map<string, RawVocabEntry>): RawVocabEntry[] {
  return Array.from(map.values())
    .sort((a, b) => b.n - a.n)
    .slice(0, MAX_STORED_WORDS);
}

// ── Enrichment ───────────────────────────────────────────────────────────────
// Both calls are best-effort: a row without a gloss or a level is still a row
// with a count, its pages and every mining action, so an outage degrades the
// section rather than emptying it.

/** How many words the analysis looks up; the buckets never show more. */
export const MAX_LOOKUPS = 200;

export interface DictEntry {
  /** JMdict has this word (an exact expression or reading match). */
  found: boolean;
  reading?: string;
  gloss?: string;
  score?: number;
}

/**
 * One JMdict entry, as `/d-api/v1/simple-vocabulary/:expression` really answers:
 * `{ original, hiragana, englishTranslations[], matchedExpression, exactMatch,
 *    searchMethod, type, score }`.
 *
 * `searchMethod` is the part that matters. The endpoint falls back to trimming
 * characters off the query until something matches, so 「雨漏り工」 can come back
 * as 「雨漏り」 with a 200. Only the exact methods count as "the dictionary knows
 * this word"; a trimmed match means it does not, which is precisely the signal
 * that separates real vocabulary from OCR damage.
 */
export function parseDictEntry(data: unknown): DictEntry {
  if (!data || typeof data !== "object") return { found: false };
  const d = data as Record<string, unknown>;
  const method = typeof d.searchMethod === "string" ? d.searchMethod : "";
  const found = method === "expression_exact" || method === "reading_exact";
  if (!found) return { found: false };
  const meanings = Array.isArray(d.englishTranslations)
    ? (d.englishTranslations as unknown[]).filter((m): m is string => typeof m === "string")
    : [];
  return {
    found: true,
    reading: typeof d.hiragana === "string" && d.hiragana ? d.hiragana : undefined,
    // Our simplified JMdict drops some single-gloss senses, so an entry can
    // legitimately exist with no meanings - that is not a reason to call the
    // word unknown.
    gloss: meanings.length ? meanings.slice(0, 3).join("; ") : undefined,
    score: typeof d.score === "number" ? d.score : undefined,
  };
}

/**
 * Look every candidate up in JMdict, passing the reading MeCab produced so
 * homographs resolve (兄 = あに, not けい). Runs during the analysis pass, once
 * per volume, and the result is stored - so the panel needs no network at all.
 */
export async function lookupEntries(
  words: { w: string; r?: string }[],
  concurrency = 8,
  onProgress?: (done: number, total: number) => void
): Promise<Record<string, DictEntry>> {
  const out: Record<string, DictEntry> = {};
  let next = 0;
  let done = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= words.length) return;
      const { w, r } = words[i];
      try {
        const url = `/d-api/v1/simple-vocabulary/${encodeURIComponent(w)}${r ? `?reading=${encodeURIComponent(r)}` : ""}`;
        const res = await fetch(url);
        out[w] = res.ok ? parseDictEntry(await res.json()) : { found: false };
      } catch {
        // A failed request is not evidence either way - leave the word unjudged
        // rather than branding it unknown.
      }
      done++;
      onProgress?.(done, words.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, words.length) }, worker));
  return out;
}

/** Batch JLPT levels (e-api, no auth, 1000 words per call). */
export async function fetchJlptLevels(words: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  if (!words.length) return out;
  try {
    const res = await fetch("/e-api/v1/jlpt-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ words: words.slice(0, 1000) }),
    });
    if (!res.ok) return out;
    const data = await res.json();
    for (const row of data?.results ?? []) {
      if (row?.word) out[row.word] = row.jlpt_level ?? null;
    }
  } catch {
    // no levels: rarity falls back to the JMdict score
  }
  return out;
}

// ── Tier 2: the residue a dictionary cannot explain ──────────────────────────
// Contractions, dialect, sound effects, names, OCR noise. These are exactly the
// strings JMdict misses or glosses misleadingly, and exactly where an LLM is
// worth its cost - so one batched, server-cached call covers a whole volume and
// the answer is kept on the volume record forever.

export interface VocabNote {
  kind: string;
  base?: string;
  note?: string;
  gloss?: string;
}

export type VocabNotes = Record<string, VocabNote>;

/** Rows the model may not label as: anything outside this is dropped. */
const KNOWN_KINDS = new Set([
  "contraction",
  "dialect",
  "slang",
  "sfx",
  "name",
  "archaic",
  "ocr-noise",
  "standard",
]);

/** Items per call. Small enough to stay cheap, big enough to cover a volume. */
export const MAX_NOTE_ITEMS = 40;

/**
 * What to ask about: words the dictionary was asked for and did not have,
 * heaviest first, minus anything already explained.
 */
export function pickResidue(
  rows: VocabRow[],
  notes: VocabNotes,
  limit = MAX_NOTE_ITEMS
): VocabRow[] {
  return rows
    .filter((r) => r.f === false && !notes[r.w])
    .sort((a, b) => b.n - a.n)
    .slice(0, limit);
}

export function buildNotesPrompt(items: { surface: string; sentence: string }[]): string {
  return JSON.stringify({
    items: items.map((i) => ({
      surface: i.surface,
      // A whole page of text would drown the item it is context for.
      sentence: i.sentence.slice(0, 120),
    })),
  });
}

/** Tolerant of a fenced or chatty reply; drops anything malformed. */
export function parseNotesResponse(content: string): VocabNotes {
  const out: VocabNotes = {};
  if (!content) return out;
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : content).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.slice(start, end + 1));
  } catch {
    return out;
  }
  const items = (parsed as { items?: unknown })?.items;
  if (!Array.isArray(items)) return out;
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const surface = typeof row.surface === "string" ? row.surface : "";
    if (!surface) continue;
    const kind = typeof row.kind === "string" && KNOWN_KINDS.has(row.kind) ? row.kind : "standard";
    out[surface] = {
      kind,
      base: typeof row.base === "string" && row.base ? row.base : undefined,
      note: typeof row.note === "string" && row.note ? row.note : undefined,
      gloss: typeof row.gloss === "string" && row.gloss ? row.gloss : undefined,
    };
  }
  return out;
}

/**
 * The list as a file. CSV opens in a spreadsheet; the TSV variant is what Anki
 * imports without configuration (word, reading, meaning, count, level).
 */
export function toVocabFile(rows: VocabRow[], format: "csv" | "tsv"): string {
  const sep = format === "csv" ? "," : "\t";
  const escape = (value: string) =>
    format === "csv" && /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const header = ["word", "reading", "meaning", "occurrences", "jlpt"].join(sep);
  const lines = rows.map((r) =>
    [r.w, r.r ?? "", r.g ?? "", String(r.n), r.j ? r.j.replace("JLPT_", "") : ""]
      .map((v) => escape(v))
      .join(sep)
  );
  return [header, ...lines].join("\n");
}
