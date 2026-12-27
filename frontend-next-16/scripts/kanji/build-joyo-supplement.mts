// Kanji pages for the jōyō kanji the Tanos lists behind kanjiDataComplete.json
// leave out (分, 無, 身, 的, the 2010 additions like 挨 and 誰, prefecture
// kanji like 埼 and 阪). Writes src/data/kanjiJoyoSupplement.json in the same
// shape, so /kanji/[character] and the sitemap can serve them without
// touching the level lists the /kanji index, the kanji quiz and the furigana
// levels are built on.
//
//   npx tsx scripts/kanji/build-joyo-supplement.mts
//
// jlptLevelTanos here is estimated: the Tanos vocabulary level of the first
// word that uses the kanji (分 → 分かる, N5). Kanji no listed word uses get ""
// and the page calls them jōyō kanji instead of inventing a level.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..", "..");
const KANJIDIC2 = path.resolve(FRONTEND, "..", "backend", "dictionary", "kanjidic", "kanjidic2.json");
const CORPUS_DIR = path.resolve(FRONTEND, "..", "backend", "express", "json_data");
const BASE = path.join(FRONTEND, "src", "data", "kanjiDataComplete.json");
const OUT = path.join(FRONTEND, "src", "data", "kanjiJoyoSupplement.json");
const LEVELS = ["N5", "N4", "N3", "N2", "N1"];

type OneOrMany<T> = T | T[] | undefined;
const many = <T,>(x: OneOrMany<T>): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);

interface Kd2 {
  literal: string;
  codepoint: { cp_value: OneOrMany<{ "@cp_type": string; "#text": string }> };
  radical?: { rad_value: OneOrMany<{ "@rad_type": string; "#text": string }> };
  misc: { grade?: string; stroke_count?: string | string[]; freq?: string; jlpt?: string };
  reading_meaning?: {
    rmgroup: OneOrMany<{ reading?: OneOrMany<{ "@r_type": string; "#text": string }>; meaning?: OneOrMany<string | object> }>;
  };
}

const have = new Set((JSON.parse(fs.readFileSync(BASE, "utf8")) as { literal: string }[]).map((k) => k.literal));

const firstLevel = new Map<string, string>();
for (const level of LEVELS) {
  const file = path.join(CORPUS_DIR, `wordsTanos_openai_JLPT_${level}_tanos_vocab_list.json`);
  for (const w of JSON.parse(fs.readFileSync(file, "utf8")) as { vocabulary_original: string }[]) {
    for (const ch of w.vocabulary_original) if (!firstLevel.has(ch)) firstLevel.set(ch, level);
  }
}

const out = [];
for (const k of (JSON.parse(fs.readFileSync(KANJIDIC2, "utf8")) as { kanjidic2: { character: Kd2[] } }).kanjidic2.character) {
  const grade = Number(k.misc.grade ?? 0);
  const joyo = (grade >= 1 && grade <= 6) || grade === 8;
  if (!joyo || have.has(k.literal)) continue;
  const groups = many(k.reading_meaning?.rmgroup);
  out.push({
    literal: k.literal,
    readings: groups
      .flatMap((g) => many(g.reading))
      .filter((r) => r["@r_type"] === "ja_on" || r["@r_type"] === "ja_kun")
      .map((r) => ({ type: r["@r_type"], value: r["#text"] })),
    meanings: groups.flatMap((g) => many(g.meaning)).filter((m): m is string => typeof m === "string"),
    radicals: many(k.radical?.rad_value).map((r) => ({ type: r["@rad_type"], value: r["#text"] })),
    strokeCount: many(k.misc.stroke_count)[0] ?? null,
    grade: k.misc.grade ?? null,
    jlptLevel: k.misc.jlpt ?? null,
    frequency: k.misc.freq ?? null,
    unicode: many(k.codepoint.cp_value).find((c) => c["@cp_type"] === "ucs")?.["#text"] ?? null,
    jlptLevelTanos: firstLevel.get(k.literal) ?? "",
  });
}

fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
const byLevel = out.reduce<Record<string, number>>((a, k) => ((a[k.jlptLevelTanos || "none"] = (a[k.jlptLevelTanos || "none"] ?? 0) + 1), a), {});
console.log(`wrote ${out.length} jōyō kanji → ${path.relative(FRONTEND, OUT)}`, byLevel);
