// Builds public/manga-sample/hanabira-dev-diary.vocab.json - the sample manga's
// word list and per-bubble words - through the same pipeline the reader runs
// (d-api MeCab parse, JMdict lookup, e-api JLPT levels), so a visitor gets the
// Volume tab and i+1 marks with no parser round-trip and no account.
//
//   npx tsx scripts/manga-sample/build-sample-vocab.mts          (needs d-api + e-api;
//   BASE=http://localhost:3005 by default - any server proxying /d-api and /e-api)
//
// The output is checked by hand: the parser reads Kyoto speech badly (守らなあかん
// comes back as 守ら + なあ + 冠たる), and those misreads are corrected below.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { countVocabRows, isVocabularyWord } from "../../src/features/manga/vocabTokenize";
import { mergePageWords, parseDictEntry, toStoredVocab, VOCAB_VERSION, type RawVocabEntry } from "../../src/features/manga/volumeVocab";

const BASE = process.env.BASE ?? "http://localhost:3005";
const ROOT = process.cwd();
const MOKURO = join(ROOT, "public/manga-sample/hanabira-dev-diary.mokuro");
const OUT = join(ROOT, "public/manga-sample/hanabira-dev-diary.vocab.json");

/**
 * Corrections, checked by hand against the script of the sample. The parser
 * reads the Kyoto speech as nonsense, and the JLPT lookup mislabels common
 * short words (it calls する, どうぞ, ありがとう and 面白い N1), so both are
 * fixed here rather than shipped.
 *
 * base the parser produced -> the word on the page (null = not vocabulary)
 */
const FIX: Record<string, string | null> = {
  柄: null, // Kyoto sentence-final え (稼ぐえ, するえ) read as 柄 "handle"
  末: null, // どすえ / するえ read as 末 "end"
  大きい: "おおきに", // おおきに read as 大きい
  おおい: null, // ...and as おおい "hey!"
  嫌だ: null, // みたいやなぁ read as いやな
  変だ: null, // あきらめへん read as 変 "strange"
  冠たる: null, // 守らなあかん read as なあ + 冠たる
  かんたる: null,
  なあ: null,
  内: null, // the Kansai "I" (a stoplisted pronoun), not 内 "inside" - the dialect chip explains it
  御祖母: "おばあちゃん",
  又: "また",
  よい: "よし", // よし！ = "all right!"
  日本: "日本語",
  語: null, // 日本語 split in two
  くたくただ: "くたくた",
  上手だ: "上手",
  舞子: "舞妓",
  大変だ: "大変",
  あなた: "あんた",
  悩む: "悩み",
  直せる: "直す",
  エッ: null, // interjection
  ガシ: null, // sound effects
  ガラッ: null,
  ガーン: null,
  ワン: null,
  ポチッ: null,
};

/** Misreads that share a base form with real words, dropped by the surface they came from. */
const SURFACE_DROP: Record<string, string[]> = {
  する: ["す"], // どす read as ど + す(る)
  見る: ["み", "みた"], // みたい read as 見 + たい ("want to see")
};

/** Standard JLPT (Tanos) levels where the lookup is wrong or silent. */
const LEVEL: Record<string, string | null> = {
  する: "JLPT_N5", また: "JLPT_N5", 見る: "JLPT_N5", 教える: "JLPT_N5", 日本語: "JLPT_N5",
  夜: "JLPT_N5", どうぞ: "JLPT_N5", ゆっくり: "JLPT_N5", 今日: "JLPT_N5", ありがとう: "JLPT_N5",
  上手: "JLPT_N5", 面白い: "JLPT_N5", 大変: "JLPT_N5", 作る: "JLPT_N5", 出来る: "JLPT_N5",
  おばあちゃん: "JLPT_N5", 直す: "JLPT_N4", 悩み: "JLPT_N3",
  よし: null, おおきに: null, くたくた: null, あんた: null, 舞妓: null,
};

/** Readings and glosses the dictionary gets wrong or lacks for these forms. */
const ENTRY: Record<string, { r: string; g: string }> = {
  おおきに: { r: "おおきに", g: "thank you (Kansai)" },
  おばあちゃん: { r: "おばあちゃん", g: "grandma; granny" },
  また: { r: "また", g: "again; also" },
  よし: { r: "よし", g: "all right!; OK!; right then!" },
  日本語: { r: "にほんご", g: "Japanese (language)" },
  夜: { r: "よる", g: "evening; night" },
  くたくた: { r: "くたくた", g: "exhausted; worn out" },
  上手: { r: "じょうず", g: "skilful; good at" },
  舞妓: { r: "まいこ", g: "maiko; apprentice geisha (in Kyoto)" },
  大変: { r: "たいへん", g: "very; terrible; hard (going)" },
  あんた: { r: "あんた", g: "you (casual)" },
  悩み: { r: "なやみ", g: "worry; trouble" },
  直す: { r: "なおす", g: "to repair; to fix" },
  祇園: { r: "ぎおん", g: "Gion (Kyoto's geisha district)" },
};

async function parseJson(text: string): Promise<unknown[]> {
  const res = await fetch(`${BASE}/d-api/v1/parse-json`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`parse-json ${res.status}`);
  return (await res.json()) as unknown[];
}

async function lookup(w: string, r?: string) {
  const url = `${BASE}/d-api/v1/simple-vocabulary/${encodeURIComponent(w)}${r ? `?reading=${encodeURIComponent(r)}` : ""}`;
  const res = await fetch(url);
  return res.ok ? parseDictEntry(await res.json()) : { found: false };
}

async function levels(words: string[]): Promise<Record<string, string | null>> {
  const res = await fetch(`${BASE}/e-api/v1/jlpt-lookup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ words }),
  });
  const data = (await res.json()) as { results?: { word: string; jlpt_level: string | null }[] };
  return Object.fromEntries((data.results ?? []).map((r) => [r.word, r.jlpt_level]));
}

const doc = JSON.parse(readFileSync(MOKURO, "utf8")) as { pages: { blocks: { lines: string[] }[] }[] };
const map = new Map<string, RawVocabEntry>();
const perBlock: string[][][] = [];
for (const [pageIdx, page] of doc.pages.entries()) {
  const blocks: string[][] = [];
  for (const block of page.blocks) {
    const text = block.lines.join("");
    const words = countVocabRows(await parseJson(text))
      .map((w) => (w.base in FIX ? { ...w, base: FIX[w.base] ?? "" } : w))
      .filter((w) => {
        const bad = SURFACE_DROP[w.base];
        if (!bad) return true;
        const kept = (w.surfaces ?? [w.base]).filter((sf) => !bad.includes(sf));
        if (!kept.length) return false;
        w.surfaces = kept.filter((sf) => sf !== w.base);
        return true;
      })
      .filter((w) => w.base && isVocabularyWord(w.base));
    mergePageWords(map, words, pageIdx);
    blocks.push(Array.from(new Set(words.map((w) => w.base))));
  }
  perBlock.push(blocks);
}

const vocab = toStoredVocab(map);
const found = await Promise.all(vocab.map((e) => lookup(e.w, e.r)));
const jlpt = await levels(vocab.map((e) => e.w));
vocab.forEach((entry, i) => {
  const dict = found[i] as { found: boolean; reading?: string; gloss?: string; score?: number };
  entry.f = dict.found;
  if (dict.reading) entry.r = dict.reading;
  if (dict.gloss) entry.g = dict.gloss;
  if (typeof dict.score === "number") entry.s = dict.score;
  if (entry.w in jlpt) entry.j = jlpt[entry.w];
  if (entry.w in LEVEL) entry.j = LEVEL[entry.w];
  const fixed = ENTRY[entry.w];
  if (fixed) Object.assign(entry, fixed, { f: true });
  // A corrected word's recorded surfaces still point at the right bubble;
  // the parser's own base form is not on the page, so it goes.
  if (entry.sf) entry.sf = entry.sf.filter((sf) => !(sf in FIX));
});
for (const w of Object.keys(LEVEL)) jlpt[w] = LEVEL[w];

const out = {
  v: VOCAB_VERSION,
  vocab,
  vocabPages: doc.pages.map((_, i) => i),
  blocks: perBlock.map((page) => page.map((words) => words.map((w) => ({ w, j: jlpt[w] ?? null })))),
};
writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
console.log(`${vocab.length} words, ${perBlock.flat().length} bubbles -> ${OUT}`);
for (const e of vocab) console.log([e.w, e.r ?? "", e.j ?? "-", e.f === false ? "NOT-IN-DICT" : "", (e.g ?? "").slice(0, 50), `x${e.n}`, `p${e.p.join(",")}`, e.sf ? `sf:${e.sf.join("/")}` : ""].join(" | "));
